/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Operaciones que producen geometría nueva: recortar al límite, quitar la dosis
   sobre las exclusiones y sacar los fragmentos que quedan.

   `medir.ts` solo mide; esto devuelve polígonos. Las dos trabajan igual: se
   proyecta a metros, se opera ahí y se vuelve a grados. Operar en grados daría
   figuras estiradas y distancias que no son metros.

   Nada de esto se aplica solo: cambian superficie y dosis, así que el que las
   llama tiene que mostrar el antes y el después y esperar confirmación
   (regla 3 del proyecto). */

import * as polyclip from 'polyclip-ts';
import type { Anillo, Registro } from '../../io/shp';
import type { PoligonoLimite } from '../../io/limite/modelo';
import { claveDosis, type Dosis, type Mapa } from '../mapa';
import { aHectareas, areaDelAnillo, revisarGeometria } from '../../io/geometria';
import { clasificarPorContencion } from '../../io/limite/contencion';
import { RUIDO_M2 } from './medir';
import {
  cajaDeAnillos,
  proyeccionLocal,
  proyectarAnillo,
  type Proyeccion,
} from './proyeccion';

type Par = [number, number];
type AnilloPlano = Par[];
type Poligono = AnilloPlano[];
type Multi = Poligono[];

const aPoligono = (anillos: readonly Anillo[], p: Proyeccion): Poligono =>
  anillos.map((a) => proyectarAnillo(a, p).map(([x, y]) => [x, y] as Par));

/* Los anillos de UN registro no son «el primero exterior y los demás huecos»: un
   registro multiparte trae varias partes, y el shapefile las distingue por la
   orientación, que muchos programas escriben al revés. Por eso se clasifican por
   contención, igual que el límite del lote (L01).

   Tomar el primer anillo como exterior y restar los demás borraba partes enteras:
   en un archivo real, un registro de 19,79 ha quedaba en 2,03 ha, y con eso se
   medía cuánto caía fuera del límite (encontrado con un archivo de Gon, 30-11-2026). */
const aMulti = (anillos: readonly Anillo[], p: Proyeccion): Multi =>
  clasificarPorContencion(anillos).poligonos.map((poli) =>
    aPoligono([poli.exterior, ...poli.huecos], p),
  );

/* polyclip sigue la convención de GeoJSON: exterior antihorario. El shapefile usa
   la contraria: exterior horario, huecos antihorarios. Si no se da vuelta acá, una
   reparación produce un archivo con el exterior invertido, que es exactamente el
   error que L01 existe para atrapar, y además las superficies dan negativas.

   El primer anillo de cada polígono es el exterior y los demás son huecos, así que
   la orientación se fija por posición y no por el signo que venga. */
function aGrados(poli: Poligono, p: Proyeccion): Anillo[] {
  return poli.map((anillo, i) => {
    const enGrados = anillo.map((q) => p.aGrados(q)) as Anillo;
    const debeSerPositiva = i === 0; // exterior horario, huecos al revés
    return areaDelAnillo(enGrados) > 0 === debeSerPositiva
      ? enGrados
      : ([...enGrados].reverse() as Anillo);
  });
}

/** Proyección que abarca todo lo que se va a operar. */
function proyeccionDe(mapa: Mapa, otros: readonly PoligonoLimite[]): Proyeccion {
  const anillos: Anillo[] = [
    ...mapa.registros.flatMap((r) => r.anillos),
    ...otros.flatMap((p) => [p.exterior, ...p.huecos]),
  ];
  const caja = cajaDeAnillos(anillos);
  if (!caja) throw new Error('no hay geometría para recortar');
  return proyeccionLocal(caja);
}

function unir(gs: readonly Poligono[]): Multi {
  if (gs.length === 0) return [];
  const [primero, ...resto] = gs as [Poligono, ...Poligono[]];
  return polyclip.union(primero, ...resto);
}

/** Convierte el resultado de una operación en registros, uno por polígono.

    Recortar puede AUMENTAR la cantidad de objetos: un manchón partido en dos por
    el borde del lote son dos polígonos. El presupuesto de error lo muestra. */
