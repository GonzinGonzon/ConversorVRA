/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Mediciones entre la prescripción y el límite del lote.

   Todo se mide en la proyección métrica local (`proyeccion.ts`), no en grados: un
   grado de longitud no mide lo mismo que uno de latitud, así que intersecar en
   grados da figuras estiradas y distancias que no son metros.

   El recorte lo hace `polyclip-ts`, que usa aritmética exacta. Para una cuenta que
   termina en hectáreas y litros aplicados a un lote, la robustez pesa más que el
   tamaño del paquete.

   Esto solo MIDE. Recortar de verdad, produciendo el archivo recortado, es M4b. */

import * as recortador from './recortador';
import type { Anillo, Registro } from '../../io/shp';
import type { PoligonoLimite } from '../../io/limite/modelo';
import { partesDe } from '../../io/partes';
import { claveDosis, type Dosis } from '../mapa';
import {
  cajaDeAnillos,
  proyeccionLocal,
  proyectarAnillo,
  unirCajas,
  type Proyeccion,
} from './proyeccion';

/* Los tipos son los de polyclip: un anillo es una lista de pares, un polígono una
   lista de anillos (el primero exterior y los demás huecos) y un multipolígono una
   lista de polígonos. */
type Par = [number, number];
type AnilloPlano = Par[];
type Poligono = AnilloPlano[];
type Multi = Poligono[];

const aPoligono = (anillos: readonly Anillo[]): Poligono =>
  anillos.map((a) => a.map(([x, y]) => [x, y] as Par));

/* Los anillos de UN registro no son «el primero exterior y los demás huecos»: un
   registro multiparte trae varias partes, y el shapefile las distingue por la
   orientación, que muchos programas escriben al revés. Por eso se clasifican por
   contención, igual que el límite del lote (L01).

   Tomar el primer anillo como exterior y restar los demás borraba partes enteras:
   en un archivo real, un registro de 19,79 ha quedaba en 2,03 ha, y con eso se
   medía cuánto caía fuera del límite (encontrado con un archivo de Gon, 30-11-2026). */
const aMulti = (anillos: readonly Anillo[], p: Proyeccion): Multi =>
  partesDe(anillos).map((poli) =>
    aPoligono([poli.exterior, ...poli.huecos].map((a) => proyectarAnillo(a, p))),
  );

/** Superficie en metros cuadrados. El primer anillo suma y los demás restan, que
    es como quedan los huecos. */
function areaPlana(m: Multi): number {
  let total = 0;
  for (const poli of m) {
    poli.forEach((anillo, i) => {
      let a = 0;
      for (let j = 0, k = anillo.length - 1; j < anillo.length; k = j++) {
        const p = anillo[j] as Par;
        const q = anillo[k] as Par;
        a += q[0] * p[1] - p[0] * q[1];
      }
      total += (i === 0 ? 1 : -1) * Math.abs(a / 2);
    });
  }
  return total;
}

export const aHa = (m2: number): number => m2 / 10000;

/** Ruido numérico: una intersección más chica que esto no es un hallazgo
    (docs/06 §5.5). Evita falsos positivos por el último decimal. */
export const RUIDO_M2 = 1;

export type Contexto = {
  proyeccion: Proyeccion;
  /** Lotes elegidos en L02, ya proyectados. */
  lotes: Poligono[];
  /** Exclusiones: huecos y los polígonos que la persona marcó como tales. */
  exclusiones: Poligono[];
  /** Las partes de cada registro de la prescripción, proyectadas. Es un multi y no
      un polígono: un registro puede traer varias partes además de sus huecos. */
  prescripcion: Multi[];
};

/** Arma el contexto de medición. Una sola proyección para todo, calculada desde
    los datos: misma entrada, misma proyección, mismas cifras. */
export function prepararMedicion(
  registros: readonly Registro[],
  lotes: readonly PoligonoLimite[],
  exclusiones: readonly PoligonoLimite[],
): Contexto {
  const todos: Anillo[] = [
    ...registros.flatMap((r) => r.anillos),
    ...lotes.flatMap((p) => [p.exterior, ...p.huecos]),
    ...exclusiones.flatMap((p) => [p.exterior, ...p.huecos]),
  ];
  const caja = unirCajas([cajaDeAnillos(todos)]);
  if (!caja) throw new Error('no hay geometría para medir');
  const proyeccion = proyeccionLocal(caja);

  const proyectarPoligono = (p: PoligonoLimite): Poligono =>
    aPoligono([
      proyectarAnillo(p.exterior, proyeccion),
      ...p.huecos.map((h) => proyectarAnillo(h, proyeccion)),
    ]);

  return {
    proyeccion,
    lotes: lotes.map(proyectarPoligono),
    exclusiones: exclusiones.map(proyectarPoligono),
    prescripcion: registros.map((r) => aMulti(r.anillos, proyeccion)),
  };
}

