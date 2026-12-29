/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La codificación del texto del .dbf.

   **Por qué importa.** Las prescripciones entran desde QGIS y desde ArcGIS, y los
   dos escriben el texto del .dbf distinto: QGIS exporta en UTF-8 y deja un .cpg
   que lo declara; ArcGIS suele escribir en la página de códigos de Windows
   (latin1 para el español) y muchas veces sin .cpg. Leer UTF-8 como si fuera
   latin1 no falla: devuelve «CaÃ±ada» donde el archivo decía «Cañada».

   Eso no es solo cosmético. El nombre del lote sale del .dbf del límite y es lo
   primero del nombre del archivo de salida (D-163), así que un acento mal leído
   viaja al archivo que entra al monitor. Y el nombre de columna mal leído es el
   que la persona tiene que elegir en la pantalla de datos.

   El .cpg ya se aceptaba en el conjunto de archivos pero no se consultaba. Estas
   pruebas fijan las dos mitades: creerle al .cpg cuando está, y mirar los bytes
   cuando no está —que no es adivinar, es la única pregunta con respuesta
   verificable: una secuencia UTF-8 válida con acentos no aparece por casualidad
   en un texto latin1. */

import { describe, expect, it } from 'vitest';
import { leerDbf } from '../src/io/dbf';
import { codificacionDe, CPG_LATIN1, CPG_UTF8, escribirShapefile } from '../src/io/escribir';
import { rect } from './fixtures/limites';
import { decirDato } from '../src/i18n/formato';

type CampoCrudo = { nombre: string; tipo: string; largo: number };

const UTF8 = (t: string): Uint8Array => new TextEncoder().encode(t);

/** Un byte por carácter, que es lo que escribe una herramienta en latin1. */
const LATIN1 = (t: string): Uint8Array => {
  const b = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i) & 0xff;
  return b;
};

/** Arma un .dbf mínimo codificando el texto con la función que se le pase.

    No se usa `escribirShapefile` a propósito: ese elige la codificación según lo
    que le toque escribir, y acá hace falta decidirla a mano para armar el archivo
    que sale de QGIS. */
function dbfCrudo(
  campos: readonly CampoCrudo[],
  filas: readonly string[][],
  codificar: (t: string) => Uint8Array,
): ArrayBuffer {
  const largoFila = campos.reduce((a, c) => a + c.largo, 0) + 1;
  const inicioDatos = 32 + campos.length * 32 + 1;
  const b = new Uint8Array(inicioDatos + filas.length * largoFila + 1);
  const v = new DataView(b.buffer);

  b[0] = 0x03;
  v.setUint32(4, filas.length, true);
  v.setUint16(8, inicioDatos, true);
  v.setUint16(10, largoFila, true);

  campos.forEach((c, i) => {
    const p = 32 + i * 32;
    b.set(codificar(c.nombre).subarray(0, 10), p);
    b[p + 11] = c.tipo.charCodeAt(0);
    b[p + 16] = c.largo;
  });
  b[32 + campos.length * 32] = 0x0d;

  let p = inicioDatos;
  for (const fila of filas) {
    b[p] = 0x20; // fila viva
    let q = p + 1;
    campos.forEach((c, i) => {
      const bytes = codificar(fila[i] ?? '');
      if (bytes.length > c.largo) throw new Error(`«${fila[i]}» no entra en ${c.largo} bytes`);
      b.fill(0x20, q, q + c.largo); // el relleno del .dbf son espacios
      b.set(bytes, q);
      q += c.largo;
    });
    p += largoFila;
  }
  b[b.length - 1] = 0x1a;
  return b.buffer;
}

/* «Cañada» mide 6 caracteres y 7 bytes en UTF-8: por eso los largos de campo van
   holgados. Un .dbf declara el largo en BYTES, no en caracteres. */
const CAMPOS: CampoCrudo[] = [
  { nombre: 'Lote', tipo: 'C', largo: 16 },
  { nombre: 'Dosis', tipo: 'N', largo: 8 },
];
const FILAS = [['Cañada Niña', '120'], ['Lote Ñandú', '85']];

