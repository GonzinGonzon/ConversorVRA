/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lectura del .prj.

   Regla G02 y regla 5 del proyecto: **la app nunca adivina el sistema de
   coordenadas**. Acá solo se reconoce lo que el archivo dice de sí mismo. Si el
   .prj no está, el resultado es `sin-prj` y lo declara la persona, y eso queda
   registrado en el informe. Si el .prj está pero no se reconoce, se muestra el
   texto tal cual: no se infiere nada a partir de los números del .shp. */

export type Crs =
  | { clase: 'wgs84'; nombre: string; wkt: string }
  | { clase: 'geografico'; nombre: string; wkt: string }
  | { clase: 'proyectado'; nombre: string; unidad: string | null; wkt: string }
  | { clase: 'no-reconocido'; wkt: string }
  | { clase: 'sin-prj' }
  /** Lo declaró la persona porque faltaba el .prj. Queda marcado como tal. */
  | { clase: 'declarado'; nombre: string; epsg: number | null };

/** Nombre del primer nodo que coincide: GEOGCS["<nombre>", ... */
function nombreDe(wkt: string, nodo: string): string | null {
  const re = new RegExp(`${nodo}\\s*\\[\\s*"([^"]*)"`, 'i');
  return re.exec(wkt)?.[1] ?? null;
}

/** El último AUTHORITY del WKT es el del sistema entero. */
function autoridadFinal(wkt: string): { nombre: string; codigo: string } | null {
  const todas = [...wkt.matchAll(/AUTHORITY\s*\[\s*"([^"]*)"\s*,\s*"?([^"\]]*)"?\s*\]/gi)];
  const u = todas.at(-1);
  return u ? { nombre: u[1] as string, codigo: (u[2] as string).trim() } : null;
}

const ES_WGS84 = (nombre: string): boolean =>
  /^(GCS_WGS_1984|WGS[ _]?84|WGS[ _]?1984|World Geodetic System 1984)$/i.test(nombre.trim());

export function leerPrj(texto: string): Crs {
  const wkt = texto.trim();
  if (!wkt) return { clase: 'sin-prj' };

  // Un sistema proyectado mide en metros: las coordenadas no son grados.
  if (/^\s*PROJCS/i.test(wkt)) {
    const nombre = nombreDe(wkt, 'PROJCS') ?? 'sin nombre';
    const unidad = nombreDe(wkt, 'UNIT');
    return { clase: 'proyectado', nombre, unidad, wkt };
  }

  if (/^\s*GEOGCS/i.test(wkt)) {
    const nombre = nombreDe(wkt, 'GEOGCS') ?? 'sin nombre';
    const aut = autoridadFinal(wkt);
    const esEpsg4326 = aut?.nombre.toUpperCase() === 'EPSG' && aut.codigo === '4326';
    if (esEpsg4326 || ES_WGS84(nombre)) return { clase: 'wgs84', nombre, wkt };
    return { clase: 'geografico', nombre, wkt };
  }

  return { clase: 'no-reconocido', wkt };
}

/** El código EPSG que declara el archivo, o `null` si no lo declara.

    Nunca se deduce de los números del .shp (regla 5): un archivo en metros puede
    estar en cualquiera de las fajas de Gauss-Krüger, y elegir una sería adivinar.
    WGS84 es el único que sale sin AUTHORITY, porque `leerPrj` ya lo reconoció por
    nombre o por el código. */
export function epsgDe(crs: Crs): number | null {
  if (crs.clase === 'wgs84') return 4326;
  if (crs.clase === 'declarado') return crs.epsg;
  if (crs.clase === 'geografico' || crs.clase === 'proyectado' || crs.clase === 'no-reconocido') {
    const aut = autoridadFinal(crs.wkt);
    if (!aut || aut.nombre.toUpperCase() !== 'EPSG') return null;
    const n = Number(aut.codigo);
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  return null;
}

/** Texto corto para la interfaz y el informe. Nunca inventa un código EPSG. */
export function describir(crs: Crs): string {
  switch (crs.clase) {
    case 'wgs84':
      return `${crs.nombre} (EPSG:4326)`;
    case 'geografico':
      return `${crs.nombre} — geográfico, no es WGS84`;
    case 'proyectado':
      return `${crs.nombre} — proyectado${crs.unidad ? `, en ${crs.unidad}` : ''}`;
    case 'no-reconocido':
      return 'declarado en el .prj, sin reconocer';
    case 'declarado':
      return `${crs.nombre}${crs.epsg ? ` (EPSG:${crs.epsg})` : ''} — declarado a mano`;
    case 'sin-prj':
      return 'sin declarar';
  }
}

/** Solo WGS84 pasa la regla G02 sin intervención. */
export const esWgs84 = (crs: Crs): boolean =>
  crs.clase === 'wgs84' || (crs.clase === 'declarado' && crs.epsg === 4326);

/** En qué unidad están las coordenadas: grados o metros. `null` cuando no se sabe
    y no se adivina (regla: nunca suponer el CRS). */
export function unidadDe(crs: Crs): 'grados' | 'metros' | null {
  if (crs.clase === 'wgs84' || crs.clase === 'geografico') return 'grados';
  if (crs.clase === 'proyectado') return 'metros';
  if (crs.clase === 'declarado') return crs.epsg === 4326 ? 'grados' : null;
  return null;
}

/** Cómo se llevan dos sistemas entre sí. Separado de la regla para poder probarlo
    sin montar un contexto entero. */
export type Compatibilidad = 'iguales' | 'distintos' | 'no-se-sabe';

/** ¿La prescripción y el límite están en el mismo espacio de coordenadas?

    Lo decisivo es la unidad: grados contra metros es el caso que rompe todo en
    silencio, porque los metros se leen como grados y el lote se va a otro
    hemisferio. Con la misma unidad y EPSG conocidos, se comparan los códigos. */
export function compatibles(a: Crs, b: Crs): Compatibilidad {
  const ua = unidadDe(a);
  const ub = unidadDe(b);
  if (ua && ub && ua !== ub) return 'distintos';
  const ea = epsgDe(a);
  const eb = epsgDe(b);
  if (ea !== null && eb !== null) return ea === eb ? 'iguales' : 'distintos';
  if (ua === 'grados' && ub === 'grados') return 'iguales';
  /* Muchos .prj de Esri no traen AUTHORITY, así que no hay EPSG con qué comparar.
     El mismo WKT es el mismo sistema: compararlo normalizado es exacto, no una
     aproximación. Dos WKT distintos sin EPSG no se declaran distintos, porque
     escribir el mismo sistema de dos maneras es común. */
  const aw = 'wkt' in a ? a.wkt : '';
  const bw = 'wkt' in b ? b.wkt : '';
  if (aw && bw && aw.replace(/\s+/g, '') === bw.replace(/\s+/g, '')) return 'iguales';
  return 'no-se-sabe';
}