/** Une varias geometrías en una. Sirve para tratar todos los lotes como uno solo,
    y también los registros de la prescripción, que pueden ser multi. */
function unir(gs: readonly (Poligono | Multi)[]): Multi {
  if (gs.length === 0) return [];
  const [primero, ...resto] = gs as [recortador.Geom, ...recortador.Geom[]];
  return recortador.unir(primero, ...resto);
}

const cortar = (a: Poligono | Multi, b: Poligono | Multi): Multi =>
  recortador.cortar(a as recortador.Geom, b as recortador.Geom);

const restar = (a: Poligono | Multi, b: Poligono | Multi): Multi =>
  recortador.restar(a as recortador.Geom, b as recortador.Geom);

export type MedidaDeRelacion = {
  /** Hectáreas de prescripción que caen dentro de los lotes elegidos. */
  haDentro: number;
  haFuera: number;
  haSobreExclusiones: number;
  haTratadas: number;
  haLote: number;
  /** Hectáreas del lote sin ningún polígono de prescripción encima. */
  haSinPoligono: number;
  registrosFuera: { registro: number; ha: number }[];
  registrosSobreExclusion: { registro: number; ha: number }[];
  /** Distancia máxima de un vértice que quedó afuera al borde del lote, en metros.
      Distingue un error de GPS de uno grueso (docs/06 §5.2, L05). */
  distanciaMaximaM: number;
};

/** Qué polígonos del límite se superponen con la prescripción (docs/06 §5.2, L02).

    Es lo que hace falta para preseleccionar los lotes de este trabajo cuando el
    archivo trae varios. Sin esto, la respuesta por defecto toma TODOS los polígonos
    como lote, y entonces «hectáreas del lote» y «hectáreas sin polígono» salen
    infladas aunque la prescripción esté bien.

    Primero se descartan por caja: sin el filtro, un archivo con 50 lotes y 300
    polígonos de prescripción pediría 15.000 intersecciones exactas.

    No alcanza con que se toquen. Los lotes de un campo comparten el alambrado, y
    la prescripción del lote 1 pisa el lote 2 por unos metros cuadrados de desvío
    de GPS. Con cuatro lotes de Gon, pedir solo «que se crucen» elegía dos o tres
    lotes cada vez, y entonces «hectáreas del lote» salía al doble y aparecían 57
    ha «sin polígono» que no son de este trabajo. Por eso el corte es una fracción
    de lo tratado: fraccionMinima. */
export function queSeSuperponen(
  registros: readonly Registro[],
  poligonos: readonly PoligonoLimite[],
  /* Sin valor por defecto a propósito: el 1 % es una decisión de Gon (D-129) y
     vive en `CONFIG.superposicionParaElegir`. Escrito también acá, el día que
     cambie en la configuración esta función seguiría usando el viejo y nadie se
     enteraría. Quien llama lo pasa, y así hay un solo lugar donde está el número. */
  fraccionMinima: number,
): boolean[] {
  if (registros.length === 0 || poligonos.length === 0) return poligonos.map(() => false);
  const c = prepararMedicion(registros, poligonos, []);
  const cajas = c.prescripcion.map((m) => cajaPlana(m.flat()));
  const tratado = c.prescripcion.reduce((a, m) => a + Math.abs(areaPlana(m)), 0);
  const minimo = Math.max(RUIDO_M2, tratado * fraccionMinima);

  return c.lotes.map((lote) => {
    const caja = cajaPlana(lote);
    /* Se acumula: un lote puede estar cubierto por muchos manchones chicos, y
       ninguno llegar solo al mínimo. */
    let area = 0;
    for (let i = 0; i < c.prescripcion.length; i++) {
      if (!seCruzan(caja, cajas[i] as Caja)) continue;
      area += Math.abs(areaPlana(cortar(c.prescripcion[i] as Multi, lote)));
      if (area > minimo) return true;
    }
    return false;
  });
}