describe('la codificación del .dbf cuando el .cpg la declara', () => {
  it('lee UTF-8 si el .cpg dice UTF-8', () => {
    const l = leerDbf(dbfCrudo(CAMPOS, FILAS, UTF8), UTF8('UTF-8'));
    expect(l.filas[0]?.['Lote']).toBe('Cañada Niña');
    expect(l.filas[1]?.['Lote']).toBe('Lote Ñandú');
    expect(l.codificacion.nombre).toBe('utf-8');
    expect(l.codificacion.segun).toBe('cpg');
  });

  it('lee latin1 si el .cpg declara la página de códigos de Windows', () => {
    const l = leerDbf(dbfCrudo(CAMPOS, FILAS, LATIN1), LATIN1('ISO-8859-1'));
    expect(l.filas[0]?.['Lote']).toBe('Cañada Niña');
    expect(l.codificacion.nombre).toBe('latin1');
    expect(l.codificacion.segun).toBe('cpg');
  });

  it('acepta las formas en que las herramientas escriben el .cpg', () => {
    for (const etiqueta of ['UTF-8', 'utf8', 'UTF8', '65001', 'cp65001']) {
      const l = leerDbf(dbfCrudo(CAMPOS, FILAS, UTF8), UTF8(`${etiqueta}\r\n`));
      expect(l.codificacion.nombre, etiqueta).toBe('utf-8');
      expect(l.codificacion.segun, etiqueta).toBe('cpg');
    }
    for (const etiqueta of ['ISO-8859-1', 'LATIN1', 'ANSI', 'windows-1252', '1252']) {
      const l = leerDbf(dbfCrudo(CAMPOS, FILAS, LATIN1), UTF8(etiqueta));
      expect(l.codificacion.nombre, etiqueta).toBe('latin1');
      expect(l.codificacion.segun, etiqueta).toBe('cpg');
    }
  });

  it('no le cree a un .cpg que dice algo que no reconoce: mira los bytes y avisa', () => {
    const l = leerDbf(dbfCrudo(CAMPOS, FILAS, UTF8), UTF8('KOI8-R'));
    expect(l.filas[0]?.['Lote']).toBe('Cañada Niña');
    expect(l.codificacion.segun).toBe('contenido');
    expect(l.codificacion.declarada).toBe('KOI8-R');
    expect(l.avisos.map(decirDato).join(' ')).toContain('KOI8-R');
  });
});

describe('la codificación del .dbf cuando no hay .cpg', () => {
  it('reconoce UTF-8 por los bytes', () => {
    const l = leerDbf(dbfCrudo(CAMPOS, FILAS, UTF8));
    expect(l.filas[0]?.['Lote']).toBe('Cañada Niña');
    expect(l.filas[1]?.['Lote']).toBe('Lote Ñandú');
    expect(l.codificacion.nombre).toBe('utf-8');
    expect(l.codificacion.segun).toBe('contenido');
    expect(l.codificacion.declarada).toBe(null);
  });

  it('reconoce latin1 por los bytes', () => {
    const l = leerDbf(dbfCrudo(CAMPOS, FILAS, LATIN1));
    expect(l.filas[0]?.['Lote']).toBe('Cañada Niña');
    expect(l.filas[1]?.['Lote']).toBe('Lote Ñandú');
    expect(l.codificacion.nombre).toBe('latin1');
    expect(l.codificacion.segun).toBe('contenido');
  });

  it('con todo el texto en ASCII dice que da igual, en vez de inventar una', () => {
    const l = leerDbf(dbfCrudo(CAMPOS, [['Lote 7', '120']], UTF8));
    expect(l.filas[0]?.['Lote']).toBe('Lote 7');
    /* Las dos codificaciones dan el mismo resultado byte a byte, así que decir
       «es UTF-8» sería afirmar algo que el archivo no dice (regla 6). */
    expect(l.codificacion.segun).toBe('solo-ascii');
  });
});

describe('el nombre de columna también lleva la codificación', () => {
  it('lee un nombre de columna con acento escrito en UTF-8', () => {
    /* El nombre de columna entra en 10 BYTES, no 10 caracteres: «Año» son 4
       bytes en UTF-8. Es el nombre que la persona después tiene que elegir en la
       pantalla de datos, así que mal leído la deja eligiendo «AÃ±o». */
    const campos: CampoCrudo[] = [
      { nombre: 'Año', tipo: 'C', largo: 8 },
      { nombre: 'Dosis', tipo: 'N', largo: 8 },
    ];
    const l = leerDbf(dbfCrudo(campos, [['2026', '120']], UTF8), UTF8('UTF-8'));
    expect(l.campos.map((c) => c.nombre)).toEqual(['Año', 'Dosis']);
  });
});