function aRegistros(
  resultado: Multi,
  p: Proyeccion,
  /* La tupla entera, no un valor: cada pedazo que sale del recorte se lleva la
     dosis de TODOS los productos del registro del que salió (D-130). */
  dosis: Dosis,
  desde: number,
): { registros: Registro[]; dosis: Dosis[] } {
  const registros: Registro[] = [];
  const valores: Dosis[] = [];
  let n = desde;
  for (const poli of resultado) {
    if (poli.length === 0) continue;
    const anillos = aGrados(poli, p);
    /* Un pedazo sin superficie no es un polígono: es una astilla que deja el
       recorte cuando dos bordes se tocan. Llevarla al archivo de salida sumaría
       un objeto que el monitor tiene que leer y que no cubre nada. */
    const m2 = Math.abs(areaDelAnillo(anillos[0] as Anillo));
    if (m2 <= RUIDO_M2) continue;
    registros.push({ numero: n++, tipo: 5, anillos });
    valores.push([...dosis]);
  }
  return { registros, dosis: valores };
}

/* ---------- recortar al límite ---------- */

/** Deja solo lo que cae dentro de los lotes elegidos. */
export function recortarAlLimite(mapa: Mapa, lotes: readonly PoligonoLimite[]): Mapa {
  if (lotes.length === 0) return mapa;
  const p = proyeccionDe(mapa, lotes);
  const lote = unir(lotes.map((l) => aPoligono([l.exterior, ...l.huecos], p)));
  if (lote.length === 0) return mapa;

  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  for (let i = 0; i < mapa.registros.length; i++) {
    const r = mapa.registros[i] as Registro;
    const corte = polyclip.intersection(aMulti(r.anillos, p) as polyclip.Geom, lote as polyclip.Geom);
    const salida = aRegistros(corte, p, mapa.dosis[i] ?? [], registros.length + 1);
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }
  return { registros, dosis };
}

/* ---------- arreglar geometrías inválidas ---------- */

/** Desarma los anillos cruzados y cierra los abiertos (regla G04).

    Una unión de un polígono consigo mismo es lo que deshace un nudo: polyclip corta
    en el cruce y devuelve anillos que cierran. Un «moño» queda partido en dos
    polígonos, así que la cantidad de objetos puede subir y la superficie puede
    bajar —el lóbulo que se contaba dos veces se cuenta una—. Por eso NO es una
    reparación técnica: el presupuesto de error lo muestra antes de aplicar.

    Los registros sanos no se tocan. Pasarlos igual por polyclip les movería
    vértices sin motivo, y el presupuesto mostraría un cambio que no hizo falta.

    Existe porque un archivo con un anillo cruzado frenaba el flujo y la única
    salida era volver al SIG a arreglarlo (pedido de Gon, 30-11-2026). */
export function arreglarGeometria(mapa: Mapa): Mapa {
  const rotos = new Set(revisarGeometria(mapa.registros).map((p) => p.registro));
  if (rotos.size === 0) return mapa;

  const p = proyeccionDe(mapa, []);
  const registros: Registro[] = [];
  const dosis: Dosis[] = [];

  for (let i = 0; i < mapa.registros.length; i++) {
    const r = mapa.registros[i] as Registro;
    const d = mapa.dosis[i] ?? [];

    const dejarComoEsta = () => {
      registros.push({ ...r, numero: registros.length + 1 });
      dosis.push(d);
    };

    if (!rotos.has(r.numero)) {
      dejarComoEsta();
      continue;
    }

    let limpio: Multi = [];
    try {
      limpio = polyclip.union(aMulti(r.anillos, p) as polyclip.Geom);
    } catch {
      limpio = [];
    }
    const salida = aRegistros(limpio, p, d, registros.length + 1);
    /* Si polyclip no pudo con este registro, se deja como estaba: la regla lo va a
       seguir marcando, que es la verdad, en vez de perder el polígono. */
    if (salida.registros.length === 0) {
      dejarComoEsta();
      continue;
    }
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }

  return { registros, dosis };
}

/* ---------- quitar la dosis sobre las exclusiones ---------- */

/** Le saca a cada polígono la parte que pisa una exclusión. */
export function quitarSobreExclusiones(
  mapa: Mapa,
  exclusiones: readonly PoligonoLimite[],
): Mapa {
  if (exclusiones.length === 0) return mapa;
  const p = proyeccionDe(mapa, exclusiones);
  const excl = unir(exclusiones.map((x) => aPoligono([x.exterior, ...x.huecos], p)));
  if (excl.length === 0) return mapa;

  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  for (let i = 0; i < mapa.registros.length; i++) {
    const r = mapa.registros[i] as Registro;
    const resto = polyclip.difference(aMulti(r.anillos, p) as polyclip.Geom, excl as polyclip.Geom);
    const salida = aRegistros(resto, p, mapa.dosis[i] ?? [], registros.length + 1);
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }
  return { registros, dosis };
}