type Caja = { minX: number; minY: number; maxX: number; maxY: number };

function cajaPlana(p: Poligono): Caja {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const anillo of p) {
    for (const [x, y] of anillo) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { minX, minY, maxX, maxY };
}

const seCruzan = (a: Caja, b: Caja): boolean =>
  a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;

export function medirRelacion(
  c: Contexto,
  numerosDeRegistro: readonly number[],
): MedidaDeRelacion {
  const lote = unir(c.lotes);
  const exclusion = unir(c.exclusiones);
  const haLote = aHa(areaPlana(lote));

  let haDentro = 0;
  let haFuera = 0;
  let haSobreExclusiones = 0;
  let haTratadas = 0;
  const registrosFuera: MedidaDeRelacion['registrosFuera'] = [];
  const registrosSobreExclusion: MedidaDeRelacion['registrosSobreExclusion'] = [];

  for (let i = 0; i < c.prescripcion.length; i++) {
    const p = c.prescripcion[i] as Multi;
    const numero = numerosDeRegistro[i] ?? i + 1;
    const total = aHa(Math.abs(areaPlana(p)));
    haTratadas += total;

    /* Lo que queda afuera se mide DIRECTO, no restando. `total - dentro` es una
       resta de dos numeros grandes y parecidos: el error relativo se amplifica y
       aparecen astillas de varios metros cuadrados donde no hay nada. */
    const dentro = lote.length > 0 ? aHa(areaPlana(cortar(p, lote))) : 0;
    const fuera = lote.length > 0 ? aHa(Math.abs(areaPlana(restar(p, lote)))) : total;
    haDentro += dentro;
    haFuera += fuera;
    if (fuera * 10000 > RUIDO_M2) registrosFuera.push({ registro: numero, ha: fuera });

    if (exclusion.length > 0) {
      const sobre = aHa(areaPlana(cortar(p, exclusion)));
      if (sobre * 10000 > RUIDO_M2) {
        haSobreExclusiones += sobre;
        registrosSobreExclusion.push({ registro: numero, ha: sobre });
      }
    }
  }

  /* Hectáreas del lote sin polígono encima. En una aplicación por manchones el
     vacío es lo esperado, así que L07 lo informa y nunca advierte. */
  const prescripcionUnida = unir(c.prescripcion);
  const cubierto =
    lote.length > 0 && prescripcionUnida.length > 0 ? aHa(areaPlana(cortar(lote, prescripcionUnida))) : 0;

  /* El umbral de ruido vale tambien para el total, no solo por registro: dos
     poligonos que comparten un borde dejan astillas de fracciones de metro al
     recortar, y sin esto «todo adentro» se informa como si hubiera dosis afuera. */
  const bajoRuido = (ha: number) => (ha * 10000 <= RUIDO_M2 ? 0 : ha);

  return {
    haDentro,
    haFuera: bajoRuido(haFuera),
    haSobreExclusiones: bajoRuido(haSobreExclusiones),
    haTratadas,
    haLote,
    haSinPoligono: bajoRuido(Math.max(0, haLote - cubierto)),
    registrosFuera,
    registrosSobreExclusion,
    distanciaMaximaM: distanciaMaximaAlBorde(c, lote),
  };
}

/** Qué tan lejos del borde del lote llega el vértice más alejado que quedó afuera. */
function distanciaMaximaAlBorde(c: Contexto, lote: Multi): number {
  if (lote.length === 0) return 0;
  const bordes: AnilloPlano[] = [];
  for (const poli of lote) for (const anillo of poli) bordes.push(anillo);

  let peor = 0;
  for (const p of c.prescripcion) {
    for (const anillo of p.flat()) {
      for (const v of anillo) {
        if (dentroDeAlguno(v, lote)) continue;
        const d = distanciaAAnillos(v, bordes);
        if (d > peor) peor = d;
      }
    }
  }
  return peor;
}

function dentroDeAlguno(p: Par, poligonos: Multi): boolean {
  for (const poli of poligonos) {
    let dentro = false;
    poli.forEach((anillo, i) => {
      const enEste = puntoEnAnilloPlano(p, anillo);
      if (i === 0) dentro = enEste;
      else if (enEste) dentro = false; // cayó en un hueco
    });
    if (dentro) return true;
  }
  return false;
}