describe('lo que escribimos también declara su codificación', () => {
  it('la escritura trae un .cpg y dice lo que el escritor escribe de verdad', () => {
    const e = escribirShapefile(
      [{ anillos: [rect(0, 0, 0.001, 0.001)], atributos: { Lote: 'Cañada', Dosis: 120 } }],
      [
        { nombre: 'Lote', tipo: 'C', largo: 16, decimales: 0 },
        { nombre: 'Dosis', tipo: 'N', largo: 8, decimales: 0 },
      ],
    );
    expect(new TextDecoder('latin1').decode(e.cpg)).toBe(CPG_LATIN1);
  });

  it('ida y vuelta: un nombre con acento sale y vuelve igual', () => {
    /* Esto es el lazo cerrado: si el .cpg que escribimos no coincidiera con los
       bytes que escribimos, nuestro propio archivo se leería mal. */
    const e = escribirShapefile(
      [{ anillos: [rect(0, 0, 0.001, 0.001)], atributos: { Lote: 'Cañada Niña', Dosis: 120 } }],
      [
        { nombre: 'Lote', tipo: 'C', largo: 16, decimales: 0 },
        { nombre: 'Dosis', tipo: 'N', largo: 8, decimales: 0 },
      ],
    );
    const l = leerDbf(e.dbf.buffer as ArrayBuffer, e.cpg);
    expect(l.codificacion).toEqual({ nombre: 'latin1', segun: 'cpg', declarada: CPG_LATIN1 });
    expect(l.filas[0]?.['Lote']).toBe('Cañada Niña');
  });
});

describe('lo que ya andaba sigue andando', () => {
  it('un .dbf de puro ASCII se lee igual que antes, con y sin .cpg', () => {
    const filas = [['Zona A', '120'], ['Zona B', '85']];
    const sin = leerDbf(dbfCrudo(CAMPOS, filas, LATIN1));
    const con = leerDbf(dbfCrudo(CAMPOS, filas, LATIN1), UTF8('UTF-8'));
    expect(sin.filas).toEqual(con.filas);
    expect(sin.filas[0]).toEqual({ Lote: 'Zona A', Dosis: 120 });
  });

  it('los números no se tocan: siguen siendo números', () => {
    const l = leerDbf(dbfCrudo(CAMPOS, FILAS, UTF8));
    expect(l.filas[0]?.['Dosis']).toBe(120);
    expect(l.filas[1]?.['Dosis']).toBe(85);
  });
});

/* El otro lado del mismo problema: hasta ahora el escritor mandaba a un byte
   cualquiera lo que no entraba en latin1, y no avisaba. «ā» (U+0101) salía como el
   byte 0x01, un carácter de control. Ver P-71 y D-190.

   Lo que estas pruebas fijan es que el arreglo sea angosto a propósito. Pasar
   todos los .dbf a UTF-8 habría sido más simple de escribir y peor de usar: la
   «ñ» pasa de uno a dos bytes, y el monitor que no lee el .cpg —los viejos no lo
   leen— muestra «Ã±» donde hoy muestra «ñ». Así que la primera prueba de este
   bloque es la que más importa: que el caso normal no cambió ni un byte. */
describe('el .dbf pasa a UTF-8 solo cuando hace falta', () => {
  const DOSIS = { nombre: 'Dosis', tipo: 'N' as const, largo: 8, decimales: 0 };

  const uno = (nombre: string, largo = 16) =>
    escribirShapefile(
      [{ anillos: [rect(0, 0, 0.001, 0.001)], atributos: { nombre, Dosis: 120 } }],
      [{ nombre: 'nombre', tipo: 'C' as const, largo, decimales: 0 }, DOSIS],
    );

  /** Los bytes de los datos, sin la cabecera: la cabecera lleva la fecha de hoy y
      un 0x01 ahí adentro sería el día 1º, no un acento perdido. */
  const datos = (e: { dbf: Uint8Array }) =>
    Array.from(e.dbf.subarray(new DataView(e.dbf.buffer as ArrayBuffer).getUint16(8, true)));

  it('con todo el español se queda en latin1 y la ñ sigue ocupando un byte', () => {
    const e = uno('Cañada Niña');
    expect(e.codificacion).toBe('latin1');
    expect(new TextDecoder('latin1').decode(e.cpg)).toBe(CPG_LATIN1);
    /* 0xF1 es la ñ en latin1. En UTF-8 sería 0xC3 0xB1: si apareciera el 0xC3,
       este archivo se vería mal en un monitor que supone latin1. */
    expect(datos(e)).toContain(0xf1);
    expect(datos(e)).not.toContain(0xc3);
  });

  it('con un carácter que no entra en latin1 pasa a UTF-8 y lo declara', () => {
    const e = uno('Māori');
    expect(e.codificacion).toBe('utf8');
    expect(new TextDecoder('latin1').decode(e.cpg)).toBe(CPG_UTF8);
  });

  it('el carácter que antes se perdía ahora vuelve entero', () => {
    const e = uno('Māori');
    /* Antes acá había un 0x01 y el nombre volvía como «Mori». */
    expect(datos(e)).not.toContain(0x01);
    const l = leerDbf(e.dbf.buffer as ArrayBuffer, e.cpg);
    expect(l.filas[0]?.['nombre']).toBe('Māori');
  });

  it('un carácter en la última fila cambia el archivo entero, no esa fila', () => {
    /* El .cpg vale para todo el .dbf y no por fila, así que la decisión se toma
       mirando todo el texto. Si se mirara una muestra, este archivo saldría medio
       en latin1 y medio en UTF-8, que no es ningún formato. */
    const e = escribirShapefile(
      [
        { anillos: [rect(0, 0, 0.001, 0.001)], atributos: { nombre: 'Zona A', Dosis: 120 } },
        { anillos: [rect(0, 0, 0.001, 0.001)], atributos: { nombre: 'Māori', Dosis: 85 } },
      ],
      [{ nombre: 'nombre', tipo: 'C' as const, largo: 16, decimales: 0 }, DOSIS],
    );
    expect(e.codificacion).toBe('utf8');
    const l = leerDbf(e.dbf.buffer as ArrayBuffer, e.cpg);
    expect(l.filas[0]?.['nombre']).toBe('Zona A');
    expect(l.filas[1]?.['nombre']).toBe('Māori');
  });

  it('no parte un carácter al medio cuando el campo se llena', () => {
    /* «Māori» son 6 bytes en UTF-8 y el campo admite 2: el corte cae adentro de la
       «ā», así que ese carácter no entra y queda solo la «M». Medio carácter
       sería basura que el lector no puede decodificar. */
    const e = uno('Māori', 2);
    const l = leerDbf(e.dbf.buffer as ArrayBuffer, e.cpg);
    expect(l.filas[0]?.['nombre']).toBe('M');
    /* Y la prueba de que no se pasó del campo: el de al lado sigue entero. */
    expect(l.filas[0]?.['Dosis']).toBe(120);
  });

  it('corta en el borde del carácter, no antes: si entra entero, entra', () => {
    const e = uno('Māori', 3);
    const l = leerDbf(e.dbf.buffer as ArrayBuffer, e.cpg);
    expect(l.filas[0]?.['nombre']).toBe('Mā');
  });

  it('la decisión se puede preguntar sola, sin escribir un archivo', () => {
    expect(codificacionDe(['Zona A', 'Cañada Niña', '120'])).toBe('latin1');
    expect(codificacionDe(['Zona A', 'Māori'])).toBe('utf8');
    expect(codificacionDe(['€ 120'])).toBe('utf8');
    expect(codificacionDe([])).toBe('latin1');
  });
});

