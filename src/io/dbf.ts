/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lector de .dbf (dBase III / IV, que es lo que usa el shapefile).

   Se conservan los nombres y tipos CRUDOS de cada campo, no una versión limpia:
   la regla P03 verifica que ningún nombre pase de 10 caracteres y que exista la
   columna que espera el perfil, y la regla G05 que la columna de dosis sea
   numérica y no tenga vacíos ni negativos. Para eso hace falta el campo tal cual
   está escrito en el archivo. */

import { ErrorDeFormato } from './shp';

export type TipoCampo = 'N' | 'F' | 'C' | 'D' | 'L' | 'M' | string;

export type Campo = {
  /** Nombre tal como está en el archivo, sin recortar ni renombrar. */
  nombre: string;
  tipo: TipoCampo;
  largo: number;
  decimales: number;
};

export type Valor = number | string | boolean | null;

/** Con qué codificación se leyó el texto, y de dónde salió esa decisión. */
export type Codificacion = {
  nombre: 'utf-8' | 'latin1';
  /** `cpg`: lo declara el archivo .cpg. `contenido`: lo dicen los bytes.
      `solo-ascii`: no hay un solo byte alto, así que las dos codificaciones dan
      el mismo resultado y no hay nada que decidir. */
  segun: 'cpg' | 'contenido' | 'solo-ascii';
  /** Lo que decía el .cpg, tal cual, o null si no vino .cpg. */
  declarada: string | null;
};

export type LecturaDbf = {
  campos: Campo[];
  filas: Record<string, Valor>[];
  /** Cuántas filas están marcadas como borradas. Se leen igual y se informan. */
  borradas: number;
  avisos: string[];
  codificacion: Codificacion;
};

/** Los campos numéricos del DBF son texto con espacios: 'N' y 'F'. */
export const ES_NUMERICO = (t: TipoCampo): boolean => t === 'N' || t === 'F';

/* **La codificación del texto del .dbf.** El formato no la lleva adentro: la
   declara un archivo hermano, el .cpg. QGIS exporta en UTF-8 y escribe el .cpg;
   ArcGIS suele escribir en la página de códigos de Windows y muchas veces sin
   .cpg. Las dos cosas entran acá, así que la codificación se decide, no se fija.

   `latin1` en la plataforma web es windows-1252 (la norma de codificación lo
   dice: «latin1», «iso-8859-1» y «cp1252» son etiquetas del mismo decodificador),
   que es un superconjunto de ISO-8859-1. Por eso un solo decodificador cubre
   todas las etiquetas de esa familia. Nunca falla: cualquier byte tiene un
   carácter. Es la red de contención. */
const LATIN1 = new TextDecoder('latin1');
const UTF8 = new TextDecoder('utf-8');

/** Qué dice el .cpg, cuando dice algo que se reconoce.

    Solo se reconocen las etiquetas de las dos familias que llegan de verdad. Una
    etiqueta que no está acá no se interpreta ni se aproxima: se avisa y se miran
    los bytes. Decir «1250 se parece a 1252» sería inventar. */
function loQueDeclaraElCpg(etiqueta: string): 'utf-8' | 'latin1' | null {
  const e = etiqueta.trim().toUpperCase().replace(/[\s_-]/g, '');
  if (e === 'UTF8' || e === '65001' || e === 'CP65001' || e === 'IBM65001') return 'utf-8';
  if (e === 'ISO88591' || e === '88591' || e === 'LATIN1' || e === 'L1') return 'latin1';
  if (e === 'ANSI' || e === '1252' || e === 'CP1252' || e === 'WINDOWS1252') return 'latin1';
  return null;
}

/** ¿El tramo `[desde, hasta)` es UTF-8 válido?

    Escrito a mano en vez de con `TextDecoder('utf-8', { fatal: true })` porque se
    pregunta una vez por celda con acentos: un decodificador estricto armaría una
    cadena y la tiraría en cada llamada. Rechaza las secuencias sobrelargas, los
    pares sustitutos y lo que pasa de U+10FFFF, que es lo que hace que la prueba
    sirva: si aceptara cualquier cosa, un texto latin1 pasaría por UTF-8. */
