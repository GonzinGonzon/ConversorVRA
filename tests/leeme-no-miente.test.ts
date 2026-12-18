/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El número de reglas que anuncian los leeme tiene que ser el que el motor corre.

   Decía 15 cuando eran 33 (D-221): menos de la mitad. No lo escribió nadie mal, se
   pudrió solo, porque cada regla nueva lo deja viejo y nada avisa. El mismo día en
   que se corrigió a 33 pasó a 35 al agregar M01 y M03, así que el problema no era
   el número sino que nada lo ataba. Ahora lo ata esto. */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { REGLAS } from '../src/engine/reglas';
import { REGLAS_LIMITE } from '../src/engine/reglas-limite';

const CUANTAS = REGLAS.length + REGLAS_LIMITE.length;

/** Dónde lo dice cada leeme, con lo que lo rodea para no cazar cualquier número. */
const LEEME: [string, RegExp][] = [
  ['README.md', /revisa (\d+) cosas/],
  ['README.en.md', /it checks (\d+) things/],
  ['README.pt-BR.md', /verifica (\d+) coisas/],
];

describe('los leeme no mienten sobre cuántas reglas hay', () => {
  for (const [archivo, patron] of LEEME) {
    it(`${archivo} dice ${CUANTAS}`, () => {
      const texto = readFileSync(new URL(`../${archivo}`, import.meta.url), 'utf8');
      const m = texto.match(patron);
      expect(m, `${archivo} ya no dice cuántas revisa: si se reescribió la frase, actualizá el patrón de esta prueba`).not.toBeNull();
      expect(Number(m?.[1]), `${archivo} dice ${m?.[1]} y el motor corre ${CUANTAS}`).toBe(CUANTAS);
    });
  }
});
