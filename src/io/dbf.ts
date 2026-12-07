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

export type LecturaDbf = {
  campos: Campo[];
  filas: Record<string, Valor>[];
  /** Cuántas filas están marcadas como borradas. Se leen igual y se informan. */
  borradas: number;
  avisos: string[];
};

/** Los campos numéricos del DBF son texto con espacios: 'N' y 'F'. */
export const ES_NUMERICO = (t: TipoCampo): boolean => t === 'N' || t === 'F';

/* El DBF no declara su codificación de forma confiable. Latin-1 es lo que escriben
   las herramientas del rubro y nunca falla al decodificar, así que ningún nombre de
   campo se pierde. Si aparece un archivo en UTF-8 con acentos, se va a ver raro;
   es preferible a que la lectura se caiga. */
const TEXTO = new TextDecoder('latin1');

export function leerDbf(dbf: ArrayBuffer): LecturaDbf {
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

  // descriptores de campo: 32 bytes cada uno, hasta el byte 0x0D
  const campos: Campo[] = [];
  for (let p = 32; p + 32 <= inicioDatos; p += 32) {
    if (bytes[p] === 0x0d) break;
    const crudo = TEXTO.decode(bytes.subarray(p, p + 11));
    const nombre = crudo.replace(/\0.*$/, '').trim();
    if (!nombre) continue;
    campos.push({
      nombre,
      tipo: String.fromCharCode(bytes[p + 11] as number),
      largo: bytes[p + 16] as number,
      decimales: bytes[p + 17] as number,
    });
  }

  if (campos.length === 0) {
    throw new ErrorDeFormato('El .dbf no declara ninguna columna.', '');
  }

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

  return { campos, filas, borradas, avisos };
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
