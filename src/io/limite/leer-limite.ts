/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lee el límite del lote venga como venga.

   **El formato se detecta por contenido, no por la extensión** (docs/06 §5.6). Un
   `.json` que adentro es KML, o un `.kml` que es un zip, pasan igual: lo que manda
   es lo que dice el archivo. El formato detectado se informa.

   Nada de esto sale a la red. El `DOMParser` se recibe de afuera para que el motor
   no dependa del navegador y las pruebas puedan correr sin montar la app. */

import { huella } from '../huella';
import { leerPrj, type Crs } from '../prj';
import { leerDbf } from '../dbf';
import { armarTodos, abrirZip } from '../conjunto';
import { leerShp } from '../shp';
import { clasificarPorContencion } from './contencion';
import { kmlDesdeKmz, leerKml } from './kml';
import { leerGeoJson } from './geojson';
import {
  ErrorDeLimite,
  SIN_IGNORADOS,
  pareceGrados,
  type FormatoLimite,
  type LimiteLeido,
  type PoligonoLimite,
} from './modelo';
import type { Anillo } from '../shp';

export type CrearDocumento = (xml: string) => Document;

export type OpcionesLimite = {
  crearDocumento: CrearDocumento;
  /** CRS que declaró la persona cuando el archivo no lo trae. Nunca se deduce. */
  crsDeclarado?: Crs;
};

/** Qué es este archivo, mirándole los bytes. */
export function detectarFormato(nombre: string, datos: Uint8Array): FormatoLimite {
  // un zip empieza con PK
  if (datos[0] === 0x50 && datos[1] === 0x4b) {
    // puede ser un .kmz o un .zip con un shapefile: se decide por lo que trae
    try {
      const dentro = abrirZip(datos).map((x) => x.nombre.toLowerCase());
      if (dentro.some((x) => x.endsWith('.kml'))) return 'kmz';
      if (dentro.some((x) => x.endsWith('.shp'))) return 'shapefile';
    } catch {
      /* si no se puede abrir, más abajo da un error con texto claro */
    }
    return 'kmz';
  }
  // un .shp empieza con el código 9994 en big endian
  if (datos.length >= 4 && new DataView(datos.buffer, datos.byteOffset, 4).getInt32(0, false) === 9994) {
    return 'shapefile';
  }
  const cabeza = new TextDecoder('utf-8').decode(datos.subarray(0, 2048)).trimStart();
  if (cabeza.startsWith('<')) return 'kml';
  if (cabeza.startsWith('{') || cabeza.startsWith('[')) return 'geojson';

  const ext = nombre.toLowerCase().split('.').pop() ?? '';
  if (ext === 'kml') return 'kml';
  if (ext === 'kmz') return 'kmz';
  if (ext === 'geojson' || ext === 'json') return 'geojson';
  if (ext === 'shp' || ext === 'zip') return 'shapefile';

  throw new ErrorDeLimite(
    'No se reconoce el formato del archivo.',
    'El límite se puede cargar en shapefile, KML, KMZ o GeoJSON.',
  );
}

export type Entrada = { nombre: string; datos: Uint8Array };

export async function leerLimite(
  entradas: readonly Entrada[],
  op: OpcionesLimite,
): Promise<LimiteLeido> {
  if (entradas.length === 0) {
    throw new ErrorDeLimite('No se recibió ningún archivo.', '');
  }
  // el principal es el que define el formato; los demás lo acompañan (.prj, .dbf)
  const principal = elegirPrincipal(entradas);
  const formato = detectarFormato(principal.nombre, principal.datos);
  const h = await huella(principal.datos);
  /* El nombre del archivo, sin extensión: sirve para nombrar la salida cuando los
     polígonos no traen el nombre del lote adentro (D-163). */
  const nombre = principal.nombre.replace(/\.[^.]+$/, '');

  switch (formato) {
    case 'kml':
    case 'kmz': {
      const texto =
        formato === 'kmz'
          ? kmlDesdeKmz(principal.datos)
          : new TextDecoder('utf-8').decode(principal.datos);
      const k = leerKml(texto, op.crearDocumento);
      return terminar({
        nombre,
        formato,
        poligonos: k.poligonos,
        // KML es siempre WGS84 por especificación: no hay otro posible (D-57)
        crs: { clase: 'wgs84', nombre: 'WGS 84', wkt: '' },
        huella: h,
        ignorados: k.ignorados,
        avisos: k.avisos,
        lineasConvertibles: convertibles(k.lineasCerradas),
      });
    }

    case 'geojson': {
      const g = leerGeoJson(new TextDecoder('utf-8').decode(principal.datos));
      const crs: Crs = g.crsDeclarado
        ? { clase: 'no-reconocido', wkt: g.crsDeclarado }
        : { clase: 'wgs84', nombre: 'WGS 84 (RFC 7946)', wkt: '' };
      return terminar({
        nombre,
        formato,
        poligonos: g.poligonos,
        crs: op.crsDeclarado ?? crs,
        huella: h,
        ignorados: g.ignorados,
        avisos: g.avisos,
        lineasConvertibles: convertibles(g.lineasCerradas),
      });
    }

    case 'shapefile':
      return terminar(await leerLimiteShapefile(entradas, principal, h, nombre, op));
  }
}