function esUtf8(b: Uint8Array, desde: number, hasta: number): boolean {
  let i = desde;
  while (i < hasta) {
    const c = b[i] as number;
    if (c < 0x80) {
      i++;
      continue;
    }
    let n: number;
    let cp: number;
    if (c >= 0xc2 && c <= 0xdf) {
      n = 1;
      cp = c & 0x1f;
    } else if (c >= 0xe0 && c <= 0xef) {
      n = 2;
      cp = c & 0x0f;
    } else if (c >= 0xf0 && c <= 0xf4) {
      n = 3;
      cp = c & 0x07;
    } else {
      return false; // 0x80–0xC1 y 0xF5–0xFF no empiezan ninguna secuencia
    }
    if (i + n >= hasta) return false; // se corta antes de terminar
    for (let k = 1; k <= n; k++) {
      const s = b[i + k] as number;
      if (s < 0x80 || s > 0xbf) return false;
      cp = (cp << 6) | (s & 0x3f);
    }
    const minimo = n === 1 ? 0x80 : n === 2 ? 0x800 : 0x10000;
    if (cp < minimo || cp > 0x10ffff) return false;
    if (cp >= 0xd800 && cp <= 0xdfff) return false;
    i += n + 1;
  }
  return true;
}

/** Qué dicen los bytes, celda por celda.

    La regla es una sola: si **algún** tramo de texto tiene un byte alto y
    **todos** los que lo tienen son UTF-8 válido, el archivo está en UTF-8. Una
    secuencia UTF-8 válida con acentos no aparece por casualidad en un texto
    latin1 —«ñ» en latin1 es un byte suelto 0xF1, que como UTF-8 no es nada—, así
    que esto no es adivinar: es la única pregunta con respuesta verificable.

    Un tramo inválido manda todo a latin1. El caso que eso deja afuera es una
    celda UTF-8 cortada al medio de un carácter por el ancho del campo; ahí la
    lectura queda como estaba antes de esta función, y el .cpg —que la herramienta
    que corta suele escribir— ya resuelve ese archivo por el camino de arriba. */
function loQueDicenLosBytes(
  b: Uint8Array,
  tramos: readonly [number, number][],
): 'utf-8' | 'latin1' | null {
  let hayBytesAltos = false;
  for (const [desde, hasta] of tramos) {
    let alto = false;
    for (let i = desde; i < hasta; i++)
      if ((b[i] as number) >= 0x80) {
        alto = true;
        break;
      }
    if (!alto) continue;
    hayBytesAltos = true;
    if (!esUtf8(b, desde, hasta)) return 'latin1';
  }
  return hayBytesAltos ? 'utf-8' : null;
}

/** Lee el .dbf. `cpg` son los bytes del archivo hermano que declara la
    codificación, cuando vino; sin él se decide mirando el contenido. */
