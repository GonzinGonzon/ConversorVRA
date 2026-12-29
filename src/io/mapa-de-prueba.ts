/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El mapa de prueba, uno por perfil (docs/01 §8).

   No es una muestra decorativa: está armado para que la prueba parado en el
   monitor responda las cinco preguntas, y cada figura existe por una de ellas.

   1. que el monitor lea el archivo        -> que abra, sin más
   2. que la columna y la unidad sean correctas -> los tres valores se leen en pantalla
   3. que los valores coincidan con los esperados -> dosis cero, media y alta
   4. que corte en cero y fuera de zona    -> el cuadrado de dosis cero y el hueco
   5. que acepte multiparte                -> un objeto con dos partes separadas

   Es chico a propósito: tiene que entrar en el límite de polígonos de cualquier
   equipo y poder recorrerse en unos minutos. */

import { decimalesPara } from './decimales';
import { escribirShapefile, WKT_WGS84, type PoligonoParaEscribir } from './escribir';
import { proyeccionLocal } from '../engine/limite/proyeccion';
import { pideEnteros, type Operacion, type Perfil } from '../profiles/esquema';
import type { Campo } from './dbf';
import type { Anillo } from './shp';

/** Lado de cada cuadrado, en metros. 100 m se recorre caminando. */
const LADO = 100;
/** Separación entre figuras. */
const PASO = 150;

export type OpcionesMapaDePrueba = {
  /** Dónde ponerlo. Por defecto, el centro del mapa que se está exportando, para
      que la prueba se haga cerca del lote y no en otra provincia. */
  centro: { lon: number; lat: number };
  /** Nombre de la columna de dosis. Sale del perfil si lo declara. */
  columna: string;
  /** Dosis media y alta. La baja siempre es cero: es la que prueba el corte. */
  dosisMedia: number;
  dosisAlta: number;
  /** El equipo pide la dosis sin decimales. Tiene que salir igual que la prescripción:
      si no, la prueba parado prueba otro archivo. */
  enteros?: boolean;
};

/** Una figura del mapa de prueba. `fila` 0 es la de abajo (al sur), porque así
    se ve en el monitor: la fila 1 queda al norte. */
export type Figura = {
  n: number;
  dosis: number;
  fila: 0 | 1;
  columna: 0 | 1 | 2;
  /** Cuántas partes tiene el objeto. La 4 tiene dos. */
  partes: number;
  hueco: boolean;
};

/** Lado de cada figura y separación entre figuras, en metros. Para dibujarlas. */
export const GRILLA = { lado: LADO, paso: PASO } as const;

/** Las tres dosis del mapa de prueba, en orden. */
export const dosisDePrueba = (op: OpcionesMapaDePrueba): number[] => [
  0,
  op.dosisMedia,
  op.dosisAlta,
];

export function armarMapaDePrueba(op: OpcionesMapaDePrueba): {
  poligonos: PoligonoParaEscribir[];
  campos: Campo[];
  /** Las figuras, para la hoja imprimible. Qué prueba cada una lo dice la hoja
      con las claves `hoja.f1` a `hoja.f5`: acá no va texto, que iría en un solo
      idioma (regla 10). `fila` y `columna` son su lugar en la grilla de 3 x 2. */
  figuras: Figura[];
} {
  const p = proyeccionLocal({
    minX: op.centro.lon,
    minY: op.centro.lat,
    maxX: op.centro.lon,
    maxY: op.centro.lat,
  });
  const cuadrado = (x: number, y: number, lado = LADO): Anillo => {
    const esquinas: [number, number][] = [
      [x, y],
      [x, y + lado],
      [x + lado, y + lado],
      [x + lado, y],
      [x, y],
    ];
    return esquinas.map(([mx, my]) => p.aGrados([mx, my]));
  };
  /** Un anillo al revés: en un shapefile, un hueco. */
  const hueco = (x: number, y: number, lado: number): Anillo =>
    [...cuadrado(x, y, lado)].reverse() as Anillo;

  const columna = op.columna;
  const campos: Campo[] = [
    { nombre: 'ID', tipo: 'N', largo: 4, decimales: 0 },
    {
      nombre: columna,
      tipo: 'N',
      largo: 9,
      decimales: op.enteros ? decimalesPara(dosisDePrueba(op), true) : 2,
    },
  ];

  const poligonos: PoligonoParaEscribir[] = [
    // 1. dosis cero: prueba que el equipo corte donde la dosis es cero
    { anillos: [cuadrado(0, 0)], atributos: { ID: 1, [columna]: 0 } },
    // 2. dosis media
    { anillos: [cuadrado(PASO, 0)], atributos: { ID: 2, [columna]: op.dosisMedia } },
    // 3. dosis alta
    { anillos: [cuadrado(PASO * 2, 0)], atributos: { ID: 3, [columna]: op.dosisAlta } },
    /* 4. multiparte: UN objeto con DOS partes separadas. Si el monitor lo lee
          como uno solo, acepta multiparte; si lo parte o lo rechaza, no. */
    {
      anillos: [cuadrado(0, PASO), cuadrado(PASO, PASO)],
      atributos: { ID: 4, [columna]: op.dosisMedia },
    },
    /* 5. un polígono con un hueco: adentro del hueco no hay dosis, así que el
          equipo tiene que hacer lo mismo que fuera del mapa. Es la otra mitad de
          la pregunta 4 de la prueba parado. */
    {
      anillos: [cuadrado(PASO * 2, PASO, LADO), hueco(PASO * 2 + 30, PASO + 30, 40)],
      atributos: { ID: 5, [columna]: op.dosisAlta },
    },
  ];

  return {
    poligonos,
    campos,
    figuras: [
      { n: 1, dosis: 0, fila: 0, columna: 0, partes: 1, hueco: false },
      { n: 2, dosis: op.dosisMedia, fila: 0, columna: 1, partes: 1, hueco: false },
      { n: 3, dosis: op.dosisAlta, fila: 0, columna: 2, partes: 1, hueco: false },
      { n: 4, dosis: op.dosisMedia, fila: 1, columna: 0, partes: 2, hueco: false },
      { n: 5, dosis: op.dosisAlta, fila: 1, columna: 2, partes: 1, hueco: true },
    ],
  };
}

/** El mapa de prueba escrito, listo para guardar junto a la prescripción. */
export function escribirMapaDePrueba(op: OpcionesMapaDePrueba) {
  const { poligonos, campos, figuras } = armarMapaDePrueba(op);
  return { ...escribirShapefile(poligonos, campos, { prj: WKT_WGS84 }), figuras };
}

/** Valores que convienen según el perfil y lo que trae la prescripción. */
export function opcionesSegunPerfil(
  perfil: Perfil | null,
  centro: { lon: number; lat: number },
  dosisDelMapa: readonly number[],
  tarea?: Operacion,
): OpcionesMapaDePrueba {
  const positivas = [...dosisDelMapa].filter((d) => d > 0).sort((a, b) => a - b);
  /* Se usan dosis del propio mapa: así el número que aparece en la pantalla del
     monitor es uno que la persona reconoce, y si está mal escalado se nota. */
  const media = positivas[0] ?? 10;
  const alta = positivas.at(-1) ?? 20;
  return {
    centro,
    columna: perfil?.atributos.columnaDosis ?? 'dosis',
    dosisMedia: media,
    dosisAlta: alta === media ? media * 2 : alta,
    ...(pideEnteros(perfil, tarea) ? { enteros: true } : {}),
  };
}
