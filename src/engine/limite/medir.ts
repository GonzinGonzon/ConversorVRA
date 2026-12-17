/* Mediciones entre la prescripción y el límite del lote.

   Todo se mide en la proyección métrica local (`proyeccion.ts`), no en grados: un
   grado de longitud no mide lo mismo que uno de latitud, así que intersecar en
   grados da figuras estiradas y distancias que no son metros.

   El recorte lo hace `polyclip-ts`, que usa aritmética exacta. Para una cuenta que
   termina en hectáreas y litros aplicados a un lote, la robustez pesa más que el
   tamaño del paquete.

   Esto solo MIDE. Recortar de verdad, produciendo el archivo recortado, es M4b. */

import * as polyclip from 'polyclip-ts';
import type { Anillo, Registro } from '../../io/shp';
import type { PoligonoLimite } from '../../io/limite/modelo';
import { clasificarPorContencion } from '../../io/limite/contencion';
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
  clasificarPorContencion(anillos).poligonos.map((poli) =>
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
  const [primero, ...resto] = gs as [polyclip.Geom, ...polyclip.Geom[]];
  return polyclip.union(primero, ...resto);
}

const cortar = (a: Poligono | Multi, b: Poligono | Multi): Multi =>
  polyclip.intersection(a as polyclip.Geom, b as polyclip.Geom);

const restar = (a: Poligono | Multi, b: Poligono | Multi): Multi =>
  polyclip.difference(a as polyclip.Geom, b as polyclip.Geom);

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

export function buscarSolapes(
  c: Contexto,
  numerosDeRegistro: readonly number[],
  dosis: readonly Dosis[],
): Solape[] {
  const solapes: Solape[] = [];
  const n = c.prescripcion.length;
  /* Dos figuras cuyas cajas no se tocan no pueden solaparse, así que el corte de
     ese par da vacío siempre. Descartarlo con cuatro comparaciones en vez de un
     recorte exacto no cambia ningun hallazgo y es lo que hace que esto se pueda
     correr en cada tecla: con el lote de ejemplo, 312 registros son 48.516 pares
     y el recorte de todos tardaba 1,1 s (medido). */
  const cajas = c.prescripcion.map((m) => cajaPlana(m.flat()));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (!seCruzan(cajas[i] as Caja, cajas[j] as Caja)) continue;
      const corte = cortar(c.prescripcion[i] as Multi, c.prescripcion[j] as Multi);
      if (corte.length === 0) continue;
      const m2 = Math.abs(areaPlana(corte));
      if (m2 <= RUIDO_M2) continue;
      solapes.push({
        a: numerosDeRegistro[i] ?? i + 1,
        b: numerosDeRegistro[j] ?? j + 1,
        ha: aHa(m2),
        dosisA: dosis[i]?.[0] ?? null,
        dosisB: dosis[j]?.[0] ?? null,
        iguales: claveDosis(dosis[i]) === claveDosis(dosis[j]),
      });
    }
  }
  return solapes;
}

/** Superficie de la prescripción medida en la proyección local, para contrastar
    contra la que da la fórmula del elipsoide (caso F-N01). */
export const superficieProyectada = (c: Contexto): number =>
  aHa(Math.abs(areaPlana(unir(c.prescripcion))));

export const superficieDeLotes = (c: Contexto): number => aHa(areaPlana(unir(c.lotes)));
