/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Armado del conjunto de archivos de un shapefile.

   Un shapefile no es un archivo: son cuatro como mínimo, con el mismo nombre base.
   Acá se juntan, se detecta cuál falta y se dice con cuál pedirlo. Acepta archivos
   sueltos o un .zip (regla G01 y TODO(P-14): en v0.1 solo shapefile).

   Nada de esto adivina: si en el .zip hay dos shapefiles distintos, se informa y se
   pide elegir, no se toma el primero. */

import { unzipSync } from 'fflate';
import { ErrorDeFormato } from './shp';

export const EXTENSIONES = ['shp', 'shx', 'dbf', 'prj', 'cpg'] as const;
export type Extension = (typeof EXTENSIONES)[number];

/** Las tres sin las que no se puede leer el mapa. El .prj se trata aparte: su
    ausencia no impide leer, obliga a que la persona declare el CRS (regla G02). */
export const IMPRESCINDIBLES: readonly Extension[] = ['shp', 'shx', 'dbf'];

export type Conjunto = {
  /** Nombre base compartido, sin extensión. */
  base: string;
  partes: Partial<Record<Extension, Uint8Array>>;
  /** Nombre original de cada archivo, para nombrarlo en los avisos. */
  nombres: Partial<Record<Extension, string>>;
  faltan: Extension[];
  /** Otros nombres base encontrados: el conjunto elegido es `base`. */
  otrosBase: string[];
  /** Archivos que se ignoraron por tener una extensión que no se usa. */
  ignorados: string[];
};

const partirNombre = (nombre: string): { base: string; ext: string } => {
  const limpio = nombre.replace(/\\/g, '/').split('/').pop() ?? nombre;
  const i = limpio.lastIndexOf('.');
  return i <= 0
    ? { base: limpio, ext: '' }
    : { base: limpio.slice(0, i), ext: limpio.slice(i + 1).toLowerCase() };
};

const esExtension = (e: string): e is Extension => (EXTENSIONES as readonly string[]).includes(e);

type Entrada = { nombre: string; datos: Uint8Array };

/** Agrupa por nombre base y devuelve el conjunto más completo. */
export function armar(entradas: readonly Entrada[]): Conjunto {
  const porBase = new Map<string, Entrada[]>();
  const ignorados: string[] = [];

  for (const e of entradas) {
    const { base, ext } = partirNombre(e.nombre);
    // los metadatos de macOS dentro de un .zip no son parte del mapa
    if (e.nombre.includes('__MACOSX/') || base.startsWith('._')) continue;
    if (!esExtension(ext)) {
      ignorados.push(e.nombre);
      continue;
    }
    const lista = porBase.get(base);
    if (lista) lista.push(e);
    else porBase.set(base, [e]);
  }

  if (porBase.size === 0) {
    throw new ErrorDeFormato(
      'No hay ningún shapefile entre los archivos.',
      ignorados.length
        ? `Se recibieron: ${ignorados.slice(0, 6).join(', ')}. Hace falta un .shp con sus .shx y .dbf.`
        : 'Hace falta un .shp con sus .shx y .dbf.',
    );
  }

  // el conjunto más completo gana; con empate, el primero por orden alfabético
  const puntaje = (l: Entrada[]) =>
    l.filter((x) => IMPRESCINDIBLES.includes(partirNombre(x.nombre).ext as Extension)).length;
  const bases = [...porBase.entries()].sort(
    (a, b) => puntaje(b[1]) - puntaje(a[1]) || a[0].localeCompare(b[0]),
  );
  const [base, lista] = bases[0] as [string, Entrada[]];

  const partes: Partial<Record<Extension, Uint8Array>> = {};
  const nombres: Partial<Record<Extension, string>> = {};
  for (const e of lista) {
    const ext = partirNombre(e.nombre).ext as Extension;
    partes[ext] = e.datos;
    nombres[ext] = e.nombre;
  }

  return {
    base,
    partes,
    nombres,
    faltan: IMPRESCINDIBLES.filter((x) => !partes[x]),
    otrosBase: bases.slice(1).map(([b]) => b),
    ignorados,
  };
}

/** Todos los conjuntos que hay en la lista, uno por nombre base.

    Un .zip del límite puede traer un shapefile por lote —un archivo real de Gon
    traía cuatro, «_1» a «_4»— y leer solo uno dejaba los otros tres afuera sin
    avisar. Para la prescripción sigue valiendo `armar`: ahí dos shapefiles
    distintos son una ambigüedad que se informa, no algo para juntar. */
export function armarTodos(entradas: readonly Entrada[]): Conjunto[] {
  const bases = new Map<string, Entrada[]>();
  for (const e of entradas) {
    const { base, ext } = partirNombre(e.nombre);
    if (e.nombre.includes('__MACOSX/') || base.startsWith('._')) continue;
    if (!esExtension(ext)) continue;
    const lista = bases.get(base);
    if (lista) lista.push(e);
    else bases.set(base, [e]);
  }

  return [...bases.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([base, lista]) => {
      const partes: Partial<Record<Extension, Uint8Array>> = {};
      const nombres: Partial<Record<Extension, string>> = {};
      for (const e of lista) {
        const ext = partirNombre(e.nombre).ext as Extension;
        partes[ext] = e.datos;
        nombres[ext] = e.nombre;
      }
      return {
        base,
        partes,
        nombres,
        faltan: IMPRESCINDIBLES.filter((x) => !partes[x]),
        otrosBase: [],
        ignorados: [],
      };
    });
}

/** Abre un .zip en el dispositivo. fflate no sale a la red ni escribe nada. */
export function abrirZip(datos: Uint8Array): Entrada[] {
  let contenido: Record<string, Uint8Array>;
  try {
    contenido = unzipSync(datos);
  } catch (e) {
    throw new ErrorDeFormato(
      'No se pudo abrir el .zip.',
      `${e instanceof Error ? e.message : 'archivo dañado'}. Probá descomprimirlo y cargar los archivos sueltos.`,
    );
  }
  return Object.entries(contenido)
    .filter(([nombre]) => !nombre.endsWith('/'))
    .map(([nombre, datos]) => ({ nombre, datos }));
}

/** Toma lo que eligió la persona (archivos sueltos y/o .zip) y arma un conjunto. */
export async function desdeArchivos(archivos: readonly File[]): Promise<Conjunto> {
  const entradas: Entrada[] = [];
  for (const f of archivos) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (partirNombre(f.name).ext === 'zip') entradas.push(...abrirZip(bytes));
    else entradas.push({ nombre: f.name, datos: bytes });
  }
  return armar(entradas);
}

/** Texto de qué falta y cómo conseguirlo. Sin pedir perdón: qué pasó y qué hacer. */
export function queFalta(c: Conjunto): string | null {
  if (c.faltan.length === 0) return null;
  const lista = c.faltan.map((x) => `.${x}`).join(', ');
  return `Falta ${lista} de «${c.base}». Pedile a quien armó el mapa los cuatro archivos juntos, o un .zip con todos.`;
}
