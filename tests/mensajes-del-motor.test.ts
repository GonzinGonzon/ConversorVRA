/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */
/* Lo que dicen el lector y el que escribe la salida, en los tres idiomas (D-256).

   El motor armaba estas frases él mismo, en castellano, y la pantalla las mostraba
   como venían: con la app en inglés, un .shp cortado se explicaba en castellano.
   Ahora emite la clave y las cifras, y el texto lo pone quien dibuja (D-249).

   Cada caso se provoca de verdad —un archivo cortado, una tabla de menos, un
   límite sin .shp— y se mira la frase que sale. La columna en castellano es la que
   ya decía la app antes del cambio: si se mueve una coma, se nota acá. */

import { beforeAll, describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { abrirZip, armar } from '../src/io/conjunto';
import { leerDbf, type Campo } from '../src/io/dbf';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { exportar, type OpcionesExportar } from '../src/io/exportar';
import { revisarGeometria } from '../src/io/geometria';
import { leerEntradas } from '../src/io/leer';
import { leerLimite } from '../src/io/limite/leer-limite';
import { leerShp, type Anillo } from '../src/io/shp';
import { describir, leerPrj } from '../src/io/prj';
import { validarPerfil, type Perfil } from '../src/profiles/esquema';
import { perfilPorId } from '../src/profiles/cargar';
import { CONFIG } from '../src/config/app';
import { decir } from '../src/i18n/formato';
import { ErrorConMensaje } from '../src/i18n/error';
import { traductor, type Dicho, type Diccionario, type Idioma } from '../src/i18n/index';
import type { Mapa } from '../src/engine/mapa';
import {
  B0,
  KML_PIN,
  KML_REMOTOS,
  entrada,
  geoJsonPoligono,
  kmlPoligono,
  kmlRuta,
  limiteShapefile,
  rect,
  type Entrada,
} from './fixtures/limites';
import esAR from '../i18n/es-AR.json';
import en from '../i18n/en.json';
import ptBR from '../i18n/pt-BR.json';

const DIC: Record<Idioma, Diccionario> = {
  'es-AR': esAR as Diccionario,
  en: en as Diccionario,
  'pt-BR': ptBR as Diccionario,
};
const en_ = (d: Dicho, idioma: Idioma): string => decir(d, traductor(DIC[idioma]), idioma);

/* ==================== archivos rotos a propósito ==================== */

const CAMPOS: Campo[] = [
  { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
  { nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 },
];
const cuadrado = (x: number, y: number, l: number): Anillo => [
  [x, y], [x, y + l], [x + l, y + l], [x + l, y], [x, y],
];
const dos = () =>
  escribirShapefile(
    [0, 1].map((i) => ({ anillos: [cuadrado(-66, -33.5 + i / 10, 0.01)], atributos: { ID: i, dosis: 9 } })),
    CAMPOS,
    { prj: WKT_WGS84 },
  );
/** Copia los bytes, los toca y los devuelve. */
const tocar = (b: Uint8Array, f: (v: DataView, u: Uint8Array) => void, largo = b.length): ArrayBuffer => {
  const u = new Uint8Array(largo);
  u.set(b.subarray(0, Math.min(b.length, largo)));
  f(new DataView(u.buffer), u);
  return u.buffer;
};
const nada = () => undefined;
const partes = (cambio: Partial<Record<'shp' | 'shx' | 'dbf', ArrayBuffer>> = {}): Entrada[] => {
  const s = dos();
  return (['shp', 'shx', 'dbf'] as const).map((k) => ({
    nombre: `lote.${k}`,
    datos: cambio[k] ? new Uint8Array(cambio[k]) : s[k],
  }));
};
/** Un .shp con un solo registro del tipo que se pida, sin contenido útil. */
const deTipo = (tipo: number): ArrayBuffer => {
  const b = new DataView(new ArrayBuffer(100 + 8 + 20));
  b.setInt32(0, 9994, false);
  b.setInt32(24, 64, false);
  b.setInt32(32, tipo, true);
  b.setInt32(100, 1, false);
  b.setInt32(104, 10, false);
  b.setInt32(108, tipo, true);
  return b.buffer;
};
const areaDeTrabajo = { area: CONFIG.areaDeTrabajo };
const op = { crearDocumento: (x: string) => new DOMParser().parseFromString(x, 'application/xml') };

const falla = async (f: () => unknown): Promise<Dicho[]> => {
  try {
    await f();
  } catch (e) {
    if (!(e instanceof ErrorConMensaje)) throw e;
    return e.detalle ? [e.mensaje, e.detalle] : [e.mensaje];
  }
  throw new Error('tenía que fallar');
};

const mapa = (dosis: readonly (readonly number[])[]): Mapa => ({
  registros: dosis.map((_, i) => ({ numero: i + 1, tipo: 5, anillos: [cuadrado(-66 + i / 10, -33.5, 0.01)] })),
  dosis: dosis.map((d) => [...d]),
});
const PERFIL: Perfil = {
  ...(perfilPorId('case-ih-pro700') as Perfil),
  marca: 'Prueba',
  salida: { formatos: ['shapefile'], etiqueta: 'PRB', carpeta: 'Rx' },
  atributos: {},
};
const conSalida = (salida: Partial<Perfil['salida']>): Perfil => ({
  ...PERFIL,
  salida: { ...PERFIL.salida, ...salida },
});
const ajustes = async (extra: Partial<OpcionesExportar> = {}): Promise<Dicho[]> =>
  (
    await exportar({
      mapa: mapa([[6], [9]]),
      perfil: PERFIL,
      fecha: new Date('2026-12-25T12:00:00'),
      nombreOriginal: 'lote',
      columnas: ['dosis'],
      ...extra,
    })
  ).ajustes;
const ISO = conSalida({ formatos: ['shapefile', 'iso-xml'] });
const LIMITE = (nombre: string) => ({
  lotes: [{ n: 1, exterior: B0(), huecos: [], nombre }],
  exclusiones: [],
});
const avisosLimite = async (e: readonly Entrada[]) => (await leerLimite(e, op)).avisos;
const delRegistro = (anillos: Anillo[]) =>
  revisarGeometria([{ numero: 1, tipo: 5, anillos }]).map((p) => p.detalle);
const problemas = (parche: Partial<Perfil>) => validarPerfil({ ...PERFIL, ...parche }).map((p) => p.problema);

/* ==================== los casos ==================== */

type Caso = [
  que: string,
  provocar: () => Dicho[] | Promise<Dicho[]>,
  castellano: string,
  ingles: string,
];

const CASOS: Caso[] = [
  /* --- leer la prescripción --- */
  ['.shp demasiado chico', () => falla(() => leerShp(new ArrayBuffer(40))),
    'El archivo .shp es demasiado chico para ser un shapefile. Tiene 40 bytes y la cabecera sola ocupa 100.',
    'The .shp file is too small to be a shapefile. It has 40 bytes and the header alone takes 100.'],
  ['no es un .shp', () => falla(() => leerShp(new Uint8Array(200).fill(65).buffer)),
    'El archivo no es un .shp. La cabecera tendría que empezar con el código 9994 y empieza con 1094795585.',
    'The file is not a .shp. The header should start with code 9994 and it starts with 1094795585.'],
  ['.shp cortado', () => falla(() => leerShp(tocar(dos().shp, nada, dos().shp.length - 40))),
    'El archivo .shp está cortado. El registro 2 dice ocupar 128 bytes y el archivo termina antes. Se leyeron 1 registros completos. Pedí el archivo de nuevo: llegó incompleto.',
    'The .shp file is cut short. Record 2 claims to take 128 bytes and the file ends before that. Complete records read: 1. Ask for the file again: it arrived incomplete.'],
  ['largo de la cabecera', () => leerShp(tocar(dos().shp, (v) => v.setInt32(24, 50, false))).avisos,
    'La cabecera dice que el archivo mide 100 bytes y mide 372.',
    'The header says the file is 100 bytes long and it is 372.'],
  ['bytes sueltos', () => leerShp(tocar(dos().shp, (v) => v.setInt32(24, 188, false), 376)).avisos,
    'Quedaron 4 bytes sueltos al final del .shp.',
    'There are 4 loose bytes at the end of the .shp.'],
  ['el .shx no coincide', () => leerShp(tocar(dos().shp, nada), tocar(dos().shx, nada, 108)).avisos,
    'El índice .shx anuncia 1 registros y en el .shp hay 2.',
    'The .shx index lists 1 records and the .shp has 2.'],
  ['ningún shapefile', () => falla(() => armar([{ nombre: 'notas.txt', datos: new Uint8Array() }])),
    'No hay ningún shapefile entre los archivos. Se recibieron: notas.txt. Hace falta un .shp con sus .shx y .dbf.',
    'There is no shapefile among the files. Received: notas.txt. A .shp with its .shx and .dbf is needed.'],
  ['nada de nada', () => falla(() => armar([])),
    'No hay ningún shapefile entre los archivos. Hace falta un .shp con sus .shx y .dbf.',
    'There is no shapefile among the files. A .shp with its .shx and .dbf is needed.'],
  ['.zip roto', () => falla(() => abrirZip(new Uint8Array([1, 2, 3]))),
    'No se pudo abrir el .zip. invalid zip data. Probá descomprimirlo y cargar los archivos sueltos.',
    'The .zip could not be opened. invalid zip data. Try unzipping it and loading the files one by one.'],
  ['falta una parte', () => falla(() => leerEntradas(partes().filter((p) => !p.nombre.endsWith('dbf')), areaDeTrabajo)),
    'Falta .dbf de «lote». Pedile a quien armó el mapa los cuatro archivos juntos, o un .zip con todos.',
    'Missing .dbf for «lote». Ask whoever made the map for the four files together, or a .zip with all of them.'],
  ['.dbf demasiado chico', () => falla(() => leerDbf(new ArrayBuffer(10))),
    'El archivo .dbf es demasiado chico. Tiene 10 bytes y la cabecera mínima ocupa 33.',
    'The .dbf file is too small. It has 10 bytes and the smallest header takes 33.'],
  ['cabecera del .dbf', () => falla(() => leerDbf(tocar(dos().dbf, (v) => v.setUint16(8, 5, true)))),
    'La cabecera del .dbf está dañada. Dice que los datos empiezan en el byte 5 y el archivo tiene 134.',
    'The .dbf header is damaged. It says the data starts at byte 5 and the file has 134.'],
  ['.dbf sin columnas', () => falla(() => leerDbf(tocar(dos().dbf, (_v, u) => (u[32] = 0x0d)))),
    'El .dbf no declara ninguna columna.',
    'The .dbf declares no columns.'],
  ['.cpg que no se reconoce', () => leerDbf(tocar(dos().dbf, nada), new TextEncoder().encode('KOI8-R')).avisos,
    'El .cpg declara «KOI8-R», que no se reconoce. El texto se leyó mirando los bytes.',
    'The .cpg declares «KOI8-R», which is not recognised. The text was read by looking at the bytes.'],
  ['largo de la fila', () => leerDbf(tocar(dos().dbf, (v) => { v.setUint16(10, 20, true); v.setUint32(4, 0, true); })).avisos,
    'La cabecera del .dbf dice que cada fila mide 20 bytes y las columnas suman 18.',
    'The .dbf header says each row is 20 bytes long and the columns add up to 18.'],
  ['.dbf cortado', () => leerDbf(tocar(dos().dbf, (v) => v.setUint32(4, 9, true))).avisos,
    'El .dbf anuncia 9 filas y se cortó en la 2. Llegó incompleto.',
    'The .dbf lists 9 rows and stops at row 2. It arrived incomplete.'],
  ['mapa y tabla distintos', async () => (await leerEntradas(partes({ dbf: tocar(dos().dbf, (v) => v.setUint32(4, 1, true)) }), areaDeTrabajo)).avisos,
    'El mapa tiene 2 geometrías y la tabla 1 filas. Tendrían que ser iguales.',
    'The map has 2 geometries and the table has 1 rows. They should match.'],
  ['filas borradas', async () => (await leerEntradas(partes({ dbf: tocar(dos().dbf, (_v, u) => (u[97] = 0x2a)) }), areaDeTrabajo)).avisos,
    'La tabla tiene 1 filas marcadas como borradas.',
    'Rows marked as deleted in the table: 1.'],
  ['vino otro shapefile', async () => (await leerEntradas([...partes(), { nombre: 'otro.shp', datos: dos().shp }], areaDeTrabajo)).avisos,
    'Se cargó «lote». También vinieron: otro. Si querés otro, cargalo solo.',
    'Loaded «lote». Also received: otro. To use a different one, load it on its own.'],
  /* --- la geometría --- */
  ['tramos que se cruzan', () => delRegistro([[[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]]]),
    'los tramos 1 y 3 se cruzan',
    'segments 1 and 3 cross'],
  ['sin anillos', () => delRegistro([]), 'no tiene ningún anillo', 'has no rings'],
  ['coordenada rota', () => delRegistro([[[0, 0], [0, Number.NaN], [1, 1], [0, 0]]]),
    'tiene una coordenada que no es un número',
    'has a coordinate that is not a number'],
  ['anillo corto', () => delRegistro([[[0, 0], [0, 1], [0, 0]]]),
    'un anillo tiene 3 vértices y un polígono necesita 4 contando el cierre',
    'a ring has 3 vertices and a polygon needs 4, counting the closing one'],
  ['anillo abierto', () => delRegistro([[[0, 0], [0, 1], [1, 1], [1, 0]]]),
    'un anillo no cierra: el último vértice no coincide con el primero',
    'a ring does not close: the last vertex does not match the first'],
  ...([[1, 'punto', 'point'], [3, 'línea', 'line'], [8, 'multipunto', 'multipoint'], [11, 'punto Z', 'point Z'],
    [13, 'línea Z', 'line Z'], [21, 'punto M', 'point M'], [23, 'línea M', 'line M'], [31, 'multiparche', 'multipatch'],
    [99, 'tipo 99', 'type 99']] as const).map(([n, es, in_]): Caso => [
    `tipo ${n}`,
    async () => (await leerEntradas(partes({ shp: deTipo(n) }), areaDeTrabajo)).tiposNoPoligono.map((x) => x.nombre),
    es, in_,
  ]),
  /* --- cómo se nombra el sistema de coordenadas --- */
  ['WGS84', () => [describir(leerPrj(WKT_WGS84))], 'GCS_WGS_1984 (EPSG:4326)', 'GCS_WGS_1984 (EPSG:4326)'],
  ['geográfico', () => [describir(leerPrj('GEOGCS["Campo Inchauspe"]'))],
    'Campo Inchauspe — geográfico, no es WGS84', 'Campo Inchauspe — geographic, not WGS84'],
  ['proyectado', () => [describir(leerPrj('PROJCS["POSGAR 5"]'))], 'POSGAR 5 — proyectado', 'POSGAR 5 — projected'],
  ['proyectado con unidad', () => [describir(leerPrj('PROJCS["POSGAR 5",UNIT["Meter",1]]'))],
    'POSGAR 5 — proyectado, en metros', 'POSGAR 5 — projected, in metres'],
  ['proyectado sin nombre', () => [describir(leerPrj('PROJCS[]'))], 'sin nombre — proyectado', 'unnamed — projected'],
  ['no reconocido', () => [describir(leerPrj('cualquier cosa'))],
    'declarado en el .prj, sin reconocer', 'declared in the .prj, not recognised'],
  ['a mano', () => [describir({ clase: 'declarado', nombre: 'WGS 84', epsg: null })],
    'WGS 84 — declarado a mano', 'WGS 84 — declared by hand'],
  ['a mano con EPSG de cinco cifras', () => [describir({ clase: 'declarado', nombre: 'POSGAR', epsg: 22185 })],
    'POSGAR (EPSG:22185) — declarado a mano', 'POSGAR (EPSG:22185) — declared by hand'],
  ['sin .prj', () => [describir({ clase: 'sin-prj' })], 'sin declarar', 'not declared'],
  /* --- leer el límite --- */
  ['GeoJSON que no es JSON', async () => (await falla(() => leerLimite([entrada('b.geojson', '{ roto')], op))).slice(0, 1),
    'El archivo no es un JSON válido.', 'The file is not valid JSON.'],
  ['JSON que no es GeoJSON', () => falla(() => leerLimite([entrada('b.geojson', '[1]')], op)),
    'El archivo no es un GeoJSON. El contenido no es un objeto.',
    'The file is not a GeoJSON. Its content is not an object.'],
  ['GeoJSON sin geometría', () => falla(() => leerLimite([entrada('b.geojson', '{"hola":1}')], op)),
    'El archivo no trae ninguna geometría que se pueda usar. Un GeoJSON de límite necesita al menos un polígono.',
    'The file has no geometry that can be used. A boundary GeoJSON needs at least one polygon.'],
  ['GeoJSON con crs', () => avisosLimite([entrada('b.geojson', geoJsonPoligono([{ exterior: B0() }], { crs: 'EPSG::22175' }))]),
    'El archivo declara el sistema de coordenadas EPSG::22175.',
    'The file declares the coordinate system EPSG::22175.'],
  ['KML con entidades', () => falla(() => leerLimite([entrada('b.kml', '<!DOCTYPE kml [<!ENTITY x "y">]><kml/>')], op)),
    'El archivo declara entidades XML propias. No se interpretan: un documento así puede apuntar a archivos del sistema. Exportalo de nuevo desde el programa que lo generó.',
    'The file declares its own XML entities. They are not interpreted: a document like this can point to system files. Export it again from the program that made it.'],
  ['KML mal formado', async () => (await falla(() => leerLimite([entrada('b.kml', '<kml><Document><Polygon>')], op))).slice(0, 1),
    'El archivo KML está mal formado.', 'The KML file is malformed.'],
  ['XML que no es KML', () => falla(() => leerLimite([entrada('b.kml', '<gpx></gpx>')], op)),
    'El archivo no parece un KML. No tiene la etiqueta <kml>.',
    'The file does not look like a KML. It has no <kml> tag.'],
  ['KML con vínculos', () => avisosLimite([entrada('b.kml', kmlPoligono([{ exterior: B0() }], KML_REMOTOS))]),
    'Se ignoraron 4 elementos que apuntan a otros archivos.',
    'Items pointing to other files, ignored: 4.'],
  ['.kmz roto', async () => (await falla(() => leerLimite([{ nombre: 'b.kmz', datos: new Uint8Array([0x50, 0x4b, 1, 2]) }], op))).slice(0, 1),
    'No se pudo abrir el .kmz.', 'The .kmz could not be opened.'],
  ['.kmz sin .kml', () => falla(() => leerLimite([{ nombre: 'b.kmz', datos: zipSync({ 'a.txt': new Uint8Array([1]) }) }], op)),
    'El .kmz no trae ningún .kml adentro.', 'The .kmz has no .kml inside.'],
  ['formato desconocido', () => falla(() => leerLimite([entrada('b.txt', 'hola')], op)),
    'No se reconoce el formato del archivo. El límite se puede cargar en shapefile, KML, KMZ o GeoJSON.',
    'The file format is not recognised. The boundary can be loaded as shapefile, KML, KMZ or GeoJSON.'],
  ['sin archivos', () => falla(() => leerLimite([], op)), 'No se recibió ningún archivo.', 'No file was received.'],
  ['límite sin .shp', () => falla(() => leerLimite(limiteShapefile([{ anillos: [B0()] }]).filter((p) => p.nombre.endsWith('.shx')).map((p) => ({ nombre: 'limite.shx', datos: p.datos })), op)),
    'Falta el archivo .shp del límite. Es el único imprescindible: el .shx y el .dbf no hacen falta para un límite.',
    'The boundary .shp file is missing. It is the only one that is required: a boundary does not need the .shx or the .dbf.'],
  ['varios límites', () => avisosLimite([{ nombre: 'l.zip', datos: zipSync(Object.fromEntries(['a', 'b'].flatMap((base, i) =>
    limiteShapefile([{ anillos: [rect(i * 2000, 0, 1000, 1000)] }], { base }).map((e) => [e.nombre, e.datos])))) }]),
    'El archivo trae 2 shapefiles. Se leyeron todos.',
    'The file has 2 shapefiles. All of them were read.'],
  ['límite sin .shx ni .dbf', () => avisosLimite(limiteShapefile([{ anillos: [B0()] }], { sinShx: true, sinDbf: true })),
    'El límite no trae .shx. Se puede leer igual. El límite no trae .dbf, así que no hay nombres de lote.',
    'The boundary has no .shx. It can still be read. The boundary has no .dbf, so there are no field names.'],
  ['orientación al revés', () => avisosLimite(limiteShapefile([{ anillos: [[...B0()].reverse()] }])),
    'Algún anillo tenía la orientación al revés. Se normalizó.',
    'Some ring had the wrong orientation. It was normalised.'],
  ['orientación ambigua', () => avisosLimite(limiteShapefile([{ anillos: [B0(), rect(200, 200, 200, 200)] }])),
    'Según cómo se lea la orientación, la superficie del límite cambia. Hay que resolverlo antes de usarlo.',
    'The boundary area changes depending on how the ring orientation is read. This has to be settled before using it.'],
  ['límite sin polígonos', () => falla(() => leerLimite([entrada('b.kml', '<kml><Document/></kml>')], op)),
    'El archivo no tiene polígonos. Un límite del lote necesita al menos uno.',
    'The file has no polygons. A field boundary needs at least one.'],
  ['puntos ignorados', () => avisosLimite([entrada('b.kml', kmlPoligono([{ exterior: B0() }], KML_PIN))]),
    'Se ignoraron 1 puntos.', 'Points ignored: 1.'],
  ['líneas ignoradas', () => avisosLimite([entrada('b.kml', kmlRuta(B0(), true))]),
    'Se ignoraron 1 líneas.', 'Lines ignored: 1.'],
  ['altura ignorada', () => avisosLimite([entrada('b.geojson', JSON.stringify({ type: 'Polygon', coordinates: [B0().map(([x, y]) => [x, y, 120])] }))]),
    'Se ignoró la altura de las coordenadas.', 'The height in the coordinates was ignored.'],
  /* --- escribir la salida --- */
  ['nada para escribir', () => falla(() => escribirShapefile([], CAMPOS)),
    'No hay ningún polígono para escribir.', 'There are no polygons to write.'],
  ['columna que no entra', () => falla(() => escribirShapefile([{ anillos: [B0()], atributos: {} }], [{ nombre: 'dosis_aplicada', tipo: 'N', largo: 8, decimales: 2 }])),
    'El nombre de columna «dosis_aplicada» no entra en un .dbf. El formato admite hasta 10 caracteres.',
    'The column name «dosis_aplicada» does not fit in a .dbf. The format allows up to 10 characters.'],
  ['sin nada que ajustar', () => ajustes(), '', ''],
  ['sin etiqueta', () => ajustes({ perfil: { ...PERFIL, salida: { formatos: ['shapefile'], carpeta: 'Rx' } } }),
    'El perfil no declara etiqueta corta: en el nombre va «Prueba».',
    'The profile declares no short label: the name uses «Prueba».'],
  ['nombre acortado', () => ajustes({ perfil: conSalida({ largoNombre: 8 }) }),
    'El nombre se acortó de 10 a 8 caracteres.', 'The name was shortened from 10 to 8 characters.'],
  ['columna renombrada', () => ajustes({ perfil: { ...PERFIL, atributos: { columnaDosis: 'RATE' } } }),
    'La columna de dosis se renombró a «RATE», que es la que espera el equipo.',
    'The rate column was renamed to «RATE», which is the one the equipment expects.'],
  ['columna acortada', () => ajustes({ columnas: ['dosis_aplicada'] }),
    'La columna «dosis_aplicada» se acortó a «dosis_apli»: el .dbf admite 10 caracteres.',
    'The column «dosis_aplicada» was shortened to «dosis_apli»: the .dbf allows 10 characters.'],
  ['dos columnas', () => ajustes({ mapa: mapa([[6, 1], [9, 2]]), columnas: ['dosis', 'ferti'] }),
    'El archivo lleva 2 columnas de dosis: dosis, ferti.', 'The file has 2 rate columns: dosis, ferti.'],
  ['factor del equipo', () => ajustes({ perfil: { ...PERFIL, atributos: { factorEscala: 0.052 } } }),
    'Las dosis se multiplicaron por 0,052, como pide el equipo.',
    'The rates were multiplied by 0.052, as the equipment requires.'],
  ['sin carpeta', () => ajustes({ perfil: { ...PERFIL, salida: { formatos: ['shapefile'], etiqueta: 'PRB' } } }),
    'Este equipo no declara en qué carpeta va el archivo: queda en la raíz.',
    'This equipment does not declare which folder the file goes in: it stays at the root.'],
  ['límite en su carpeta', () => ajustes({ perfil: conSalida({ carpetaLimite: 'ShapeFile' }), limite: LIMITE('Norte') }),
    'El límite del lote va aparte, en ShapeFile: 1 lotes y 0 exclusiones. No va junto a la receta.',
    'The field boundary goes separately, in ShapeFile. Fields: 1. Exclusions: 0. It does not go with the prescription.'],
  ['límite en la raíz, en UTF-8', () => ajustes({ limite: LIMITE('Māori') }),
    'El límite del lote va aparte, en la raíz: 1 lotes y 0 exclusiones. Este equipo no declara en qué carpeta lo espera, así que no se lo mete junto a la receta. El texto del límite lleva caracteres que no entran en latin1, así que el .dbf salió en UTF-8 y el .cpg lo declara. Si el monitor no lee el .cpg, revisá cómo se ven los acentos.',
    'The field boundary goes separately, at the root. Fields: 1. Exclusions: 0. This equipment does not declare which folder it expects it in, so it is not placed with the prescription. The boundary text has characters that do not fit in latin1, so the .dbf was written in UTF-8 and the .cpg says so. If the monitor does not read the .cpg, check how the accents look.'],
  ['prescripción en UTF-8', () => ajustes({ columnas: ['dōsis'] }),
    'El texto de la prescripción lleva caracteres que no entran en latin1, así que el .dbf salió en UTF-8 y el .cpg lo declara. Si el monitor no lee el .cpg, revisá cómo se ven los acentos.',
    'The prescription text has characters that do not fit in latin1, so the .dbf was written in UTF-8 and the .cpg says so. If the monitor does not read the .cpg, check how the accents look.'],
  ['ISO-XML sin unidad', () => ajustes({ perfil: ISO }),
    'No se escribió el ISO-XML: falta saber en qué unidad está la dosis.',
    'The ISO-XML was not written: the unit of the rate is not known.'],
  ['ISO-XML con dos productos', () => ajustes({ perfil: ISO, unidad: 'kg/ha', mapa: mapa([[6, 1]]), columnas: ['a', 'b'] }).then((x) => x.slice(1)),
    'No se escribió el ISO-XML: el archivo lleva dos productos y por ahora ese formato sale con uno solo. El shapefile lleva los dos.',
    'The ISO-XML was not written: the file has two products and for now that format is written with only one. The shapefile has both.'],
  ['ISO-XML con zonas de más', () => ajustes({ perfil: ISO, unidad: 'kg/ha', mapa: mapa(Array.from({ length: 300 }, () => [6])) }),
    'No se escribió el ISO-XML: ese formato admite hasta 254 zonas y la prescripción tiene 300 polígonos. Las reparaciones que juntan o agrandan zonas lo bajan. El shapefile sale igual.',
    'The ISO-XML was not written: that format allows up to 254 zones and the prescription has 300 polygons. The repairs that merge or enlarge zones bring that down. The shapefile is written anyway.'],
  ['ISO-XML con otra unidad', () => ajustes({ perfil: ISO, unidad: 'sem/m' }),
    'No se escribió el ISO-XML: la dosis está en sem/m y ese formato no tiene cómo expresarla sin cambiar lo que significa. El shapefile sale igual.',
    'The ISO-XML was not written: the rate is in sem/m and that format cannot express it without changing what it means. The shapefile is written anyway.'],
  ['ISO-XML sin zonas', () => ajustes({ perfil: ISO, unidad: 'kg/ha', mapa: { ...mapa([[6]]), dosis: [[null]] } as unknown as Mapa }),
    'No se escribió el ISO-XML: no quedó ninguna zona con dosis.',
    'The ISO-XML was not written: no zone with a rate was left.'],
  ['ISO-XML, dosis fuera de rango', () => ajustes({ perfil: ISO, unidad: 'kg/ha', mapa: mapa([[6], [99_999_999]]) }),
    'No se escribió el ISO-XML: la dosis 99.999.999 kg/ha no entra en el rango de ese formato. El shapefile sale igual.',
    'The ISO-XML was not written: the rate 99,999,999 kg/ha does not fit in the range of that format. The shapefile is written anyway.'],
  /* Con dos decimales esta dosis se leería «0 kg/ha», que es mentira. */
  ['ISO-XML, dosis que queda en cero', () => ajustes({ perfil: ISO, unidad: 'kg/ha', mapa: mapa([[6], [0.00123]]) }),
    'No se escribió el ISO-XML: la dosis 0,00123 kg/ha es tan chica que en las unidades de ese formato queda en cero, y el equipo no aplicaría nada en esa zona. El shapefile sale igual.',
    'The ISO-XML was not written: the rate 0.00123 kg/ha is so small that in the units of that format it becomes zero, and the equipment would apply nothing in that zone. The shapefile is written anyway.'],
  /* --- el perfil que carga la persona --- */
  ['perfil sin nada', () => problemas({ id: 'Mal Id', version: '1', marca: '', modelos: [], fuentes: [] }),
    'el id va en minúsculas, números y guiones la versión va como 0.0.1 falta la marca falta al menos un modelo un perfil sin fuente no se publica',
    'the id uses lowercase letters, numbers and hyphens the version is written like 0.0.1 the brand is missing at least one model is missing a profile without a source is not published'],
  ['perfil verificado sin pruebas', () => problemas({ verificacion: { estado: 'verificado' } }),
    '«verificado» necesita evidencia, fecha y versión probada «verificado» necesita decir cuáles de las cinco pruebas se hicieron',
    '«verificado» needs evidence, a date and the version tested «verificado» needs to say which of the five tests were done'],
  ['perfil discrepante', () => problemas({ verificacion: { estado: 'discrepante' } }),
    'falta decir en qué se contradicen las fuentes', 'it has to say where the sources contradict each other'],
  ['perfil con números que no cierran', () => problemas({
    geometria: { limite: { valor: 0, unidad: 'poligonos' } } as unknown as Perfil['geometria'],
    atributos: { columnaDosis: 'dosis_aplicada', minimo: 9, maximo: 1 } }),
    'un límite de cero o menos no tiene sentido el formato .dbf admite hasta 10 caracteres el mínimo supera al máximo',
    'a limit of zero or less makes no sense the .dbf format allows up to 10 characters the minimum is above the maximum'],
];

/** Lo único que en portugués se lee igual que en otro: un nombre propio y su código,
    «tipo 99» y «multipatch», que en portugués se usa en inglés. */
const IGUALES = ['WGS84', 'sin nada que ajustar', 'tipo 99', 'tipo 31'];

describe.each(CASOS)('%s', (que, provocar, castellano, ingles) => {
  let dicho: Dicho[] = [];
  beforeAll(async () => {
    dicho = await provocar();
  });
  const leer = (idioma: Idioma) => dicho.map((d) => en_(d, idioma)).join(' ');

  it('en castellano dice lo mismo que decía', () => expect(leer('es-AR')).toBe(castellano));
  it('en inglés', () => expect(leer('en')).toBe(ingles));
  it('en portugués no queda en otro idioma ni con un marcador sin llenar', () => {
    const pt = leer('pt-BR');
    expect(pt).not.toMatch(/\{\w+\}/);
    if (!IGUALES.includes(que)) expect([castellano, ingles]).not.toContain(pt);
  });
});
