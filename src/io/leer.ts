/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Junta todo: conjunto de archivos -> lectura -> lo que la interfaz necesita saber.

   Esto NO decide si el archivo sirve: solo describe lo que hay, con sus problemas.
   Juzgar es del motor de reglas (M3). La separación importa porque las reglas
   dependen del perfil del equipo y la lectura no. */

import { armar, desdeArchivos, type Conjunto, queFalta } from './conjunto';
import { leerDbf, type Campo, type LecturaDbf, ES_NUMERICO } from './dbf';
import { ErrorDeFormato, leerShp, ES_POLIGONO, nombreDeTipo, type LecturaShp } from './shp';
import { hectareasDe } from './a-wgs84';
import { describir, esWgs84, leerPrj, type Crs } from './prj';
import {
  cajaDe,
  pareceGeografica,
  revisarArea,
  revisarGeometria,
  type Area,
  type Caja,
  type ProblemaGeometria,
} from './geometria';
import { huella } from './huella';
import type { Mensaje } from '../i18n/index';

export type Huellas = Partial<Record<string, string>>;

export type Lectura = {
  conjunto: Conjunto;
  shp: LecturaShp;
  dbf: LecturaDbf;
  crs: Crs;
  /** Cómo se nombra el sistema de coordenadas, sin decir todavía en qué idioma. */
  crsTexto: Mensaje;
  esWgs84: boolean;

  caja: Caja | null;
  /** Hectáreas por registro, en el mismo orden que shp.registros. */
  hectareasPorRegistro: number[];
  hectareasTotales: number;

  /** Cuántos registros hay de cada tipo que no sea polígono. */
  tiposNoPoligono: { tipo: number; nombre: Mensaje; cuantos: number }[];
  problemas: ProblemaGeometria[];
  area: ReturnType<typeof revisarArea>;
  /** Las coordenadas están en un rango de grados plausible. */
  pareceGeografica: boolean;

  /** Columnas candidatas a dosis: numéricas, con al menos un valor. */
  columnasNumericas: Campo[];
  huellas: Huellas;
  avisos: Mensaje[];
};

export type OpcionesLectura = {
  area: Area;
  /** CRS declarado por la persona cuando falta el .prj. Nunca se deduce. */
  crsDeclarado?: Crs;
};

export async function leerConjunto(c: Conjunto, op: OpcionesLectura): Promise<Lectura> {
  const falta = queFalta(c);
  if (falta) throw new ErrorDeFormato(falta);

  const shp = leerShp(bufferDe(c.partes.shp as Uint8Array), c.partes.shx ? bufferDe(c.partes.shx) : undefined);
  /* El .cpg declara con qué codificación está escrito el texto del .dbf. QGIS lo
     escribe y exporta en UTF-8; ArcGIS suele usar la página de códigos de Windows
     y no siempre lo escribe. Sin el .cpg, el lector mira los bytes. */
  const dbf = leerDbf(bufferDe(c.partes.dbf as Uint8Array), c.partes.cpg);

  const crs: Crs = c.partes.prj
    ? leerPrj(new TextDecoder('utf-8').decode(c.partes.prj))
    : (op.crsDeclarado ?? { clase: 'sin-prj' });

  const avisos = [...shp.avisos, ...dbf.avisos];
  if (shp.registros.length !== dbf.filas.length) {
    avisos.push({
      clave: 'lee.cuentaDistinta',
      vars: { g: shp.registros.length, f: dbf.filas.length },
    });
  }
  if (dbf.borradas.length > 0) {
    avisos.push({ clave: 'lee.borradas', vars: { n: dbf.borradas.length } });
  }
  if (c.otrosBase.length > 0) {
    avisos.push({ clave: 'lee.otrosShapefiles', vars: { b: c.base, l: c.otrosBase.join(', ') } });
  }

  const hectareasPorRegistro = hectareasDe(shp.registros, crs);
  const caja = cajaDe(shp.registros);

  const conteo = new Map<number, number>();
  for (const r of shp.registros) {
    if (r.tipo !== 0 && !ES_POLIGONO(r.tipo)) conteo.set(r.tipo, (conteo.get(r.tipo) ?? 0) + 1);
  }

  const columnasNumericas = dbf.campos.filter(
    (c2) => ES_NUMERICO(c2.tipo) && dbf.filas.some((f) => typeof f[c2.nombre] === 'number'),
  );

  return {
    conjunto: c,
    shp,
    dbf,
    crs,
    crsTexto: describir(crs),
    esWgs84: esWgs84(crs),
    caja,
    hectareasPorRegistro,
    hectareasTotales: hectareasPorRegistro.reduce((a, b) => a + b, 0),
    tiposNoPoligono: [...conteo.entries()].map(([tipo, cuantos]) => ({
      tipo,
      nombre: nombreDeTipo(tipo),
      cuantos,
    })),
    problemas: revisarGeometria(shp.registros),
    area: revisarArea(caja, op.area),
    pareceGeografica: pareceGeografica(caja),
    columnasNumericas,
    huellas: await huellasDe(c),
    avisos,
  };
}

