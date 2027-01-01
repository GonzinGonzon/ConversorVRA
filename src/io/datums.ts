/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Qué se sabe del datum que declara un `.prj`, y qué no (M9, bloque 1).

   El problema que resuelve está medido en `docs/adr/0003-datums-argentinos-y-proj4.md`:
   `proj4` hace el cambio de datum **solo si los parámetros están escritos en el
   WKT**. No tiene base de datos de EPSG. Si el `.prj` no trae `TOWGS84` —que es
   justo lo que escribe ArcGIS— `proj4` da por hecho que el datum ya es WGS84 y
   devuelve el punto donde estaba.

   Para Campo Inchauspe eso son unos 98 metros que no avisa nadie: la reparación
   corre, informa que reproyectó, y no movió nada.

   Pero no alcanza con mirar si falta `TOWGS84`: POSGAR está alineado y no lo
   necesita. Hace falta saber **de qué datum se trata**, y eso es una lista con
   fuente, no una deducción (regla 5: el sistema de coordenadas nunca se adivina).
   Un datum que no está en esta lista queda como desconocido, y la app lo dice en
   vez de suponer. */

import { ES_WGS84 } from './prj';

/** Un datum medido contra WGS84 en el ADR 0003. */
export type DatumMedido = {
  /** Cómo aparece en el WKT, normalizado. Alcanza con que esté contenido. */
  marca: string;
  nombre: string;
  /** Cuánto se corre un punto si se lo toma por WGS84, en metros. 0 = alineado. */
  metros: number;
};

/* Medidos el 01-12-2026 con proj4 2.23.0 sobre un punto de San Luis. Se vuelve a
   medir con `node scripts/medir-datums.mjs`, y `tests/datums.test.ts` avisa si una
   versión nueva de proj4 cambia el resultado. */
export const DATUMS_MEDIDOS: readonly DatumMedido[] = [
  { marca: 'campo_inchauspe', nombre: 'Campo Inchauspe', metros: 98 },
  { marca: 'posgar_1994', nombre: 'POSGAR 94', metros: 0 },
  { marca: 'posgar_94', nombre: 'POSGAR 94', metros: 0 },
  { marca: 'posgar_1998', nombre: 'POSGAR 98', metros: 0 },
  { marca: 'posgar_98', nombre: 'POSGAR 98', metros: 0 },
  { marca: 'posgar_2007', nombre: 'POSGAR 2007', metros: 0 },
  /* El de Brasil (P-85). El IBGE lo da por idéntico a WGS84 en la práctica desde 1994
     (R.PR 01/2015, 2.2), y EPSG 15894 pasa de uno a otro con 0, 0, 0. Va con las dos
     maneras de escribirlo, la de ArcGIS y la de OGC. «sirgas» a secas no: agarraría
     también a SIRGAS 1995. */
  { marca: 'sirgas_2000', nombre: 'SIRGAS 2000', metros: 0 },
  {
    marca: 'sistema_de_referencia_geocentrico_para_las_americas_2000',
    nombre: 'SIRGAS 2000',
    metros: 0,
  },
];

export type Clasificacion =
  /** El WKT trae los parámetros: `proj4` puede reproyectar de verdad. */
  | { clase: 'con-parametros' }
  /** Sin parámetros, pero el datum está medido y coincide con WGS84. */
  | { clase: 'alineado'; nombre: string }
  /** Sin parámetros y medido: tomarlo por WGS84 corre el punto. */
  | { clase: 'corrido'; nombre: string; metros: number }
  /** Sin parámetros y sin medir. No se deduce nada. */
  | { clase: 'desconocido' };

const datumDe = (wkt: string): string | null =>
  /DATUM\s*\[\s*"([^"]*)"/i.exec(wkt)?.[1] ?? null;

/** El nombre del nodo DATUM del WKT, en minúsculas y sin el prefijo de ESRI. */
function marcaDelDatum(wkt: string): string | null {
  const nombre = datumDe(wkt);
  if (!nombre) return null;
  return nombre
    .toLowerCase()
    .replace(/^d_/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

/** ¿El WKT trae los parámetros de transformación, y no son todos cero? */
export function traeParametros(wkt: string): boolean {
  const m = /TOWGS84\s*\[([^\]]*)\]/i.exec(wkt);
  if (!m?.[1]) return false;
  const nums = m[1].split(',').map((x) => Number(x.trim()));
  if (nums.some((n) => !Number.isFinite(n))) return false;
  /* `TOWGS84[0,0,0,0,0,0,0]` está escrito pero no mueve nada: para lo que decide
     esta regla es lo mismo que no estar. */
  return nums.some((n) => n !== 0);
}

export function clasificarDatum(wkt: string): Clasificacion {
  if (traeParametros(wkt)) return { clase: 'con-parametros' };
  /* WGS84 no está en la lista de medidos porque no hay nada que medir: es el datum
     de destino. Faltaba, y todo UTM de QGIS o ArcGIS se daba por desconocido (D-257). */
  if (ES_WGS84(datumDe(wkt) ?? '')) return { clase: 'alineado', nombre: 'WGS84' };
  const marca = marcaDelDatum(wkt);
  if (!marca) return { clase: 'desconocido' };
  const medido = DATUMS_MEDIDOS.find((d) => marca.includes(d.marca));
  if (!medido) return { clase: 'desconocido' };
  return medido.metros === 0
    ? { clase: 'alineado', nombre: medido.nombre }
    : { clase: 'corrido', nombre: medido.nombre, metros: medido.metros };
}