function puntoEnAnilloPlano(p: Par, anillo: AnilloPlano): boolean {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const a = anillo[i] as Par;
    const b = anillo[j] as Par;
    const cruza = a[1] > p[1] !== b[1] > p[1];
    if (cruza && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) dentro = !dentro;
  }
  return dentro;
}

function distanciaAAnillos(p: Par, anillos: readonly AnilloPlano[]): number {
  let menor = Infinity;
  for (const anillo of anillos) {
    for (let i = 0; i < anillo.length - 1; i++) {
      const d = distanciaASegmento(p, anillo[i] as Par, anillo[i + 1] as Par);
      if (d < menor) menor = d;
    }
  }
  return Number.isFinite(menor) ? menor : 0;
}

function distanciaASegmento(p: Par, a: Par, b: Par): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const largo2 = dx * dx + dy * dy;
  if (largo2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / largo2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/* ---------- G07: la prescripción solapada consigo misma ---------- */

export type Solape = {
  a: number;
  b: number;
  ha: number;
  /** Las dosis del PRIMER producto, para poder nombrarlas en el hallazgo. */
  dosisA: number | null;
  dosisB: number | null;
  /** ¿Coinciden en TODOS los productos? Si no, el valor en esa zona no está
      definido. Con siembra y fertilización juntas no alcanza con que coincida la
      semilla: el fertilizante también se pisa (D-130). */
  iguales: boolean;
};

/* ---------- descarte barato antes del recorte exacto ----------

   `polyclip` usa aritmética exacta, y eso cuesta: medido el 17-12-2026 sobre el
   archivo real de un cliente (956 registros, 11.930 vértices), UN recorte de dos
   figuras de cinco vértices tarda 7,1 ms. El filtro por caja ya descarta el 99,4%
   de los pares (quedan 2.822 de 456.490), pero 2.822 recortes a 7 ms son 35
   segundos, con la pantalla congelada y CERO solapes para mostrar.

   Así que antes de recortar se decide con aritmética común, y solo se recorta lo
   que puede llegar a solaparse de verdad. La regla es de topología, no de
   aproximación: si los interiores de dos figuras simples se superponen, entonces
   o sus bordes se cruzan de verdad (en un punto interior a los dos segmentos), o
   una está adentro de la otra. No hay un tercer caso.

   Por eso alcanza con preguntar las dos cosas, y lo que no cumple ninguna NO SE
   SOLAPA: no es que «probablemente no», es que no puede. Dos celdas vecinas que
   comparten el borde —el caso de siempre en una prescripción en grilla— no se
   cruzan de verdad (el contacto es colineal) y ninguna caja contiene a la otra,
   así que se descartan sin recortar.

   Ante la duda se recorta: el test de cruce trata lo casi-colineal como cruce, de
   manera que un error de redondeo manda el par al camino exacto y nunca al revés.
   Perder un solape sería callar un hallazgo, y eso no se negocia por velocidad. */

/** Un cruce «de verdad»: los dos segmentos se atraviesan en un punto interior a
    ambos. Apoyarse de punta o correr colineal NO es un cruce: dos celdas vecinas
    comparten el borde entero y sus interiores no se tocan. */
function cruzanDeVerdad(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): boolean {
  const lado = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): number => {
    const v = (qx - px) * (ry - py) - (qy - py) * (rx - px);
    return Math.abs(v) < 1e-9 ? 0 : Math.sign(v);
  };
  const d1 = lado(ax, ay, bx, by, cx, cy);
  const d2 = lado(ax, ay, bx, by, dx, dy);
  const d3 = lado(cx, cy, dx, dy, ax, ay);
  const d4 = lado(cx, cy, dx, dy, bx, by);
  return d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0 && d1 !== d2 && d3 !== d4;
}

/** ¿El punto está SOBRE el borde del anillo? Hace falta porque un punto del borde
    no está adentro, y el rayo de `adentro` sobre un borde contesta cualquier cosa.

    No es un detalle fino: en una prescripción por manchones, los manchones están
    recortados del polígono de resto de lote, así que sus vértices caen exactamente
    sobre el borde del otro. Preguntando solo con el rayo, 1.212 pares de 2.822
    daban «puede haber solape» y se recortaban en vano (medido). */