/** El shapefile del límite no necesita .dbf ni .shx: solo se informa si faltan. */
async function leerLimiteShapefile(
  entradas: readonly Entrada[],
  principal: Entrada,
  h: string,
  nombre: string,
  op: OpcionesLimite,
): Promise<LimiteLeido> {
  const esZip = principal.datos[0] === 0x50 && principal.datos[1] === 0x4b;
  const partes = esZip ? abrirZip(principal.datos) : [...entradas];
  /* Todos los shapefiles que haya, no solo el más completo: un .zip de límites
     suele traer uno por lote —un archivo real traía cuatro— y leer uno dejaba los
     demás afuera sin avisar. */
  const conjuntos = armarTodos(partes).filter((c) => c.partes.shp);
  if (conjuntos.length === 0) {
    throw new ErrorDeLimite(
      'Falta el archivo .shp del límite.',
      'Es el único imprescindible: el .shx y el .dbf no hacen falta para un límite.',
    );
  }

  const avisos: string[] = [];
  if (conjuntos.length > 1) {
    avisos.push(`El archivo trae ${conjuntos.length} shapefiles. Se leyeron todos.`);
  }

  const ignorados = { ...SIN_IGNORADOS };
  const lineas: { nombre: string | null; anillo: Anillo; cerrado: boolean }[] = [];
  const poligonos: PoligonoLimite[] = [];
  let crs: Crs | null = null;

  for (const conjunto of conjuntos) {
    const shp = conjunto.partes.shp as Uint8Array;
    if (!conjunto.partes.shx) avisos.push('El límite no trae .shx. Se puede leer igual.');
    if (!conjunto.partes.dbf) avisos.push('El límite no trae .dbf, así que no hay nombres de lote.');

    const lectura = leerShp(
      bufferDe(shp),
      conjunto.partes.shx ? bufferDe(conjunto.partes.shx) : undefined,
    );
    avisos.push(...lectura.avisos);

    const propio: Crs | null = conjunto.partes.prj
      ? leerPrj(new TextDecoder('utf-8').decode(conjunto.partes.prj))
      : null;
    if (propio && !crs) crs = propio;

    /* Un nombre por registro, si el .dbf trae una columna de texto que sirva
       (docs/06 §5.6). Sin eso, L02 muestra «Polígono 1, 2, 3…» y nadie sabe cuál
       es cuál. */
    const nombres = conjunto.partes.dbf
      ? nombresDelDbf(conjunto.partes.dbf, conjunto.partes.cpg)
      : [];

    /* Los anillos se clasifican POR ARCHIVO. Mezclar los de cuatro shapefiles y
       clasificarlos juntos hacía que el contorno de un lote quedara tomado como
       hueco de otro, y el lote desaparecía. */
    const anillos: Anillo[] = [];
    const nombreDeAnillo: (string | null)[] = [];

    for (const r of lectura.registros) {
      if (r.tipo === 0) {
        ignorados.vacias++;
        continue;
      }
      if (r.tipo === 1 || r.tipo === 11 || r.tipo === 21 || r.tipo === 8) {
        ignorados.puntos++;
        continue;
      }
      if (r.tipo === 3 || r.tipo === 13 || r.tipo === 23) {
        ignorados.lineas++;
        for (const a of r.anillos) {
          if (a.length < 3) continue;
          const p = a[0] as readonly [number, number];
          const z = a[a.length - 1] as readonly [number, number];
          lineas.push({ nombre: null, anillo: a, cerrado: p[0] === z[0] && p[1] === z[1] });
        }
        continue;
      }
      if (r.tipo === 15 || r.tipo === 25) ignorados.conAltura++;
      const nombre = nombres[r.numero - 1] ?? null;
      for (const anillo of r.anillos) {
        anillos.push(anillo);
        nombreDeAnillo.push(nombre);
      }
    }

    // L01: exterior y huecos por contención, no por orientación
    const c = clasificarPorContencion(anillos);
    if (c.orientacionInvertida && !c.ambiguo) {
      avisos.push('Algún anillo tenía la orientación al revés. Se normalizó.');
    }
    if (c.ambiguo) {
      avisos.push(
        'Según cómo se lea la orientación, la superficie del límite cambia. Hay que resolverlo antes de usarlo.',
      );
    }
    for (const p of c.problemas) {
      avisos.push(
        p.problema === 'hueco-suelto'
          ? `El anillo ${p.anillo} queda fuera de todo exterior.`
          : `Los anillos del límite se cruzan (anillo ${p.anillo}).`,
      );
    }

    /* El nombre viaja con el anillo exterior: `clasificarPorContencion` devuelve
       los mismos anillos que recibió, así que se encuentran por identidad. */
    for (const p of c.poligonos) {
      poligonos.push({ ...p, nombre: nombreDeAnillo[anillos.indexOf(p.exterior)] ?? null });
    }
  }

  return {
    formato: 'shapefile',
    nombre,
    poligonos,
    crs: crs ?? op.crsDeclarado ?? { clase: 'sin-prj' },
    huella: h,
    ignorados,
    avisos: [...new Set(avisos)],
    lineasConvertibles: convertibles(lineas),
  };
}