/* ---------- fragmentos mínimos ---------- */

/** Hectáreas de un registro: exteriores menos huecos. */
const haDe = (r: Registro): number =>
  r.anillos.reduce((a, anillo, i) => {
    const area = aHectareas(Math.abs(areaDelAnillo(anillo)));
    return i === 0 ? a + area : a - area;
  }, 0);

/** Cuántos fragmentos quedan por debajo del umbral, y cuántas hectáreas suman. */
export function contarFragmentos(
  mapa: Mapa,
  umbralHa: number,
): { cuantos: number; hectareas: number } {
  let cuantos = 0;
  let hectareas = 0;
  for (const r of mapa.registros) {
    const ha = haDe(r);
    if (ha < umbralHa) {
      cuantos++;
      hectareas += ha;
    }
  }
  return { cuantos, hectareas };
}

/** Saca los polígonos más chicos que el umbral. Recortar deja astillas en el
    borde del lote y llevarlas al monitor no sirve de nada. */
export function eliminarFragmentos(mapa: Mapa, umbralHa: number): Mapa {
  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  let n = 1;
  for (let i = 0; i < mapa.registros.length; i++) {
    const r = mapa.registros[i] as Registro;
    if (haDe(r) < umbralHa) continue;
    registros.push({ ...r, numero: n++ });
    dosis.push(mapa.dosis[i] ?? []);
  }
  return { registros, dosis };
}

/* ---------- G07: unir los solapados de la misma dosis ---------- */

/** Une los polígonos que se pisan y tienen la misma dosis. No cambia la dosis de
    ninguna zona: deja de contar dos veces la superficie compartida, que es el
    problema que informa G07. */
export function unirSolapadosDeIgualDosis(mapa: Mapa): Mapa {
  if (mapa.registros.length < 2) return mapa;
  const p = proyeccionDe(mapa, []);

  // se agrupa por valor de dosis y se unen los de cada grupo
  const porDosis = new Map<string, number[]>();
  for (let i = 0; i < mapa.registros.length; i++) {
    const clave = claveDosis(mapa.dosis[i]);
    const ya = porDosis.get(clave);
    if (ya) ya.push(i);
    else porDosis.set(clave, [i]);
  }

  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  for (const indices of porDosis.values()) {
    const poligonos = indices.map((i) => aPoligono((mapa.registros[i] as Registro).anillos, p));
    const unido = unir(poligonos);
    const valor = mapa.dosis[indices[0] as number] ?? [];
    const salida = aRegistros(unido, p, valor, registros.length + 1);
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }
  return { registros, dosis };
}

/** Agranda al ancho de trabajo los manchones que no llegan a esa medida (D-237).

    **Por qué existe.** Un mapa de aplicación por manchones trae polígonos del
    tamaño del píxel con el que se clasificó: en el archivo con el que se midió
    esto, 924 rectángulos de 4,10 × 4,09 m, a 7,96 m de mediana del vecino más
    cercano. No son ruido ni astillas del recorte: son los manchones a tratar, y
    suman 4,34 ha de 21,34, el 20 % del lote.

    Lo que no se puede hacer con ellos es borrarlos, que era la única reparación
    que se ofrecía. Y unirlos tampoco: no se tocan.

    **Qué hace.** Un equipo no coloca menos que su franja. Pasar por encima de un
    manchón de 4 m con 7 m de ancho trata 7 m, no 4: el archivo decía una cosa y
    la máquina iba a hacer otra. Así que cada manchón más angosto que el ancho de
    trabajo se reemplaza por el rectángulo centrado en el mismo lugar que sí lo
    alcanza, y después se unen los que quedaron pisándose. El resultado dice lo
    que de verdad va a pasar en el lote.

    El que ya es más ancho que la franja NO se toca: se copia tal cual, con sus
    vértices y sus huecos. Solo crecen los que no llegaban.

    Crece la superficie y crece el producto, así que no se aplica sola (regla 3) y
    la tabla de costo lo muestra antes. */
