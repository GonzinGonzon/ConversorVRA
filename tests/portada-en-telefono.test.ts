/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El ritmo entre bloques de la pantalla de trabajo.

   La banda de la guía llevaba `margin: var(--e5) 0` y eso la descolocaba: el
   aire entre hermanas sale de DOS reglas —`.trabajo { gap: var(--e5) }` más
   `section + section { margin-top: var(--e6) }`, o sea 24 + 32 = 56 px— y una
   clase le gana por especificidad al segundo selector. La banda terminaba a
   48 px de la portada donde todas las demás están a 56: más apretada que sus
   hermanas, no más suelta, y por eso se leía como el pie de la portada.

   Medido a 375×812 el 23-12-2026, huecos entre los hijos de `.trabajo`:
   con la regla, 48 / 80 / 56 / 56 / 56; sin ninguna regla, 56 en todos.

   Lo que se fija acá es que la banda no vuelva a declarar su propio espaciado.
   El valor exacto no se repite en la prueba: vive en las dos reglas de arriba,
   y copiarlo acá sería tener dos fuentes de verdad para el mismo número. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/ui/base.css', import.meta.url), 'utf8');
const bloque = (selector: string): string => {
  const i = css.indexOf(selector + ' {');
  expect(i, `no está ${selector} en base.css`).toBeGreaterThan(-1);
  return css.slice(i, css.indexOf('}', i) + 1);
};

describe('el ritmo entre bloques es uno solo', () => {
  it('la banda de la guía no declara espaciado propio', () => {
    /* Si alguien le devuelve un margen, vuelve a pisar `section + section` por
       especificidad y queda otra vez descolocada respecto de sus hermanas. */
    const i = css.indexOf('.banda-inicio');
    if (i === -1) return; // sin regla: es justo lo que se busca
    expect(css.slice(i, css.indexOf('}', i) + 1), '.banda-inicio volvió a declarar espaciado').not.toMatch(
      /(margin|padding)[^:]*:/,
    );
  });

  it('las dos reglas que fijan el ritmo siguen en pie', () => {
    expect(bloque('.trabajo')).toMatch(/gap:\s*var\(--e\d\)/);
    expect(css).toMatch(/section \+ section[\s\S]{0,80}margin-top:\s*var\(--e\d\)/);
  });
});
