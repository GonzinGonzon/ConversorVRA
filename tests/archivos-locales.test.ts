/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Probar la app contra TUS archivos, sin que salgan de tu máquina.

   **Para qué sirve.** Las otras 23 pruebas usan archivos que el código se arma
   solo: sirven para que un cambio no rompa lo que ya andaba, pero no pueden
   anticipar lo que escribe de verdad tu QGIS, tu ArcGIS o el programa de quien
   te manda la prescripción. Esta prueba lee los archivos que vos pongas en
   `archivos-locales/` y te dice qué entendió de cada uno.

   **Cómo se usa.** Copiá ahí el `.shp` con sus `.shx`, `.dbf`, `.prj` y `.cpg`
   —o el `.zip` entero— y corré:

       npm test archivos-locales

   Con la carpeta vacía la prueba se saltea y no molesta a nadie. Las
   instrucciones completas están en `archivos-locales/LEEME.md`.

   **Tus archivos no se versionan nunca.** La carpeta está en `.gitignore`: lo
   único que se publica de ahí es el LEEME. Es la regla del proyecto, y es la
   razón por la que esta prueba existe en vez de guardar un archivo de cliente
   adentro del repositorio.

   **Qué puede afirmar una prueba sobre un archivo que nunca vio.** No el
   contenido: nadie sabe cuál es la dosis correcta de tu lote. Pero sí tres cosas
   que no dependen del contenido:

   1. que la lectura no se caiga, y si se cae, que sea con un error nuestro
      —uno que explica qué pasó y qué hacer— y no con una excepción cualquiera;
   2. que el texto no venga roto. «CaÃ±ada» y «Â°» son la huella de una
      codificación mal leída (D-175): el acento no se puede verificar sin saber
      qué decía el archivo, pero esas secuencias **nunca** son texto correcto en
      español ni en portugués, así que si aparecen hay un error y es nuestro;
   3. que lo que la app muestra arriba de todo —superficie, geometrías,
      columnas— exista y sea un número, no un NaN ni un vacío.

   Y después imprime la tabla de lo que leyó, que es lo que de verdad vas a
   mirar. */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { abrirZip, armarTodos, type Conjunto } from '../src/io/conjunto';
import { leerConjunto } from '../src/io/leer';
import { ErrorDeFormato } from '../src/io/shp';
import { CONFIG } from '../src/config/app';
import { decirDato } from '../src/i18n/formato';

const CARPETA = new URL('../archivos-locales/', import.meta.url);

/** La ficha de cada archivo va a la consola, que es lo que se mira.

    No va por `console.log` a propósito: vitest se queda con lo que una prueba
    que pasa escribe ahí, así que la ficha —que es todo el punto de esta prueba—
    no se veía. `process.stdout.write` no lo intercepta. */
const imprimir = (texto: string): void => void process.stdout.write(`${texto}\n`);

/** Los archivos que haya, con el .zip ya abierto. */
function entradasDeLaCarpeta(): { nombre: string; datos: Uint8Array }[] {
  if (!existsSync(CARPETA)) return [];
  const salida: { nombre: string; datos: Uint8Array }[] = [];
  for (const nombre of readdirSync(CARPETA)) {
    if (nombre === 'LEEME.md' || nombre.startsWith('.')) continue;
    const ruta = new URL(nombre, CARPETA);
    if (!statSync(ruta).isFile()) continue;
    const datos = new Uint8Array(readFileSync(ruta));
    if (nombre.toLowerCase().endsWith('.zip')) {
      /* Un .zip puede traer un shapefile por lote, como los archivos reales de
         Gon: se abren todos y se agrupan por nombre base más abajo. */
      salida.push(...abrirZip(datos));
    } else {
      salida.push({ nombre, datos });
    }
  }
  return salida;
}

const entradas = entradasDeLaCarpeta();
const conjuntos: Conjunto[] = entradas.length > 0 ? armarTodos(entradas) : [];
const completos = conjuntos.filter((c) => c.faltan.length === 0);

/* La huella de una codificación mal leída. Son las secuencias que salen de leer
   UTF-8 como si fuera latin1: «ñ» da «Ã±», «é» da «Ã©», «°» da «Â°». U+FFFD es
   el carácter de reemplazo, que aparece al revés: latin1 leído como UTF-8. */
