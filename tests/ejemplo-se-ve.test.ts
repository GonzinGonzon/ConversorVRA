/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* «Probar con un ejemplo» promete «un lote de muestra, ya cargado» y después
   del cambio del 23-12-2026 aterriza en el paso 1, que no decía nada del lote
   y cuyo botón de avance decía «Elegir el archivo».

   O sea: la persona tocaba «probar», no veía ningún lote, y el botón le pedía
   que eligiera un archivo. La lectura razonable era «no pasó nada», y si
   volvía a la portada y tocaba la otra tarjeta, `sinElEjemplo` le borraba el
   lote que sí se había cargado.

   Se arregló sin mover el aterrizaje: el paso 1 avisa que el lote está, y el
   botón de avance deja de pedir un archivo que ya está leído. Lo segundo vale
   para cualquier archivo, no solo para el ejemplo: el que vuelve al paso 1 con
   el suyo cargado también veía el rótulo equivocado. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ESTADO_INICIAL, claveAvanzar, type Estado } from '../src/app/flujo';

const IDIOMAS = ['es-AR', 'en', 'pt-BR'] as const;
const conArchivo = (extra: Partial<Estado> = {}): Estado => ({
  ...ESTADO_INICIAL,
  lectura: { nada: true } as unknown as Estado['lectura'],
  ...extra,
});

describe('el botón de avance no pide lo que ya está', () => {
  it('en el paso 1 sin archivo, pide elegirlo', () => {
    expect(claveAvanzar('equipo', ESTADO_INICIAL)).toBe('x1');
  });

  it('en el paso 1 con el archivo ya leído, no lo vuelve a pedir', () => {
    expect(claveAvanzar('equipo', conArchivo())).not.toBe('x1');
  });

  it('vale para un archivo de la persona, no solo para el ejemplo', () => {
    expect(claveAvanzar('equipo', conArchivo({ esEjemplo: false }))).toBe(
      claveAvanzar('equipo', conArchivo({ esEjemplo: true })),
    );
  });

  it('los demás pasos no cambian', () => {
    expect(claveAvanzar('archivo', conArchivo())).toBe('x2');
    expect(claveAvanzar('datos', conArchivo())).toBe('x3');
  });
});

describe('el paso 1 dice que el lote de muestra está cargado', () => {
  it('la pantalla del equipo muestra el aviso cuando hay ejemplo', () => {
    const codigo = readFileSync(new URL('../src/app/pantallas/Pasos.tsx', import.meta.url), 'utf8');
    expect(codigo, 'el paso 1 no avisa que el ejemplo está cargado').toMatch(/e\.esEjemplo[\s\S]{0,160}eEjemplo/);
  });

  it('el aviso está en los tres idiomas (regla 10)', () => {
    for (const idioma of IDIOMAS) {
      const d = JSON.parse(
        readFileSync(new URL(`../i18n/${idioma}.json`, import.meta.url), 'utf8'),
      ) as Record<string, string>;
      expect(d['eEjemplo'], `falta eEjemplo en ${idioma}`).toBeTruthy();
      expect(d['x1b'], `falta x1b en ${idioma}`).toBeTruthy();
    }
  });
});