/** Las líneas cerradas, o casi, se pueden convertir en polígono con confirmación. */
function convertibles(
  lineas: readonly { nombre: string | null; anillo: Anillo; cerrado: boolean }[],
): LimiteLeido['lineasConvertibles'] {
  const salida: LimiteLeido['lineasConvertibles'] = [];
  let n = 1;
  for (const l of lineas) {
    const a = l.anillo[0] as readonly [number, number];
    const z = l.anillo[l.anillo.length - 1] as readonly [number, number];
    // la brecha va en metros, que es lo que entiende quien la mira
    const brecha = l.cerrado
      ? 0
      : Math.hypot((z[0] - a[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (z[1] - a[1]) * 110540);
    salida.push({ n: n++, anillo: l.anillo, brechaMetros: brecha });
  }
  return salida;
}

/** Revisa lo que vale para todos los formatos y numera los polígonos. */
function terminar(l: LimiteLeido): LimiteLeido {
  const poligonos: PoligonoLimite[] = l.poligonos.map((p, i) => ({ ...p, n: i + 1 }));
  const avisos = [...l.avisos];

  if (poligonos.length === 0 && l.lineasConvertibles.length === 0) {
    throw new ErrorDeLimite(
      'El archivo no tiene polígonos.',
      'Un límite del lote necesita al menos uno.',
    );
  }
  if (l.ignorados.puntos > 0) avisos.push(`Se ignoraron ${l.ignorados.puntos} puntos.`);
  if (l.ignorados.lineas > 0) avisos.push(`Se ignoraron ${l.ignorados.lineas} líneas.`);
  if (l.ignorados.conAltura > 0) avisos.push('Se ignoró la altura de las coordenadas.');

  return { ...l, poligonos, avisos };
}

/** Columnas de texto que suelen traer el nombre del lote, en orden de preferencia.
    Lo que viene de un programa de agricultura (FIELD_NAME) antes que un nombre
    genérico, y el nombre del cliente nunca: la pregunta L02 rotula lotes. */
const COLUMNAS_DE_NOMBRE = [
  'field_name',
  'fieldname',
  'nombre',
  'name',
  'lote',
  'field',
  'sector',
  'poligono',
  'polygon',
];

/** Un nombre por registro del .dbf, o null donde no haya. */
function nombresDelDbf(dbf: Uint8Array, cpg: Uint8Array | undefined): (string | null)[] {
  let lectura;
  try {
    lectura = leerDbf(bufferDe(dbf), cpg);
  } catch {
    return []; // un .dbf ilegible no es motivo para rechazar el límite
  }
  const texto = lectura.campos.filter((c) => c.tipo === 'C');
  if (texto.length === 0) return [];
  const elegida =
    texto.find((c) => COLUMNAS_DE_NOMBRE.includes(c.nombre.toLowerCase())) ?? texto[0];
  if (!elegida) return [];
  return lectura.filas.map((fila) => {
    const v = fila[elegida.nombre];
    const s = typeof v === 'string' ? v.trim() : v === null || v === undefined ? '' : String(v);
    return s.length > 0 ? s : null;
  });
}

function elegirPrincipal(entradas: readonly Entrada[]): Entrada {
  const puntaje = (n: string): number => {
    const e = n.toLowerCase().split('.').pop() ?? '';
    if (e === 'kmz' || e === 'kml' || e === 'geojson') return 3;
    if (e === 'zip' || e === 'shp' || e === 'json') return 2;
    if (e === 'prj' || e === 'shx' || e === 'dbf' || e === 'cpg') return 0;
    return 1;
  };
  return [...entradas].sort((a, b) => puntaje(b.nombre) - puntaje(a.nombre))[0] as Entrada;
}

function bufferDe(u: Uint8Array): ArrayBuffer {
  if (u.byteOffset === 0 && u.byteLength === u.buffer.byteLength) return u.buffer as ArrayBuffer;
  return u.slice().buffer as ArrayBuffer;
}

/** Superficie total del límite en hectáreas: exteriores menos huecos. */
export { pareceGrados };
