/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Geometría: superficie, orientación de anillos y validez.

   Para M2 esto solo DETECTA. Reparar es M4, y ninguna reparación que cambie
   superficie o dosis se aplica sola (regla 3 del proyecto). */

import { ES_POLIGONO } from './shp';
import type { Anillo, Registro } from './shp';

/* Superficie sobre el ELIPSOIDE WGS84, no sobre una esfera.

   Esto se corrigió después de medirlo: la versión anterior usaba la fórmula de
   Chamberlain y Duquette con el semieje mayor (6 378 137 m) como si fuera el radio
   de una esfera, y daba **0,26 % de más** en San Luis. Son 26 veces la tolerancia
   técnica propuesta en P-03 (0,01 %): sobre el lote de ejemplo, casi 1 ha y 9 L.
   El área esférica de `turf` tiene el mismo problema, más chico (0,04 %), y por eso
   `docs/06` §5.5 pide no usarla para las cifras del informe.

   La corrección es la **latitud autálica**: una transformación que lleva cada
   latitud a la esfera de igual área del elipsoide. Con ella la fórmula esférica da
   el área elipsoidal con error despreciable (menos de 1e-9 relativo), sin
   dependencias y sin proyectar.

   Para intersecciones y distancias (recortar al límite, M4b) sigue haciendo falta
   una proyección métrica local, como propone `docs/06` §5.5 (D-28). Esto resuelve
   la superficie, que es lo que va al informe. */

const RAD = Math.PI / 180;

// WGS84
const A = 6378137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const E = Math.sqrt(E2);

/** q(φ) de Snyder: proporcional al área del casquete hasta esa latitud.
    El factor (1 − e²) es parte de la definición; sin él el radio autálico queda
    e² grande, o sea 0,67 % de más. */
function q(senoLat: number): number {
  const s = senoLat;
  return (
    (1 - E2) * (s / (1 - E2 * s * s) + (1 / (2 * E)) * Math.log((1 + E * s) / (1 - E * s)))
  );
}

const Q_POLO = q(1);
/** Radio de la esfera que tiene la misma superficie que el elipsoide. */
const RADIO_AUTALICO = A * Math.sqrt(Q_POLO / 2);

/** Latitud autálica: la que hace que la esfera conserve el área del elipsoide. */
function senoAutalico(latGrados: number): number {
  const s = Math.sin(latGrados * RAD);
  const r = q(s) / Q_POLO;
  // el redondeo puede sacar a r de [-1, 1] justo en los polos
  return r > 1 ? 1 : r < -1 ? -1 : r;
}

/** Superficie de un anillo en metros cuadrados. El signo dice la orientación:
    positivo si es horario en (lon, lat), que es el exterior de un shapefile. */
export function areaDelAnillo(anillo: Anillo): number {
  const n = anillo.length;
  if (n < 3) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = anillo[i] as readonly [number, number];
    const b = anillo[(i + 1) % n] as readonly [number, number];
    total += (b[0] - a[0]) * RAD * (2 + senoAutalico(a[1]) + senoAutalico(b[1]));
  }
  return (total * RADIO_AUTALICO * RADIO_AUTALICO) / 2;
}

/** El método que se usó, para declararlo en el informe (docs/06 §5.5). */
export const METODO_SUPERFICIE = 'latitud autálica sobre elipsoide WGS84';

/* En un shapefile el anillo exterior va en sentido horario y las islas al revés.
   Con la fórmula de arriba, un anillo horario en (lon, lat) da área POSITIVA y uno
   antihorario negativa. Así que basta sumar: las islas se restan solas.

   Comprobado con un cuadrado horario en el ecuador, que da positivo. Si algún día
   esto vuelve a dar negativo, el que está al revés es el anillo, no la fórmula. */
export function areaDelRegistro(r: Registro): number {
  let m2 = 0;
  for (const anillo of r.anillos) m2 += areaDelAnillo(anillo);
  return m2;
}

export const aHectareas = (m2: number): number => m2 / 10000;

/** Perímetro de un registro en metros, sumando todos sus anillos.

    Aproximación plana con corrección por latitud: a la escala de un lote (cientos
    de metros) la diferencia contra la elipsoide es despreciable, y lo que se hace
    con esto es comparar contra un ancho de botalón, no medir un alambrado. */