const SOBRE_EL_BORDE_M = 0.002;
function enElBorde(x: number, y: number, anillo: AnilloPlano): boolean {
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const a = anillo[i] as Par;
    const b = anillo[j] as Par;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const largo2 = dx * dx + dy * dy;
    if (largo2 === 0) continue;
    let t = ((x - a[0]) * dx + (y - a[1]) * dy) / largo2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a[0] + t * dx - x;
    const py = a[1] + t * dy - y;
    if (px * px + py * py <= SOBRE_EL_BORDE_M * SOBRE_EL_BORDE_M) return true;
  }
  return false;
}

/** ¿El punto cae adentro del anillo? Lanza un rayo y cuenta cruces. Quien llama
    descarta antes los puntos del borde, que es donde el rayo no sirve. */
function adentro(x: number, y: number, anillo: AnilloPlano): boolean {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const a = anillo[i] as Par;
    const b = anillo[j] as Par;
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) {
      dentro = !dentro;
    }
  }
  return dentro;
}

/** ¿Algún vértice de `a` cae adentro del contorno de `b`? */
function algunVerticeAdentro(a: Multi, b: Multi): boolean {
  for (const poli of b) {
    const contorno = poli[0];
    if (!contorno) continue;
    const huecos = poli.slice(1);
    for (const pa of a) {
      for (const ra of pa) {
        for (const v of ra) {
          /* Adentro del contorno pero adentro de un hueco es AFUERA. Sin esto, los
             manchones que viven en los huecos del polígono de resto del lote
             contaban como solape y se recortaban al pedo (455 pares, medido). */
          /* Sobre el borde no es adentro: los interiores no se tocan por eso. */
          if (enElBorde(v[0], v[1], contorno)) continue;
          if (!adentro(v[0], v[1], contorno)) continue;
          if (huecos.some((h) => enElBorde(v[0], v[1], h) || adentro(v[0], v[1], h))) continue;
          return true;
        }
      }
    }
  }
  return false;
}

/** Dos figuras con la MISMA caja: el único solape que no deja ni un cruce de
    bordes ni un vértice adentro, porque todos los vértices caen sobre el borde del
    otro. Son las figuras repetidas, que es justo un hallazgo que hay que dar.

    Ojo: «una caja contiene a la otra» NO sirve para esto. Una prescripción típica
    trae un polígono grande con el resto del lote y los manchones adentro de sus
    huecos; la caja del grande contiene a todas las demás, así que preguntarlo
    mandaba casi todo al recorte exacto (1.778 pares de 2.822, medido). */
const MISMA_CAJA_M = 0.001;
const cajasIguales = (a: Caja, b: Caja): boolean =>
  Math.abs(a.minX - b.minX) < MISMA_CAJA_M &&
  Math.abs(a.maxX - b.maxX) < MISMA_CAJA_M &&
  Math.abs(a.minY - b.minY) < MISMA_CAJA_M &&
  Math.abs(a.maxY - b.maxY) < MISMA_CAJA_M;

/** `false` solo cuando las dos figuras NO se pueden solapar. Ante la duda, `true`.

    Los tres caminos por los que dos interiores se superponen, y nada más: los
    bordes se atraviesan, una está adentro de la otra (caja contenida, que también
    atrapa el caso de dos figuras iguales), o un vértice de una cae adentro de la
    otra. Lo que no cumple ninguno no se puede solapar. */
function puedeHaberSolape(a: Multi, b: Multi, ca: Caja, cb: Caja): boolean {
  if (cajasIguales(ca, cb)) return true;
  for (const pa of a) {
    for (const ra of pa) {
      for (let i = 0; i < ra.length - 1; i++) {
        const p = ra[i] as Par;
        const q = ra[i + 1] as Par;
        for (const pb of b) {
          for (const rb of pb) {
            for (let j = 0; j < rb.length - 1; j++) {
              const r = rb[j] as Par;
              const t = rb[j + 1] as Par;
              if (cruzanDeVerdad(p[0], p[1], q[0], q[1], r[0], r[1], t[0], t[1])) return true;
            }
          }
        }
      }
    }
  }
  return algunVerticeAdentro(a, b) || algunVerticeAdentro(b, a);
}

/** Un solape visto solo como geometría: qué dos figuras y cuánta superficie. Sin
    dosis, a propósito.

    **Por qué separado** (D-209). Esto es de lejos lo más caro de la auditoría, y
    no depende de los números que la persona escribe: dos figuras se pisan o no se
    pisan por dónde están, no por qué dosis les toca. Mientras estuvo todo junto,
    cada tecla en el paso de datos rehacía la búsqueda entera. Partirlo permite
    calcularlo una vez por archivo y decorarlo con las dosis del momento. */
