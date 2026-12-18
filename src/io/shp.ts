/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lector de .shp y .shx.

   Formato: ESRI Shapefile Technical Description (julio de 1998). Es chico y está
   documentado, así que se lee acá en vez de con una biblioteca. La razón no es solo
   tener menos dependencias: las reglas G06 y P03 necesitan datos crudos que una
   biblioteca que devuelve GeoJSON descarta (el código de tipo de geometría de cada
   registro, los nombres y tipos de los campos del DBF). Y los errores tienen que
   decir en qué registro se cortó el archivo, no "falló la lectura".

   Nunca se corrige nada al leer: lo que está mal se informa. */

/** Códigos de tipo de ESRI. Solo interesan estos; el resto se informa por número. */
export const TIPO = {
  nulo: 0,
  punto: 1,
  polilinea: 3,
  poligono: 5,
  multipunto: 8,
  puntoZ: 11,
  polilineaZ: 13,
  poligonoZ: 15,
  multipuntoZ: 18,
  puntoM: 21,
  polilineaM: 23,
  poligonoM: 25,
  multipuntoM: 28,
  multiparche: 31,
} as const;

export const NOMBRE_TIPO: Record<number, string> = {
  0: 'nulo',
  1: 'punto',
  3: 'línea',
  5: 'polígono',
  8: 'multipunto',
  11: 'punto Z',
  13: 'línea Z',
  15: 'polígono Z',
  21: 'punto M',
  23: 'línea M',
  25: 'polígono M',
  31: 'multiparche',
};

/** Los tres tipos que la app acepta como polígono. */
export const ES_POLIGONO = (t: number): boolean =>
  t === TIPO.poligono || t === TIPO.poligonoZ || t === TIPO.poligonoM;

export type Anillo = readonly (readonly [number, number])[];

export type Registro = {
  /** Número de registro del archivo, base 1, tal como lo escribe el .shp. */
  numero: number;
  tipo: number;
  /** Un polígono puede tener varios anillos: exterior e islas, o varias partes. */
  anillos: Anillo[];
};

export type Caja = { minX: number; minY: number; maxX: number; maxY: number };

export type LecturaShp = {
  tipoDeclarado: number;
  caja: Caja;
  registros: Registro[];
  /** Tipos distintos encontrados en los registros, sin contar los nulos. */
  tiposPresentes: number[];
  /** Problemas de formato que no impiden seguir leyendo. */
  avisos: string[];
};

export class ErrorDeFormato extends Error {
  readonly detalle: string;
  constructor(mensaje: string, detalle = '') {
    super(mensaje);
    this.name = 'ErrorDeFormato';
    this.detalle = detalle;
  }
}

const CODIGO_ESRI = 9994;

/** Lee el .shp entero. `shx`, si viene, se usa para contrastar la cantidad de registros. */
export function leerShp(shp: ArrayBuffer, shx?: ArrayBuffer): LecturaShp {
  if (shp.byteLength < 100) {
    throw new ErrorDeFormato(
      'El archivo .shp es demasiado chico para ser un shapefile.',
      `Tiene ${shp.byteLength} bytes y la cabecera sola ocupa 100.`,
    );
  }
  const v = new DataView(shp);

  const codigo = v.getInt32(0, false);
  if (codigo !== CODIGO_ESRI) {
    throw new ErrorDeFormato(
      'El archivo no es un .shp.',
      `La cabecera tendría que empezar con el código ${CODIGO_ESRI} y empieza con ${codigo}.`,
    );
  }

  // la longitud de la cabecera viene en palabras de 16 bits
  const largoDeclarado = v.getInt32(24, false) * 2;
  const avisos: string[] = [];
  if (largoDeclarado !== shp.byteLength) {
    avisos.push(
      `La cabecera dice que el archivo mide ${largoDeclarado} bytes y mide ${shp.byteLength}.`,
    );
  }

  const tipoDeclarado = v.getInt32(32, true);
  const caja: Caja = {
    minX: v.getFloat64(36, true),
    minY: v.getFloat64(44, true),
    maxX: v.getFloat64(52, true),
    maxY: v.getFloat64(60, true),
  };

  const registros: Registro[] = [];
  const tipos = new Set<number>();
  let pos = 100;

  while (pos + 8 <= shp.byteLength) {
    const numero = v.getInt32(pos, false);
    const largoContenido = v.getInt32(pos + 4, false) * 2;
    const inicio = pos + 8;
    const fin = inicio + largoContenido;

    if (largoContenido < 4 || fin > shp.byteLength) {
      throw new ErrorDeFormato(
        'El archivo .shp está cortado.',
        `El registro ${numero} dice ocupar ${largoContenido} bytes y el archivo termina antes. ` +
          `Se leyeron ${registros.length} registros completos. Pedí el archivo de nuevo: llegó incompleto.`,
      );
    }

    const tipo = v.getInt32(inicio, true);
    if (tipo !== TIPO.nulo) tipos.add(tipo);

    registros.push({ numero, tipo, anillos: ES_POLIGONO(tipo) ? leerAnillos(v, inicio) : [] });
    pos = fin;
  }

  if (pos !== shp.byteLength) {
    avisos.push(`Quedaron ${shp.byteLength - pos} bytes sueltos al final del .shp.`);
  }

  if (shx) {
    const esperados = contarEnShx(shx);
    if (esperados !== null && esperados !== registros.length) {
      avisos.push(
        `El índice .shx anuncia ${esperados} registros y en el .shp hay ${registros.length}.`,
      );
    }
  }

  return {
    tipoDeclarado,
    caja,
    registros,
    tiposPresentes: [...tipos].sort((a, b) => a - b),
    avisos,
  };
}

/** Anillos de un registro de polígono. El contenido empieza con el tipo (4 bytes). */
function leerAnillos(v: DataView, inicio: number): Anillo[] {
  // 4 tipo + 32 caja = 36
  const nPartes = v.getInt32(inicio + 36, true);
  const nPuntos = v.getInt32(inicio + 40, true);
  const basePartes = inicio + 44;
  const basePuntos = basePartes + nPartes * 4;

  const comienzos: number[] = [];
  for (let i = 0; i < nPartes; i++) comienzos.push(v.getInt32(basePartes + i * 4, true));

  const anillos: Anillo[] = [];
  for (let i = 0; i < nPartes; i++) {
    const desde = comienzos[i] as number;
    const hasta = i + 1 < nPartes ? (comienzos[i + 1] as number) : nPuntos;
    const puntos: [number, number][] = [];
    for (let j = desde; j < hasta; j++) {
      const p = basePuntos + j * 16;
      puntos.push([v.getFloat64(p, true), v.getFloat64(p + 8, true)]);
    }
    anillos.push(puntos);
  }
  return anillos;
}

/** El .shx tiene 100 bytes de cabecera y 8 por registro. */
function contarEnShx(shx: ArrayBuffer): number | null {
  if (shx.byteLength < 100) return null;
  const v = new DataView(shx);
  if (v.getInt32(0, false) !== CODIGO_ESRI) return null;
  const largo = v.getInt32(24, false) * 2;
  const usable = Math.min(largo, shx.byteLength);
  return Math.floor((usable - 100) / 8);
}
