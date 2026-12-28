/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Clasificación de anillos por CONTENCIÓN, no por orientación (regla L01).

   Un shapefile no marca cuál anillo es exterior y cuál es hueco: lo dice la
   orientación (exterior horario, huecos antihorarios). El problema es que muchos
   programas escriben la orientación al revés, y entonces un lector que confía en
   ella toma el exterior por un hueco y el lote «desaparece» o cambia de superficie.

   Por eso acá se clasifica contando cuántos anillos rodean a cada uno: par =
   exterior, impar = hueco. Después se compara con lo que diría la orientación. Si
   las dos lecturas dan la misma superficie, la diferencia es solo de orientación y
   se arregla sola (técnica). Si dan superficies distintas, el límite se bloquea:
   no se puede elegir por nosotros cuál de las dos es el lote. */

import { areaDelAnillo } from '../geometria';
import type { Anillo } from '../shp';
import type { PoligonoLimite } from './modelo';

/** ¿Está el punto dentro del anillo? Cruces de rayo, en grados. */
export function puntoEnAnillo(p: readonly [number, number], anillo: Anillo): boolean {
  let dentro = false;
  const n = anillo.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = anillo[i] as readonly [number, number];
    const b = anillo[j] as readonly [number, number];
    const cruza = a[1] > p[1] !== b[1] > p[1];
    if (cruza && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) dentro = !dentro;
  }
  return dentro;
}

/* Un punto JUSTO SOBRE el borde no está ni adentro ni afuera, y el conteo de
   cruces decide por azar según de qué lado cayó el redondeo. No es un caso raro:
   cuando el recorte al límite parte un polígono, los huecos quedan con vértices
   exactamente sobre el exterior, y ahí el primer vértice miente la mitad de las
   veces. Con el archivo de un cliente eso promovía 9 huecos de un polígono de 229
   anillos a exteriores: los huecos se rellenaban y se comían los polígonos de otra
   dosis que vivían adentro (D-215). */
const EN_EL_BORDE = 1e-9; // grados; ~0,1 mm

/** ¿El punto cae sobre alguna arista del anillo? */
function sobreElBorde(p: readonly [number, number], anillo: Anillo): boolean {
  const n = anillo.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = anillo[i] as readonly [number, number];
    const b = anillo[j] as readonly [number, number];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const largo2 = dx * dx + dy * dy;
    if (largo2 === 0) {
      if (Math.abs(p[0] - a[0]) <= EN_EL_BORDE && Math.abs(p[1] - a[1]) <= EN_EL_BORDE) return true;
      continue;
    }
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / largo2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = a[0] + t * dx - p[0];
    const cy = a[1] + t * dy - p[1];
    if (cx * cx + cy * cy <= EN_EL_BORDE * EN_EL_BORDE) return true;
  }
  return false;
}

/** ¿El anillo `a` está adentro del anillo `b`?

    Se prueban los vértices de `a` SALTEANDO los que caen sobre el borde de `b`, y
    manda el primero que sí decide. Si todos están sobre el borde, los dos anillos
    son el mismo contorno y ninguno rodea al otro. */
function anilloDentroDe(a: Anillo, b: Anillo): boolean {
  for (const v of a) {
    const p = v as readonly [number, number];
    if (sobreElBorde(p, b)) continue;
    return puntoEnAnillo(p, b);
  }
  return false;
}

type CajaPlana = readonly [x0: number, y0: number, x1: number, y1: number];

function cajaDelAnillo(a: Anillo): CajaPlana {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of a) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

const cabeEn = (a: CajaPlana, b: CajaPlana): boolean =>
  a[0] >= b[0] - EN_EL_BORDE &&
  a[1] >= b[1] - EN_EL_BORDE &&
  a[2] <= b[2] + EN_EL_BORDE &&
  a[3] <= b[3] + EN_EL_BORDE;

export type Clasificacion = {
  poligonos: PoligonoLimite[];
  /** Anillos que quedaron adentro de dos exteriores distintos o cruzados. */
  problemas: { anillo: number; problema: 'hueco-suelto' | 'anillos-cruzados' }[];
  /** La orientación decía otra cosa que la contención. */
  orientacionInvertida: boolean;
  /** Las dos lecturas dan superficies distintas: no se puede elegir por el usuario. */
  ambiguo: boolean;
};