export type SolapeGeometrico = { i: number; j: number; ha: number };

/** Con qué polígonos no se pudo hacer la cuenta. Vacía es que se pudo con todos;
    `'todos'` es que se cayó entera y no se sabe cuál fue. */
export type SinComparar = readonly number[] | 'todos';

/** Lo que encontró la búsqueda, y con qué polígonos no pudo (sus posiciones).

    `pares` vacía con algo en `sinComparar` NO es «no hay»: es «de los que se
    pudieron comparar, ninguno» (D-262). */
export type BusquedaDeSolapes = { pares: SolapeGeometrico[]; sinComparar: SinComparar };

/** La búsqueda cara: todas las figuras contra todas, con los dos descartes. */
/** Para avisar por dónde va. Se llama con la fracción hecha, de 0 a 1. */
export type Avance = (parte: number) => void;

export function solapesGeometricos(c: Contexto, avisar?: Avance): BusquedaDeSolapes {
  const encontrados: SolapeGeometrico[] = [];
  const sinComparar = new Set<number>();
  const n = c.prescripcion.length;
  /* Dos figuras cuyas cajas no se tocan no pueden solaparse, así que el corte de
     ese par da vacío siempre. Descartarlo con cuatro comparaciones en vez de un
     recorte exacto no cambia ningún hallazgo: con el archivo real de un cliente,
     956 registros son 456.490 pares y la caja descarta 453.668 (medido). */
  const cajas = c.prescripcion.map((m) => cajaPlana(m.flat()));
  /* El avance se mide sobre i, no sobre los pares: la vuelta de afuera es la que
     la persona puede entender como «va por la mitad». Se avisa cada 2% para no
     inundar de mensajes al hilo de la pantalla. */
  const cada = Math.max(1, Math.floor(n / 50));
  for (let i = 0; i < n; i++) {
    if (avisar && i % cada === 0) avisar(i / n);
    for (let j = i + 1; j < n; j++) {
      const ca = cajas[i] as Caja;
      const cb = cajas[j] as Caja;
      if (!seCruzan(ca, cb)) continue;
      const A = c.prescripcion[i] as Multi;
      const B = c.prescripcion[j] as Multi;
      if (!puedeHaberSolape(A, B, ca, cb)) continue;
      let corte: Multi;
      try {
        corte = cortar(A, B);
      } catch {
        /* Un par que no se puede comparar no borra lo que se encontró en los demás:
           puede haber ahí una superposición que frena. Se sigue, y se dice. */
        sinComparar.add(i).add(j);
        continue;
      }
      if (corte.length === 0) continue;
      const m2 = Math.abs(areaPlana(corte));
      if (m2 <= RUIDO_M2) continue;
      encontrados.push({ i, j, ha: aHa(m2) });
    }
  }
  if (avisar) avisar(1);
  return { pares: encontrados, sinComparar: [...sinComparar].sort((a, b) => a - b) };
}

/** Los solapes con los números de registro y las dosis puestas. Barato: la parte
    cara es `solapesGeometricos`, que se puede traer de un cálculo anterior. */
export function conDosis(
  geometricos: readonly SolapeGeometrico[],
  numerosDeRegistro: readonly number[],
  dosis: readonly Dosis[],
): Solape[] {
  return geometricos.map(({ i, j, ha }) => ({
    a: numerosDeRegistro[i] ?? i + 1,
    b: numerosDeRegistro[j] ?? j + 1,
    ha,
    dosisA: dosis[i]?.[0] ?? null,
    dosisB: dosis[j]?.[0] ?? null,
    iguales: claveDosis(dosis[i]) === claveDosis(dosis[j]),
  }));
}

export function buscarSolapes(
  c: Contexto,
  numerosDeRegistro: readonly number[],
  dosis: readonly Dosis[],
): Solape[] {
  return conDosis(solapesGeometricos(c).pares, numerosDeRegistro, dosis);
}

/** Superficie de la prescripción medida en la proyección local, para contrastar
    contra la que da la fórmula del elipsoide (caso F-N01). */
export const superficieProyectada = (c: Contexto): number =>
  aHa(Math.abs(areaPlana(unir(c.prescripcion))));

export const superficieDeLotes = (c: Contexto): number => aHa(areaPlana(unir(c.lotes)));
