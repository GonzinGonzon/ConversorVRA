/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* A 375 px la cabecera se partía en tres renglones y medía 174 px, casi una
   cuarta parte de la pantalla antes de que empiece el contenido.

   Medido el 23-12-2026: la marca ocupa 261 px y no entra junto a las acciones,
   así que ese corte es a propósito. El que no lo era es el segundo: las cuatro
   acciones suman 363 px en español (357 en inglés, 346 en portugués) y tienen
   343, veinte de más, así que «Oscuro» caía solo a un tercer renglón. Un botón
   huérfano abajo de todo se lee como un error, no como un diseño.

   Los veinte píxeles salen de dos valores que además estaban fuera de la
   escala: el padding de los botones era 14 px (la escala tiene 12, --e3) y la
   separación 8 px. En pantalla angosta los dos bajan un escalón.

   No se toca `min-height: var(--tactil)`: el alto del botón es el área que se
   toca con el dedo y eso no se negocia por veinte píxeles. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/ui/base.css', import.meta.url), 'utf8');
const anguro = (): string => {
  /* El bloque de pantalla angosta que manda sobre la cabecera, no cualquiera:
     hay otros `max-width: 899px` antes en la hoja. */
  const r = css.indexOf('.cabecera-acciones button');
  expect(r, 'no está la regla angosta de las acciones de la cabecera').toBeGreaterThan(-1);
  const i = css.lastIndexOf('@media (max-width: 899px)', r);
  expect(i, 'esa regla no vive en un bloque de pantalla angosta').toBeGreaterThan(-1);
  return css.slice(i, css.indexOf('\n}', r) + 2);
};

describe('la cabecera entra en dos renglones en el teléfono', () => {
  it('en pantalla angosta las acciones se aprietan a la escala', () => {
    const b = anguro();
    expect(b, 'los botones de la cabecera no bajan el padding').toMatch(
      /\.cabecera-acciones button[\s\S]{0,120}padding:\s*0 var\(--e3\)/,
    );
    expect(b, 'la separación entre acciones no baja').toMatch(
      /\.cabecera-acciones\s*\{[\s\S]{0,120}gap:\s*var\(--e1\)/,
    );
  });

  it('el área táctil del botón no se toca', () => {
    expect(anguro(), 'se le bajó el alto al botón para ganar píxeles').not.toMatch(/min-height/);
  });

  it('el padding suelto de 14 px sigue siendo el de siempre fuera del teléfono', () => {
    /* El cambio es sólo para pantalla angosta: en escritorio los botones
       conservan su aire, así que la regla de base no se toca. */
    expect(css.slice(css.indexOf('\nbutton {'), css.indexOf('\nbutton {') + 300)).toMatch(/padding:\s*0 14px/);
  });
});