export function agrandarAlAncho(mapa: Mapa, anchoM: number): Mapa {
  if (mapa.registros.length === 0 || !(anchoM > 0)) return mapa;
  const p = proyeccionDe(mapa, []);

  /* Se agrupa por dosis igual que al unir solapados: el rectángulo agrandado puede
     pisar al vecino, y dos manchones de la MISMA dosis que se pisan son uno solo.
     Los de dosis distinta se dejan pisándose a propósito: fundirlos elegiría una
     dosis por el otro, y esa no es una decisión del conversor (regla 3). */
  const porDosis = new Map<string, Poligono[]>();
  const valorDe = new Map<string, Dosis>();
  for (let i = 0; i < mapa.registros.length; i++) {
    const r = mapa.registros[i] as Registro;
    const enMetros = r.anillos.map((a) => a.map((q) => p.aMetros(q)) as AnilloPlano);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const a of enMetros)
      for (const [x, y] of a) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    const ancho = x1 - x0;
    const alto = y1 - y0;
    /* El que ya llega por los dos lados se copia tal cual. Reemplazarlo por su caja
       convertiría cada zona irregular en un rectángulo, que es perder el mapa. */
    const poli: Poligono =
      ancho >= anchoM && alto >= anchoM
        ? aPoligono(r.anillos, p)
        : (() => {
            const cx = (x0 + x1) / 2;
            const cy = (y0 + y1) / 2;
            const w = Math.max(ancho, anchoM) / 2;
            const h = Math.max(alto, anchoM) / 2;
            return [
              [
                [cx - w, cy - h],
                [cx + w, cy - h],
                [cx + w, cy + h],
                [cx - w, cy + h],
                [cx - w, cy - h],
              ] as AnilloPlano,
            ];
          })();
    const clave = claveDosis(mapa.dosis[i]);
    const ya = porDosis.get(clave);
    if (ya) ya.push(poli);
    else {
      porDosis.set(clave, [poli]);
      valorDe.set(clave, mapa.dosis[i] ?? []);
    }
  }

  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  for (const [clave, polis] of porDosis) {
    const salida = aRegistros(unir(polis), p, valorDe.get(clave) ?? [], registros.length + 1);
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }
  return { registros, dosis };
}

/* ---------- reparaciones del límite ---------- */

/** Convierte una línea en polígono cerrándola. Para la ruta dibujada a mano. */
export function lineaAPoligono(anillo: Anillo): PoligonoLimite {
  const a = anillo[0] as readonly [number, number];
  const z = anillo[anillo.length - 1] as readonly [number, number];
  const cerrado = a[0] === z[0] && a[1] === z[1] ? anillo : ([...anillo, a] as Anillo);
  return { n: 1, exterior: cerrado, huecos: [], nombre: null };
}

/** Se queda con el contorno exterior de cada lote y descarta los anillos interiores.

    Para los equipos que no admiten huecos (L08, D-140, P-53). Del T100: con anillos
    interiores el control decía que las líneas de perímetro se entrecruzan y no podía
    planificar la ruta; con solo el exterior, salió.

    Las exclusiones NO se tocan, y eso es la mitad de la reparación: `resolver` ya
    puso cada hueco en la lista de exclusiones, así que lo que el control no sabe
    leer sale del contorno y el hueco se sigue midiendo en L06, se sigue informando
    y se sigue escribiendo en la salida como polígono aparte. Borrarlo de verdad
    sería esconder un obstáculo real.

    El lote medido queda más grande, justo por la superficie de los huecos, y eso
    mueve las cifras de L04 y L07. Por eso no se aplica sola (regla 3). */
export const sinHuecosEnElContorno = (lotes: readonly PoligonoLimite[]): PoligonoLimite[] =>
  lotes.map((p) => (p.huecos.length === 0 ? p : { ...p, huecos: [] }));

/** ¿Hay algún hueco que sacar? Sin esto no se ofrece la reparación. */
export const hayHuecosEnElContorno = (lotes: readonly PoligonoLimite[]): boolean =>
  lotes.some((p) => p.huecos.length > 0);

/** Da vuelta los ejes de todos los anillos del límite. */
export const intercambiarEjesDelLimite = (p: PoligonoLimite): PoligonoLimite => ({
  ...p,
  exterior: p.exterior.map(([x, y]) => [y, x] as const),
  huecos: p.huecos.map((h) => h.map(([x, y]) => [y, x] as const)),
});