export function perimetroDelRegistro(r: Registro): number {
  let m = 0;
  for (const anillo of r.anillos) {
    for (let i = 1; i < anillo.length; i++) {
      const a = anillo[i - 1] as readonly [number, number];
      const b = anillo[i] as readonly [number, number];
      const latMedia = (((a[1] as number) + (b[1] as number)) / 2) * (Math.PI / 180);
      const dx = ((b[0] as number) - (a[0] as number)) * 111320 * Math.cos(latMedia);
      const dy = ((b[1] as number) - (a[1] as number)) * 110540;
      m += Math.hypot(dx, dy);
    }
  }
  return m;
}

/** Centroide de un registro, por el área firmada del anillo exterior. Devuelve
    null si el anillo es degenerado, para que el que llama decida qué hacer. */
export function centroideDe(r: Registro): [number, number] | null {
  const anillo = r.anillos[0];
  if (!anillo || anillo.length < 3) return null;
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 1; i < anillo.length; i++) {
    const [x0, y0] = anillo[i - 1] as readonly [number, number];
    const [x1, y1] = anillo[i] as readonly [number, number];
    const cruz = x0 * y1 - x1 * y0;
    a2 += cruz;
    cx += (x0 + x1) * cruz;
    cy += (y0 + y1) * cruz;
  }
  if (Math.abs(a2) < 1e-14) {
    /* Anillo sin área: el promedio de los vértices es lo mejor que hay. */
    let sx = 0;
    let sy = 0;
    for (const v of anillo) {
      sx += v[0] as number;
      sy += v[1] as number;
    }
    return [sx / anillo.length, sy / anillo.length];
  }
  return [cx / (3 * a2), cy / (3 * a2)];
}

/** A qué celda de una grilla de `anchoM` metros cae cada registro, por su
    centroide. Devuelve una clave por registro, en el mismo orden, y cadena vacía
    para el que no tiene centroide.

    Vive acá, y no en las reparaciones, porque la usan los dos lados: el
    remuestreo para promediar, y la regla M01 para saber si el remuestreo tendría
    algo que hacer. Con dos copias, una se arregla y la otra queda mintiendo.

    Los metros por grado salen del centro del mapa, igual que en
    `perimetroDelRegistro`. Alcanza: esto agrupa, no mide. */
export function celdasDe(registros: readonly Registro[], anchoM: number): string[] {
  if (!(anchoM > 0) || registros.length === 0) return registros.map(() => '');
  const caja = cajaDe(registros);
  if (!caja) return registros.map(() => '');
  const latMedia = ((caja.minY + caja.maxY) / 2) * (Math.PI / 180);
  const mPorGradoX = 111320 * Math.cos(latMedia);
  if (!(mPorGradoX > 0)) return registros.map(() => '');
  const gx = anchoM / mPorGradoX;
  const gy = anchoM / 110540;
  return registros.map((r) => {
    const c = centroideDe(r);
    if (!c) return '';
    return `${Math.floor((c[0] - caja.minX) / gx)}|${Math.floor((c[1] - caja.minY) / gy)}`;
  });
}

export type Caja = { minX: number; minY: number; maxX: number; maxY: number };

export function cajaDe(registros: readonly Registro[]): Caja | null {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const r of registros)
    for (const anillo of r.anillos)
      for (const [x, y] of anillo) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

export type ProblemaGeometria = {
  /** Número de registro del .shp, base 1. */
  registro: number;
  clase: 'anillo-corto' | 'anillo-abierto' | 'autointerseccion' | 'sin-anillos' | 'coordenada-invalida';
  detalle: string;
  /** Dónde está el problema, cuando se puede señalar un punto. El mapa lo marca:
      «los tramos 156 y 158 se cruzan» no se encuentra a ojo en un anillo de 400
      vértices (pedido de Gon, 30-11-2026). */
  punto?: [number, number];
};

