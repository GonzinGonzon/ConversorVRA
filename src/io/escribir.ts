/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Escritura de shapefile: .shp, .shx, .dbf y .prj.

   Acá se usa para dos cosas de M2: el lote de ejemplo (se arma en el dispositivo y
   se lee con el MISMO camino que un archivo de la persona, así que lo que se ve es
   el lector de verdad trabajando) y los archivos de prueba.

   M5 lo va a extender para exportar: ahí entran las carpetas y las reglas de nombre
   de cada perfil, que acá todavía no existen. */

import { ErrorDeFormato, TIPO, type Anillo } from './shp';
import type { Campo } from './dbf';

const CODIGO_ESRI = 9994;
const VERSION = 1000;

export type PoligonoParaEscribir = {
  /** Uno o más anillos. El exterior en sentido horario; las islas al revés. */
  anillos: Anillo[];
  atributos: Record<string, number | string>;
};

export type Escritura = {
  shp: Uint8Array;
  shx: Uint8Array;
  dbf: Uint8Array;
  prj?: Uint8Array;
  /** Declara en qué codificación está el texto del .dbf. Ver CPG_LATIN1. */
  cpg: Uint8Array;
  /** Con cuál se escribió, para que el informe lo pueda decir (D-190). */
  codificacion: Codificacion;
};

/** Cómo se escribe el texto del .dbf. Lo elige el contenido, no una preferencia. */
export type Codificacion = 'latin1' | 'utf8';

/* **Por qué se escribe un .cpg.** El .dbf no lleva su codificación adentro, así
   que sin este archivo quien lee el que exportamos tiene que adivinar —que es
   exactamente el problema que se arregló del lado de la lectura—. Un archivo de
   nueve bytes evita que un nombre de lote con acento se vea mal en el monitor, o
   en el QGIS de quien lo revise después.

   Dice ISO-8859-1 cuando el texto entra en latin1, que es el caso normal. Es la
   etiqueta de la familia, no una preferencia: dice lo que el archivo tiene
   adentro, y cambiarla sin cambiar los bytes sería mentir sobre el contenido. */
export const CPG_LATIN1 = 'ISO-8859-1';

/** La otra etiqueta, para cuando algo no entra en latin1. Ver `codificacionDe`. */
export const CPG_UTF8 = 'UTF-8';

/** WKT de WGS84, el que escriben las herramientas del rubro. */
export const WKT_WGS84 =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],' +
  'PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433],AUTHORITY["EPSG","4326"]]';

function cajaDeAnillos(anillos: readonly Anillo[]) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const a of anillos)
    for (const [x, y] of a) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  return { minX, minY, maxX, maxY };
}