export function leerDbf(dbf: ArrayBuffer, cpg?: Uint8Array): LecturaDbf {
  if (dbf.byteLength < 33) {
    throw new ErrorDeFormato(
      'El archivo .dbf es demasiado chico.',
      `Tiene ${dbf.byteLength} bytes y la cabecera mínima ocupa 33.`,
    );
  }
  const v = new DataView(dbf);
  const bytes = new Uint8Array(dbf);

  const nFilas = v.getUint32(4, true);
  const inicioDatos = v.getUint16(8, true);
  const largoFila = v.getUint16(10, true);
  const avisos: string[] = [];

  if (inicioDatos < 33 || inicioDatos > dbf.byteLength) {
    throw new ErrorDeFormato(
      'La cabecera del .dbf está dañada.',
      `Dice que los datos empiezan en el byte ${inicioDatos} y el archivo tiene ${dbf.byteLength}.`,
    );
  }

  /* Descriptores de campo: 32 bytes cada uno, hasta el byte 0x0D.

     El nombre se decodifica dos veces a propósito. La primera pasada usa latin1
     —que nunca falla— nada más que para saber qué descriptores son reales, porque
     de eso dependen los límites de cada celda, y esos límites son lo que hay que
     mirar para decidir la codificación. Son unos pocos campos, no las filas. */
  const descriptores: { p: number; tipo: TipoCampo; largo: number; decimales: number }[] = [];
  for (let p = 32; p + 32 <= inicioDatos; p += 32) {
    if (bytes[p] === 0x0d) break;
    const provisorio = LATIN1.decode(bytes.subarray(p, p + 11))
      .replace(/\0.*$/, '')
      .trim();
    if (!provisorio) continue;
    descriptores.push({
      p,
      tipo: String.fromCharCode(bytes[p + 11] as number),
      largo: bytes[p + 16] as number,
      decimales: bytes[p + 17] as number,
    });
  }

  if (descriptores.length === 0) {
    throw new ErrorDeFormato('El .dbf no declara ninguna columna.', '');
  }

  /* Los tramos de texto del archivo: los nombres de columna y cada celda. Los
     campos numéricos son dígitos y espacios, así que no tienen bytes altos y
     mirarlos no cambia nada; van incluidos para no tener dos recorridos. */
  const tramos: [number, number][] = descriptores.map((d) => [d.p, d.p + 11]);
  const filasEnteras =
    largoFila > 0 ? Math.min(nFilas, Math.floor((dbf.byteLength - inicioDatos) / largoFila)) : 0;
  for (let i = 0; i < filasEnteras; i++) {
    let q = inicioDatos + i * largoFila + 1; // +1 por la marca de borrado
    for (const d of descriptores) {
      tramos.push([q, q + d.largo]);
      q += d.largo;
    }
  }

  /* Se le cree al .cpg, igual que se le cree al .prj: el archivo declara y la app
     no discute. Solo cuando no declara nada —o declara algo que no se reconoce—
     se miran los bytes, y eso queda dicho en `codificacion.segun`. */
  const declarada =
    cpg && cpg.byteLength > 0
      ? LATIN1.decode(cpg.subarray(0, 64)).replace(/\0/g, '').trim().slice(0, 40) || null
      : null;
  const delCpg = declarada ? loQueDeclaraElCpg(declarada) : null;
  if (declarada && !delCpg) {
    avisos.push(
      `El .cpg declara «${declarada}», que no se reconoce. El texto se leyó mirando los bytes.`,
    );
  }
  const deLosBytes = delCpg ? null : loQueDicenLosBytes(bytes, tramos);
  const codificacion: Codificacion = delCpg
    ? { nombre: delCpg, segun: 'cpg', declarada }
    : deLosBytes
      ? { nombre: deLosBytes, segun: 'contenido', declarada }
      : { nombre: 'latin1', segun: 'solo-ascii', declarada };

  const TEXTO = codificacion.nombre === 'utf-8' ? UTF8 : LATIN1;

  const campos: Campo[] = descriptores.map((d) => ({
    nombre: TEXTO.decode(bytes.subarray(d.p, d.p + 11))
      .replace(/\0.*$/, '')
      .trim(),
    tipo: d.tipo,
    largo: d.largo,
    decimales: d.decimales,
  }));

  const sumaLargos = campos.reduce((a, c) => a + c.largo, 0) + 1; // +1 por la marca de borrado
  if (sumaLargos !== largoFila) {
    avisos.push(
      `La cabecera del .dbf dice que cada fila mide ${largoFila} bytes y las columnas suman ${sumaLargos}.`,
    );
  }

  const filas: Record<string, Valor>[] = [];
  let borradas = 0;
  let p = inicioDatos;

  for (let i = 0; i < nFilas; i++) {
    if (p + largoFila > dbf.byteLength) {
      avisos.push(
        `El .dbf anuncia ${nFilas} filas y se cortó en la ${filas.length}. Llegó incompleto.`,
      );
      break;
    }
    const marca = bytes[p];
    if (marca === 0x2a) borradas++; // '*' = borrada
    let q = p + 1;
    const fila: Record<string, Valor> = {};
    for (const c of campos) {
      const texto = TEXTO.decode(bytes.subarray(q, q + c.largo)).trim();
      fila[c.nombre] = interpretar(texto, c.tipo);
      q += c.largo;
    }
    filas.push(fila);
    p += largoFila;
  }

  return { campos, filas, borradas, avisos, codificacion };
}

/** Un campo vacío es null, no 0 ni "": la regla G05 distingue vacío de cero. */
function interpretar(texto: string, tipo: TipoCampo): Valor {
  if (texto === '') return null;
  if (ES_NUMERICO(tipo)) {
    const n = Number(texto);
    // si no es un número, se devuelve el texto crudo para que la regla lo informe
    return Number.isFinite(n) ? n : texto;
  }
  if (tipo === 'L') {
    const c = texto[0]?.toUpperCase();
    if (c === 'T' || c === 'Y') return true;
    if (c === 'F' || c === 'N') return false;
    return null;
  }
  return texto;
}
