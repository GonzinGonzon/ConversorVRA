/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La portada ofrecía tres tarjetas y dos hacían exactamente lo mismo:
   «Convertir mi prescripción para un equipo» y «Revisar un archivo que me
   mandaron» llamaban las dos a `aTrabajar()` y las dos llevaban a «¿Con qué
   equipo vas a aplicar?». La segunda prometía auditar y entregaba el flujo de
   conversión: una elección que no existía.

   Se fusionaron en una (23-12-2026). Lo que se fija acá es que siga habiendo
   una sola puerta de trabajo y que la que quedó nombre los dos motivos, para
   que nadie vuelva a partirla en dos sin darle a cada una su camino. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const IDIOMAS = ['es-AR', 'en', 'pt-BR'] as const;

const leer = (ruta: string): string => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8');
const diccionario = (idioma: string): Record<string, string> =>
  JSON.parse(leer(`i18n/${idioma}.json`)) as Record<string, string>;

describe('la portada tiene una sola puerta de trabajo', () => {
  it('un solo botón lleva al flujo de trabajo', () => {
    const codigo = leer('src/app/pantallas/Inicio.tsx');
    expect(codigo.match(/onClick=\{aTrabajar\}/g)?.length ?? 0).toBe(1);
  });

  it('sigue habiendo una puerta aparte para el ejemplo', () => {
    const codigo = leer('src/app/pantallas/Inicio.tsx');
    expect(codigo.match(/onClick=\{conElEjemplo\}/g)?.length ?? 0).toBe(1);
  });

  it('las claves de la tarjeta que se fue no quedan en ningún idioma', () => {
    for (const idioma of IDIOMAS) {
      const d = diccionario(idioma);
      expect(d['p2t'], `${idioma} todavía tiene p2t`).toBeUndefined();
      expect(d['p2d'], `${idioma} todavía tiene p2d`).toBeUndefined();
    }
  });

  it('la puerta única nombra los dos motivos', () => {
    /* El que llega con un archivo que le mandaron tiene que reconocerse en la
       tarjeta; si no, la fusión le sacó su camino sin darle otro. */
    expect(diccionario('es-AR')['p1d']).toMatch(/mand|recib|envi/i);
    expect(diccionario('en')['p1d']).toMatch(/sent|received/i);
    expect(diccionario('pt-BR')['p1d']).toMatch(/mand|receb|envi/i);
  });

  it('la grilla de la portada no espera tres columnas', () => {
    const css = leer('src/ui/base.css');
    const i = css.indexOf('.caminos');
    expect(css.slice(i, i + 300)).not.toMatch(/repeat\(3,/);
  });
});

describe('las tarjetas de la portada arrancan parejas', () => {
  it('no reparten el alto sobrante entre sus filas', () => {
    /* `.tarjeta` es una grilla y sin `align-content` el sobrante se reparte,
       así que la tarjeta con la descripción más corta baja su título. Con las
       tres viejas no se veía porque las tres descripciones median dos
       renglones; la descripción fusionada ocupa tres y los dos títulos
       quedaron a 17 y 28,3 px del borde, medido a 768 el 23-12-2026.

       Es el mismo arreglo que `base.css` ya hizo para el eje horizontal
       («cada tarjeta quedaba con su propia sangría»), que dejó el vertical. */
    const css = leer('src/ui/base.css');
    const i = css.indexOf('.caminos > .tarjeta');
    expect(i, 'no está la regla que empareja las tarjetas de la portada').toBeGreaterThan(-1);
    expect(css.slice(i, css.indexOf('}', i) + 1)).toMatch(/align-content:\s*start/);
  });
});