export function escribirShapefile(
  poligonos: readonly PoligonoParaEscribir[],
  campos: readonly Campo[],
  opciones: { prj?: string | null } = {},
): Escritura {
  if (poligonos.length === 0) {
    throw new ErrorDeFormato({ clave: 'lee.sinPoligonos' });
  }

  /* Qué codificación necesita este archivo. Se mira TODO lo que va a entrar al
     .dbf —los nombres de columna y cada valor ya formateado— y no una muestra:
     un solo carácter raro en la última fila cambia el archivo entero, porque el
     .cpg vale para todo el .dbf y no por fila. */
  const codificacion = codificacionDe([
    ...campos.map((c) => c.nombre),
    ...poligonos.flatMap((p) => campos.map((c) => formatear(p.atributos[c.nombre], c))),
  ]);

  // --- contenido de cada registro del .shp ---
  const contenidos = poligonos.map((p) => {
    const nPuntos = p.anillos.reduce((a, r) => a + r.length, 0);
    const largo = 4 + 32 + 4 + 4 + p.anillos.length * 4 + nPuntos * 16;
    const buf = new ArrayBuffer(largo);
    const v = new DataView(buf);
    const c = cajaDeAnillos(p.anillos);

    v.setInt32(0, TIPO.poligono, true);
    v.setFloat64(4, c.minX, true);
    v.setFloat64(12, c.minY, true);
    v.setFloat64(20, c.maxX, true);
    v.setFloat64(28, c.maxY, true);
    v.setInt32(36, p.anillos.length, true);
    v.setInt32(40, nPuntos, true);

    let desde = 0;
    for (let i = 0; i < p.anillos.length; i++) {
      v.setInt32(44 + i * 4, desde, true);
      desde += (p.anillos[i] as Anillo).length;
    }

    let q = 44 + p.anillos.length * 4;
    for (const anillo of p.anillos)
      for (const [x, y] of anillo) {
        v.setFloat64(q, x, true);
        v.setFloat64(q + 8, y, true);
        q += 16;
      }
    return new Uint8Array(buf);
  });

  const total = cajaDeAnillos(poligonos.flatMap((p) => p.anillos));

  // --- .shp ---
  const largoShp = 100 + contenidos.reduce((a, c) => a + 8 + c.byteLength, 0);
  const shp = new Uint8Array(largoShp);
  const vShp = new DataView(shp.buffer);
  cabecera(vShp, largoShp, total);

  // --- .shx ---
  const largoShx = 100 + contenidos.length * 8;
  const shx = new Uint8Array(largoShx);
  const vShx = new DataView(shx.buffer);
  cabecera(vShx, largoShx, total);

  let pos = 100;
  for (let i = 0; i < contenidos.length; i++) {
    const c = contenidos[i] as Uint8Array;
    vShp.setInt32(pos, i + 1, false); // número de registro, base 1
    vShp.setInt32(pos + 4, c.byteLength / 2, false); // largo en palabras de 16 bits
    shp.set(c, pos + 8);

    vShx.setInt32(100 + i * 8, pos / 2, false);
    vShx.setInt32(100 + i * 8 + 4, c.byteLength / 2, false);
    pos += 8 + c.byteLength;
  }

  return {
    shp,
    shx,
    dbf: escribirDbf(poligonos, campos, codificacion),
    /* La etiqueta sale de lo que se escribió, no al revés. */
    cpg: textoABytes(codificacion === 'utf8' ? CPG_UTF8 : CPG_LATIN1),
    codificacion,
    ...(opciones.prj === null ? {} : { prj: textoABytes(opciones.prj ?? WKT_WGS84) }),
  };
}

function cabecera(v: DataView, largoBytes: number, c: ReturnType<typeof cajaDeAnillos>) {
  v.setInt32(0, CODIGO_ESRI, false);
  v.setInt32(24, largoBytes / 2, false);
  v.setInt32(28, VERSION, true);
  v.setInt32(32, TIPO.poligono, true);
  v.setFloat64(36, c.minX, true);
  v.setFloat64(44, c.minY, true);
  v.setFloat64(52, c.maxX, true);
  v.setFloat64(60, c.maxY, true);
  // los rangos Z y M quedan en cero: no se escriben polígonos Z ni M
}

function escribirDbf(
  poligonos: readonly PoligonoParaEscribir[],
  campos: readonly Campo[],
  cod: Codificacion,
): Uint8Array {
  for (const c of campos) {
    if (c.nombre.length > 10) {
      // el límite de 10 caracteres es del formato, no una preferencia (regla P03)
      throw new ErrorDeFormato(
        { clave: 'lee.columnaLarga', vars: { c: c.nombre } },
        { clave: 'lee.columnaLargaD' },
      );
    }
  }

  const largoFila = campos.reduce((a, c) => a + c.largo, 0) + 1;
  const inicioDatos = 32 + campos.length * 32 + 1;
  const total = inicioDatos + poligonos.length * largoFila + 1;

  const b = new Uint8Array(total);
  const v = new DataView(b.buffer);
  const hoy = new Date();

  b[0] = 0x03; // dBase III sin memo
  b[1] = hoy.getFullYear() - 1900;
  b[2] = hoy.getMonth() + 1;
  b[3] = hoy.getDate();
  v.setUint32(4, poligonos.length, true);
  v.setUint16(8, inicioDatos, true);
  v.setUint16(10, largoFila, true);

  campos.forEach((c, i) => {
    const p = 32 + i * 32;
    /* El nombre se rellena con NUL y no con espacios, que son de los valores: con
       espacios, GDAL y QGIS leen «Ferti     » y no «Ferti». */
    b.set(campoABytes(c.nombre, 10, false, cod, 0x00), p);
    b[p + 11] = c.tipo.charCodeAt(0);
    b[p + 16] = c.largo;
    b[p + 17] = c.decimales;
  });
  b[32 + campos.length * 32] = 0x0d; // fin de los descriptores

  let p = inicioDatos;
  for (const poli of poligonos) {
    b[p] = 0x20; // espacio = fila viva
    let q = p + 1;
    for (const c of campos) {
      const bruto = poli.atributos[c.nombre];
      const texto = formatear(bruto, c);
      // los numéricos van alineados a la derecha; el texto, a la izquierda
      const aLaDerecha = c.tipo === 'N' || c.tipo === 'F';
      b.set(campoABytes(texto, c.largo, aLaDerecha, cod), q);
      q += c.largo;
    }
    p += largoFila;
  }
  b[total - 1] = 0x1a; // fin de archivo

  return b;
}

