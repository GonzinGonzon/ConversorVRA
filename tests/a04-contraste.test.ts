/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* A04: contraste entre zonas (P-26, elegida por Gon el 17-12-2026).

   Solo informa. No hay umbral y no se inventa: cuánto contraste es «mucho»
   depende del cultivo, del insumo y del criterio de quien prescribe, y esta
   herramienta no aconseja (las reglas del proyecto). Lo que se fija acá es que el número salga
   bien y que no hable cuando no tiene nada que decir. */

import { describe, expect, it } from 'vitest';
import { REGLAS } from '../src/engine/reglas';

const A04 = REGLAS.find((r) => r.id === 'A04')!;

/** Un contexto mínimo con el reparto de dosis que se le pida. */
const con = (reparto: [number, number][]) =>
  ({
    unidad: 'L/ha',
    indiceProducto: 0,
    cifras: { porProducto: [{ repartoDosis: new Map(reparto) }] },
  }) as never;

const hallazgo = (reparto: [number, number][]) => A04.evaluar(con(reparto)).hallazgos?.[0];

describe('A04, contraste entre zonas', () => {
  it('con una sola dosis no dice nada: eso ya lo dice G05', () => {
    expect(hallazgo([[2, 10]])).toBeUndefined();
  });

  it('sin ninguna dosis tampoco', () => {
    expect(hallazgo([])).toBeUndefined();
  });

  it('informa cuántas veces entra la más baja en la más alta', () => {
    const h = hallazgo([[1, 5], [2, 9], [3, 5]]);
    expect(h?.sev).toBe('informa');
    expect(h?.detalle).toBe('rA04D');
    expect(h?.vars).toMatchObject({
      veces: { n: 3, d: 1 },
      n: 3,
      min: { n: 1, u: 'L/ha' },
      max: { n: 3, u: 'L/ha' },
    });
  });

  it('pide un decimal y deja la cifra cruda: el separador lo pone la pantalla', () => {
    expect(hallazgo([[3, 1], [10, 1]])?.vars?.veces).toMatchObject({ n: 10 / 3, d: 1 });
  });

  /* Dividir por cero daría infinito y eso no se le muestra a nadie: con una zona
     en 0 lo que importa no es el cociente, es que hay superficie sin aplicar. */
  it('con una zona en 0 no divide: avisa que hay superficie sin aplicar', () => {
    const h = hallazgo([[0, 4], [2, 6]]);
    expect(h?.detalle).toBe('rA04ceroD');
    expect(h?.vars).toMatchObject({ n: 2, max: { n: 2, u: 'L/ha' } });
    expect(JSON.stringify(h?.vars)).not.toMatch(/Infinity|null/);
  });

  it('nunca bloquea ni advierte, pase lo que pase', () => {
    for (const r of [[[1, 1], [100, 1]], [[0, 1], [1, 1]], [[0.1, 1], [0.2, 1]]] as [number, number][][]) {
      expect(hallazgo(r)?.sev).toBe('informa');
    }
  });

  it('y no pide confirmación: es un dato, no una decisión', () => {
    expect(hallazgo([[1, 1], [2, 1]])?.seConfirma).toBe(false);
  });
});