/* El nombre de columna y el valor de la celda se rellenan distinto: el nombre con
   NUL (0x00), el valor con espacios. Escribir el nombre con espacios hace que GDAL
   —y por lo tanto QGIS— lea «Ferti     », y un monitor que busque la columna por
   su nombre exacto puede no encontrarla.

   Se miran los bytes y no `leerDbf` a propósito: el lector propio recorta los
   espacios, así que la ida y vuelta daba bien con el archivo mal escrito. */
describe('el nombre de columna se rellena con NUL en la cabecera', () => {
  /** Los 11 bytes del nombre en el descriptor de la columna `i`. */
  const nombreCrudo = (dbf: Uint8Array, i: number) =>
    Array.from(dbf.subarray(32 + i * 32, 32 + i * 32 + 11));

  const conColumnas = (nombres: readonly string[], valor = 'A') =>
    escribirShapefile(
      [
        {
          anillos: [rect(0, 0, 0.001, 0.001)],
          atributos: Object.fromEntries(nombres.map((n) => [n, valor])),
        },
      ],
      nombres.map((nombre) => ({ nombre, tipo: 'C' as const, largo: 4, decimales: 0 })),
    );

  it('un nombre corto termina en NUL, sin espacios', () => {
    const { dbf } = conColumnas(['Ferti', 'ID']);
    expect(nombreCrudo(dbf, 0)).toEqual([0x46, 0x65, 0x72, 0x74, 0x69, 0, 0, 0, 0, 0, 0]);
    expect(nombreCrudo(dbf, 1)).toEqual([0x49, 0x44, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('un nombre UTF-8 cortado antes de un carácter partido también termina en NUL', () => {
    /* 7 caracteres, 13 bytes. En 10 bytes entran la «a» y cuatro «ā» (9 bytes); la
       quinta quedaría partida, así que no entra y su lugar es relleno. */
    const e = conColumnas(['aāāāāāā']);
    expect(e.codificacion).toBe('utf8');
    expect(nombreCrudo(e.dbf, 0)).toEqual([
      0x61, 0xc4, 0x81, 0xc4, 0x81, 0xc4, 0x81, 0xc4, 0x81, 0, 0,
    ]);
  });

  it('el valor de la celda se sigue rellenando con espacios', () => {
    const { dbf } = conColumnas(['Ferti']);
    const inicio = new DataView(dbf.buffer as ArrayBuffer).getUint16(8, true);
    expect(Array.from(dbf.subarray(inicio, inicio + 5))).toEqual([0x20, 0x41, 0x20, 0x20, 0x20]);
  });
});