/** Agrupa los anillos de un shapefile en polígonos con exterior y huecos. */
export function clasificarPorContencion(anillos: readonly Anillo[]): Clasificacion {
  const problemas: Clasificacion['problemas'] = [];
  if (anillos.length === 0) {
    return { poligonos: [], problemas, orientacionInvertida: false, ambiguo: false };
  }

  /* Primero las cajas: un anillo no puede estar adentro de otro si su caja se sale.
     Un registro de cientos de partes las compara todas contra todas, y sin esto se
     recorrían los vértices de cada par. */
  const cajas = anillos.map(cajaDelAnillo);

  // cuántos anillos rodean a cada uno
  const rodeanA = anillos.map((a, i) => {
    const dentroDe: number[] = [];
    for (let j = 0; j < anillos.length; j++) {
      if (i === j) continue;
      if (!cabeEn(cajas[i] as CajaPlana, cajas[j] as CajaPlana)) continue;
      if (anilloDentroDe(a, anillos[j] as Anillo)) dentroDe.push(j);
    }
    return dentroDe;
  });

  const esExterior = rodeanA.map((d) => d.length % 2 === 0);

  // cada hueco cuelga del exterior más chico que lo rodea
  const poligonos: PoligonoLimite[] = [];
  const indiceDePoligono = new Map<number, number>();
  let n = 1;
  for (let i = 0; i < anillos.length; i++) {
    if (!esExterior[i]) continue;
    indiceDePoligono.set(i, poligonos.length);
    poligonos.push({ n: n++, exterior: anillos[i] as Anillo, huecos: [], nombre: null });
  }

  for (let i = 0; i < anillos.length; i++) {
    if (esExterior[i]) continue;
    const candidatos = (rodeanA[i] as number[]).filter((j) => esExterior[j]);
    if (candidatos.length === 0) {
      problemas.push({ anillo: i + 1, problema: 'hueco-suelto' });
      continue;
    }
    // el exterior más chico de los que lo rodean es su dueño
    let dueño = candidatos[0] as number;
    let menor = Math.abs(areaDelAnillo(anillos[dueño] as Anillo));
    for (const j of candidatos.slice(1)) {
      const a = Math.abs(areaDelAnillo(anillos[j] as Anillo));
      if (a < menor) {
        menor = a;
        dueño = j;
      }
    }
    const indice = indiceDePoligono.get(dueño);
    if (indice !== undefined) (poligonos[indice] as PoligonoLimite).huecos.push(anillos[i] as Anillo);
  }

  /* Lo que diría la orientación: horario (área positiva con nuestra fórmula) es
     exterior. Si coincide con la contención, no hay nada que decir. */
  const porOrientacion = anillos.map((a) => areaDelAnillo(a) > 0);
  const orientacionInvertida = esExterior.some((v, i) => v !== porOrientacion[i]);

  /* La lectura por orientación solo cuenta como alternativa si da una figura
     posible. Un anillo suelto escrito al revés sería «un hueco sin exterior»: eso
     no es otra interpretación del lote, es un archivo con la orientación dada
     vuelta. Ahí la contención manda y alcanza con normalizar (técnica).
     Ambiguo de verdad es cuando las dos lecturas son posibles y dan superficies
     distintas: ahí no podemos elegir por el usuario y el límite se bloquea. */
  const orientacionEsPosible =
    porOrientacion.some((v) => v) &&
    porOrientacion.every(
      (v, i) => v || (rodeanA[i] as number[]).some((j) => porOrientacion[j]),
    );

  const superficiePorContencion = sumar(esExterior, anillos);
  const superficiePorOrientacion = sumar(porOrientacion, anillos);
  const base = Math.max(Math.abs(superficiePorContencion), Math.abs(superficiePorOrientacion));
  const ambiguo =
    orientacionEsPosible &&
    base > 0 &&
    Math.abs(superficiePorContencion - superficiePorOrientacion) / base > 1e-9;

  return { poligonos, problemas, orientacionInvertida, ambiguo };
}

/** Suma exteriores y resta huecos, según qué anillo sea cuál. */
function sumar(esExterior: readonly boolean[], anillos: readonly Anillo[]): number {
  let total = 0;
  for (let i = 0; i < anillos.length; i++) {
    const a = Math.abs(areaDelAnillo(anillos[i] as Anillo));
    total += esExterior[i] ? a : -a;
  }
  return total;
}

/** Deja el exterior en sentido horario y los huecos al revés, como pide el formato.
    Es una reparación técnica: no mueve ni un vértice, solo da vuelta el orden. */
export function normalizarOrientacion(p: PoligonoLimite): PoligonoLimite {
  const alDerecho = (a: Anillo, debeSerPositiva: boolean): Anillo =>
    areaDelAnillo(a) > 0 === debeSerPositiva ? a : ([...a].reverse() as Anillo);
  return {
    ...p,
    exterior: alDerecho(p.exterior, true),
    huecos: p.huecos.map((h) => alDerecho(h, false)),
  };
}