const TEXTO_ROTO = /�|Ã[\u0080-¿ -ÿ]|Â[ -¿]/;

describe.skipIf(entradas.length === 0)('mis archivos (archivos-locales/)', () => {
  it('hay al menos un shapefile completo', () => {
    const incompletos = conjuntos.filter((c) => c.faltan.length > 0);
    expect(
      completos.length,
      incompletos.length > 0
        ? `No hay ningún shapefile completo. Falta ${incompletos
            .map((c) => `${c.faltan.map((e) => `.${e}`).join(', ')} de «${c.base}»`)
            .join('; ')}.`
        : 'La carpeta tiene archivos pero ninguno es un shapefile.',
    ).toBeGreaterThan(0);
  });

  for (const c of completos) {
    describe(`«${c.base}»`, () => {
      it('se lee sin caerse, y lo que la app muestra son números', async () => {
        let l;
        try {
          l = await leerConjunto(c, { area: CONFIG.areaDeTrabajo });
        } catch (e) {
          /* Un error nuestro no es una falla de la prueba si explica qué pasó:
             es la app haciendo su trabajo. Lo que no vale es una excepción
             cualquiera, que es un agujero del código. */
          if (e instanceof ErrorDeFormato) {
            imprimir(`\n  «${c.base}» no se puede leer, y lo dice: ${decirDato(e.mensaje)}`);
            return;
          }
          throw e;
        }

        expect(Number.isFinite(l.hectareasTotales)).toBe(true);
        expect(l.shp.registros.length).toBeGreaterThan(0);
        expect(l.dbf.campos.length).toBeGreaterThan(0);
        for (const campo of l.dbf.campos) expect(campo.nombre).not.toBe('');

        imprimir(
          [
            '',
            `  «${c.base}»`,
            `    archivos          ${Object.keys(c.partes).map((e) => `.${e}`).join(' ')}`,
            `    coordenadas       ${decirDato(l.crsTexto)}`,
            `    texto del .dbf    ${l.dbf.codificacion.nombre} (según ${
              { cpg: 'el .cpg', contenido: 'el contenido, sin .cpg', 'solo-ascii': 'nada: es todo ASCII' }[
                l.dbf.codificacion.segun
              ]
            })`,
            `    geometrías        ${l.shp.registros.length}`,
            `    superficie        ${l.hectareasTotales.toFixed(2).replace('.', ',')} ha`,
            `    columnas          ${l.dbf.campos.map((x) => x.nombre).join(', ')}`,
            `    de dosis          ${l.columnasNumericas.map((x) => x.nombre).join(', ') || '(ninguna numérica)'}`,
            ...(l.avisos.length > 0 ? ['    avisos'] : []),
            ...l.avisos.map((a) => `      · ${decirDato(a)}`),
          ].join('\n'),
        );
      });

      it('el texto no viene roto por la codificación', async () => {
        let l;
        try {
          l = await leerConjunto(c, { area: CONFIG.areaDeTrabajo });
        } catch {
          return; // ya lo informó la prueba de arriba
        }

        const rotos: string[] = [];
        for (const campo of l.dbf.campos) {
          if (TEXTO_ROTO.test(campo.nombre)) rotos.push(`nombre de columna «${campo.nombre}»`);
        }
        for (const [i, fila] of l.dbf.filas.entries()) {
          for (const [clave, valor] of Object.entries(fila)) {
            if (typeof valor === 'string' && TEXTO_ROTO.test(valor)) {
              rotos.push(`fila ${i + 1}, columna «${clave}»: «${valor}»`);
            }
          }
          if (rotos.length >= 5) break; // con cinco ejemplos se entiende
        }

        expect(
          rotos,
          `El texto se leyó con la codificación equivocada (se usó ${l.dbf.codificacion.nombre}, según ${l.dbf.codificacion.segun}). ` +
            'Si el archivo trae .cpg, copialo también. Si no lo trae, pasame este caso: es un error nuestro.',
        ).toEqual([]);
      });
    });
  }
});