function formatear(valor: number | string | undefined, c: Campo): string {
  if (valor === undefined || valor === null) return '';
  if (typeof valor === 'number') return c.decimales > 0 ? valor.toFixed(c.decimales) : String(Math.round(valor));
  return valor;
}

/** Texto ASCII a bytes. Para el .prj y el .cpg, que no llevan acentos. */
function textoABytes(texto: string): Uint8Array {
  const b = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i++) b[i] = texto.charCodeAt(i) & 0xff;
  return b;
}

/** ¿Todo el texto entra en un byte por carácter? */
function entraEnLatin1(texto: string): boolean {
  for (let i = 0; i < texto.length; i++) {
    if (texto.charCodeAt(i) > 0xff) return false;
  }
  return true;
}

/** Con qué escribir el .dbf de esta exportación (P-71, D-190).

    **latin1 mientras se pueda, UTF-8 solo si hace falta.** No es timidez: el .dbf
    no lleva su codificación adentro y los monitores viejos no leen el .cpg,
    así que suponen latin1. Pasar todo a UTF-8 haría que la «ñ» —un byte hoy, dos
    en UTF-8— se viera «Ã±» en esos equipos: rompería los nombres con acento, que
    son casi todos, en los equipos para los que existe esta app.

    Y no hace falta: todo el español y todo el portugués entran en latin1. Lo que
    no entra es «ā», «€», el cirílico. Antes esos salían como un byte cualquiera
    —`charCodeAt(i) & 0xff` mandaba U+0101 al byte 0x01, un carácter de control— y
    nadie se enteraba. Ahora ese archivo sale en UTF-8 entero, con su .cpg
    diciéndolo, y el informe lo declara. */
export function codificacionDe(textos: readonly string[]): Codificacion {
  return textos.every(entraEnLatin1) ? 'latin1' : 'utf8';
}

const UTF8 = new TextEncoder();

const aBytes = (texto: string, cod: Codificacion): Uint8Array =>
  cod === 'utf8' ? UTF8.encode(texto) : textoABytes(texto);

/** Un campo del .dbf: ancho fijo **en bytes**, rellenado con espacios salvo que se
    pida otro byte (los nombres de columna van con NUL).

    El ancho en bytes es lo que obliga a hacer esto acá y no con `padEnd` y
    `slice`, que cuentan caracteres. En latin1 da igual, pero en UTF-8 un nombre de
    seis caracteres puede ocupar ocho bytes: cortarlo por caracteres se pasaría del
    campo y pisaría el siguiente, y cortarlo por bytes a lo bruto puede partir un
    carácter al medio y dejar basura. Si el corte cae adentro de un carácter, se
    retrocede hasta donde empieza y ese carácter no entra. */
function campoABytes(
  texto: string,
  anchoBytes: number,
  aLaDerecha: boolean,
  cod: Codificacion,
  relleno = 0x20,
): Uint8Array {
  let bytes = aBytes(texto, cod);
  if (bytes.length > anchoBytes) {
    let n = anchoBytes;
    /* 0b10xxxxxx es un byte de continuación: si el primero que se descarta lo es,
       el corte cayó adentro de un carácter. */
    while (n > 0 && ((bytes[n] as number) & 0xc0) === 0x80) n--;
    bytes = bytes.subarray(0, n);
  }
  const salida = new Uint8Array(anchoBytes).fill(relleno);
  salida.set(bytes, aLaDerecha ? anchoBytes - bytes.length : 0);
  return salida;
}
