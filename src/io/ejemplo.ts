/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El lote de ejemplo: un shapefile de verdad, armado en el dispositivo.

   No se descarga nada: se generan los bytes acá y se leen con el MISMO lector que
   un archivo de la persona. Así «Probar con un ejemplo» ejercita el camino real y
   no una simulación, y sigue sin haber ningún pedido a la red.

   Las coordenadas son de una zona rural de San Luis, desplazadas a propósito: es un
   lote inventado, no el de ningún cliente. */

import { escribirShapefile, WKT_WGS84, type PoligonoParaEscribir } from './escribir';
import type { Campo } from './dbf';
import type { Anillo } from './shp';

const CAMPOS: Campo[] = [
  { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
  { nombre: 'dosis', tipo: 'N', largo: 9, decimales: 2 },
  { nombre: 'zona', tipo: 'C', largo: 12, decimales: 0 },
];

/** Generador reproducible: el mismo lote en cada corrida, así la huella no cambia. */
function azar(semilla: number): () => number {
  let s = semilla;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Un rectángulo cerrado, en sentido horario (anillo exterior de un shapefile). */
function rectangulo(x: number, y: number, ancho: number, alto: number): Anillo {
  return [
    [x, y],
    [x, y + alto],
    [x + ancho, y + alto],
    [x + ancho, y],
    [x, y],
  ];
}

export type OpcionesEjemplo = {
  /** Cuántos manchones. Por defecto 312, el caso de docs/01 §13. */
  cuantos?: number;
  /** Sin .prj, para ver el camino de «falta el sistema de coordenadas». */
  sinPrj?: boolean;
  /** Latitud y longitud al revés, para ver la regla G03. */
  ejesInvertidos?: boolean;
};

export function loteDeEjemplo(op: OpcionesEjemplo = {}) {
  const cuantos = op.cuantos ?? 312;
  const r = azar(7);
  const DOSIS = [6, 9, 12];

  // esquina del lote, en grados
  const lon0 = -65.95;
  const lat0 = -33.62;
  const ancho = 0.028;
  const alto = 0.02;

  /* Los manchones van en una grilla con margen, no sueltos al azar.

     La version anterior los tiraba en cualquier lado y varios se pisaban: la regla
     G07 lo detectaba y bloqueaba el paso. Un lote de ejemplo no puede frenar el
     flujo que sirve para aprender el flujo. Cada manchon vive en su celda, con
     lugar de sobra, y el azar le da la posicion y el tamano adentro de ella. */
  const columnas = Math.ceil(Math.sqrt(cuantos));
  const filas = Math.ceil(cuantos / columnas);
  const celdaAncho = ancho / columnas;
  const celdaAlto = alto / filas;
  // el margen deja un pasillo entre celdas para que dos manchones no se toquen
  const margen = 0.22;

  const poligonos: PoligonoParaEscribir[] = [];
  for (let i = 0; i < cuantos; i++) {
    const col = i % columnas;
    const fil = Math.floor(i / columnas);
    const libreAncho = celdaAncho * (1 - 2 * margen);
    const libreAlto = celdaAlto * (1 - 2 * margen);
    const w = libreAncho * (0.45 + r() * 0.5);
    const h = libreAlto * (0.45 + r() * 0.5);
    const x = lon0 + col * celdaAncho + celdaAncho * margen + r() * (libreAncho - w);
    const y = lat0 + fil * celdaAlto + celdaAlto * margen + r() * (libreAlto - h);
    const anillo = rectangulo(x, y, w, h);
    poligonos.push({
      anillos: [op.ejesInvertidos ? invertir(anillo) : anillo],
      atributos: {
        ID: i + 1,
        dosis: DOSIS[i % DOSIS.length] as number,
        zona: `m${String(i + 1).padStart(3, '0')}`,
      },
    });
  }

  const escrito = escribirShapefile(poligonos, CAMPOS, { prj: op.sinPrj ? null : WKT_WGS84 });
  const base = 'lote_ejemplo';
  const entradas: { nombre: string; datos: Uint8Array }[] = [
    { nombre: `${base}.shp`, datos: escrito.shp },
    { nombre: `${base}.shx`, datos: escrito.shx },
    { nombre: `${base}.dbf`, datos: escrito.dbf },
    { nombre: `${base}.cpg`, datos: escrito.cpg },
  ];
  if (escrito.prj) entradas.push({ nombre: `${base}.prj`, datos: escrito.prj });
  return entradas;
}

const invertir = (a: Anillo): Anillo => a.map(([x, y]) => [y, x] as const);