/** Dos segmentos que comparten un extremo no se consideran cruce. */
function seCruzan(
  p1: readonly [number, number],
  p2: readonly [number, number],
  p3: readonly [number, number],
  p4: readonly [number, number],
): boolean {
  const d = (a: readonly [number, number], b: readonly [number, number], c: readonly [number, number]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = d(p3, p4, p1);
  const d2 = d(p3, p4, p2);
  const d3 = d(p1, p2, p3);
  const d4 = d(p1, p2, p4);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

const mismoPunto = (a: readonly [number, number], b: readonly [number, number]): boolean =>
  a[0] === b[0] && a[1] === b[1];

/** Dónde se cruzan dos segmentos de los que ya se sabe que se cruzan. */
function cruceDe(
  p1: readonly [number, number],
  p2: readonly [number, number],
  p3: readonly [number, number],
  p4: readonly [number, number],
): [number, number] {
  const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
  if (d === 0) return [p1[0], p1[1]];
  const s = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
  return [p1[0] + s * (p2[0] - p1[0]), p1[1] + s * (p2[1] - p1[1])];
}

/** Busca cruces de un anillo consigo mismo. O(n²): alcanza para los anillos de un
    lote, que tienen decenas de vértices, no millones. */
function autointersecciones(anillo: Anillo): { detalle: string; punto: [number, number] } | null {
  const n = anillo.length;
  if (n < 4) return null;
  for (let i = 0; i < n - 1; i++) {
    const a1 = anillo[i] as readonly [number, number];
    const a2 = anillo[i + 1] as readonly [number, number];
    for (let j = i + 2; j < n - 1; j++) {
      // el último segmento toca al primero: es el cierre, no un cruce
      if (i === 0 && j === n - 2) continue;
      const b1 = anillo[j] as readonly [number, number];
      const b2 = anillo[j + 1] as readonly [number, number];
      if (mismoPunto(a1, b1) || mismoPunto(a1, b2) || mismoPunto(a2, b1) || mismoPunto(a2, b2)) continue;
      if (seCruzan(a1, a2, b1, b2)) {
        return {
          detalle: `los tramos ${i + 1} y ${j + 1} se cruzan`,
          punto: cruceDe(a1, a2, b1, b2),
        };
      }
    }
  }
  return null;
}

export function revisarGeometria(registros: readonly Registro[]): ProblemaGeometria[] {
  const problemas: ProblemaGeometria[] = [];
  for (const r of registros) {
    /* Un punto o una linea no es una geometria rota: es otra cosa, y de eso habla
       G06. Sin esto, un archivo de rinde con 28.384 puntos —uno real de Gon—
       disparaba G04 con «28.384 geometrias invalidas» y mandaba los 28.384
       numeros de registro al mapa para marcarlos. */
    if (!ES_POLIGONO(r.tipo)) continue;
    if (r.anillos.length === 0) {
      problemas.push({ registro: r.numero, clase: 'sin-anillos', detalle: 'no tiene ningún anillo' });
      continue;
    }
    for (const anillo of r.anillos) {
      for (const [x, y] of anillo) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          problemas.push({
            registro: r.numero,
            clase: 'coordenada-invalida',
            detalle: 'tiene una coordenada que no es un número',
          });
          break;
        }
      }
      if (anillo.length < 4) {
        problemas.push({
          registro: r.numero,
          clase: 'anillo-corto',
          detalle: `un anillo tiene ${anillo.length} vértices y un polígono necesita 4 contando el cierre`,
        });
        continue;
      }
      const primero = anillo[0] as readonly [number, number];
      const ultimo = anillo[anillo.length - 1] as readonly [number, number];
      if (!mismoPunto(primero, ultimo)) {
        problemas.push({
          registro: r.numero,
          clase: 'anillo-abierto',
          detalle: 'un anillo no cierra: el último vértice no coincide con el primero',
        });
      }
      const cruce = autointersecciones(anillo);
      if (cruce) {
        problemas.push({
          registro: r.numero,
          clase: 'autointerseccion',
          detalle: cruce.detalle,
          punto: cruce.punto,
        });
      }
    }
  }
  return problemas;
}

/* --- regla G03: coordenadas dentro del área de trabajo --- */

export type Area = { oesteLon: number; esteLon: number; surLat: number; norteLat: number };

export type FueraDelArea = {
  dentro: boolean;
  /** Si al intercambiar los ejes todo cae dentro, probablemente estén invertidos. */
  entraSiSeIntercambian: boolean;
  caja: Caja | null;
};

const cabe = (c: Caja, a: Area): boolean =>
  c.minX >= a.oesteLon && c.maxX <= a.esteLon && c.minY >= a.surLat && c.maxY <= a.norteLat;

export function revisarArea(caja: Caja | null, area: Area): FueraDelArea {
  if (!caja) return { dentro: false, entraSiSeIntercambian: false, caja };
  const dentro = cabe(caja, area);
  const invertida: Caja = { minX: caja.minY, maxX: caja.maxY, minY: caja.minX, maxY: caja.maxX };
  return { dentro, entraSiSeIntercambian: !dentro && cabe(invertida, area), caja };
}

/** Grados plausibles: una coordenada geográfica nunca sale de estos rangos. */
export function pareceGeografica(caja: Caja | null): boolean {
  if (!caja) return false;
  return (
    caja.minX >= -180 && caja.maxX <= 180 && caja.minY >= -90 && caja.maxY <= 90
  );
}