export async function leerArchivos(archivos: readonly File[], op: OpcionesLectura): Promise<Lectura> {
  return leerConjunto(await desdeArchivos(archivos), op);
}

/** Para las pruebas y el lote de ejemplo, que no vienen de un <input type=file>. */
export async function leerEntradas(
  entradas: readonly { nombre: string; datos: Uint8Array }[],
  op: OpcionesLectura,
): Promise<Lectura> {
  return leerConjunto(armar(entradas), op);
}

async function huellasDe(c: Conjunto): Promise<Huellas> {
  const h: Huellas = {};
  for (const [ext, datos] of Object.entries(c.partes)) {
    if (datos) h[ext] = await huella(datos);
  }
  return h;
}

/** Una vista de Uint8Array puede apuntar a un tramo de un buffer mayor. */
function bufferDe(u: Uint8Array): ArrayBuffer {
  if (u.byteOffset === 0 && u.byteLength === u.buffer.byteLength) return u.buffer as ArrayBuffer;
  return u.slice().buffer as ArrayBuffer;
}

/* --- resumen de una columna de dosis, para la vista previa y el balance --- */

export type ResumenColumna = {
  columna: string;
  valores: (number | null)[];
  distintos: number[];
  vacios: number;
  negativos: number;
  noNumericos: number;
  minimo: number | null;
  maximo: number | null;
};

export function resumirColumna(l: Lectura, columna: string): ResumenColumna {
  const valores: (number | null)[] = [];
  let vacios = 0;
  let negativos = 0;
  let noNumericos = 0;
  const distintos = new Set<number>();

  for (const fila of l.dbf.filas) {
    const v = fila[columna];
    if (v === null || v === undefined) {
      vacios++;
      valores.push(null);
    } else if (typeof v === 'number') {
      if (v < 0) negativos++;
      distintos.add(v);
      valores.push(v);
    } else {
      noNumericos++;
      valores.push(null);
    }
  }

  const lista = [...distintos].sort((a, b) => a - b);
  return {
    columna,
    valores,
    distintos: lista,
    vacios,
    negativos,
    noNumericos,
    minimo: lista[0] ?? null,
    maximo: lista.at(-1) ?? null,
  };
}

/** Hectáreas por cada valor de dosis. Es la base del balance de producto (A01). */
export function hectareasPorDosis(l: Lectura, r: ResumenColumna): { dosis: number; hectareas: number }[] {
  const mapa = new Map<number, number>();
  for (let i = 0; i < r.valores.length; i++) {
    const v = r.valores[i];
    if (v === null || v === undefined) continue;
    mapa.set(v, (mapa.get(v) ?? 0) + (l.hectareasPorRegistro[i] ?? 0));
  }
  return [...mapa.entries()]
    .map(([dosis, hectareas]) => ({ dosis, hectareas }))
    .sort((a, b) => a.dosis - b.dosis);
}
