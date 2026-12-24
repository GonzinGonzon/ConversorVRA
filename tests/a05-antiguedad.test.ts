/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* A05: de cuándo es el dato (P-26, la última de las ocho que se podía hacer).

   Solo informa y sin umbral, por lo mismo que A04: cuántos días son «muchos»
   depende del cultivo y de qué se midió, y esta herramienta no aconseja. Lo que
   se fija acá es que la cuenta de días sea correcta, que no hable cuando no sabe,
   y que el reloj del sistema no se le meta adentro. */

import { describe, expect, it } from 'vitest';
import { REGLAS } from '../src/engine/reglas';

const A05 = REGLAS.find((r) => r.id === 'A05')!;

const con = (fechaDelDato: string | null, hoy = '2026-12-23') =>
  ({ fechaDelDato, hoy }) as never;

const salida = (f: string | null, hoy?: string) => A05.evaluar(con(f, hoy));
const hallazgo = (f: string | null, hoy?: string) => salida(f, hoy).hallazgos?.[0];

describe('A05, de cuándo es el dato', () => {
  it('sin fecha no inventa nada: queda no evaluada y dice por qué', () => {
    expect(salida(null).hallazgos ?? []).toHaveLength(0);
    expect(salida(null).noVerificables?.[0]).toMatchObject({
      id: 'A05',
      motivo: 'falta-fecha',
    });
  });

  it('cuenta los días hasta hoy', () => {
    expect(hallazgo('2026-12-01')).toMatchObject({
      id: 'A05',
      sev: 'informa',
      detalle: 'rA05D',
      vars: { f: { iso: '2026-12-01' }, n: 22 },
      seConfirma: false,
    });
  });

  it('el dato de hoy tiene su propio texto: «hace 0 días» no se le dice a nadie', () => {
    expect(hallazgo('2026-12-23')?.detalle).toBe('rA05hoyD');
  });

  it('una fecha posterior a hoy se dice, no se corrige ni se descarta', () => {
    const h = hallazgo('2027-01-05');
    expect(h?.detalle).toBe('rA05futuroD');
    expect(h?.vars).toMatchObject({ f: { iso: '2027-01-05' } });
    /* Informa igual: una fecha rara no frena una exportación. */
    expect(h?.sev).toBe('informa');
  });

  it('nunca bloquea ni pide confirmación, por vieja que sea la fecha', () => {
    const h = hallazgo('2019-03-04');
    expect(h?.sev).toBe('informa');
    expect(h?.seConfirma).toBe(false);
    /* Sin umbral a propósito: el texto no cambia porque hayan pasado años. */
    expect(h?.detalle).toBe('rA05D');
    expect(h?.vars?.n).toBe(2851);
  });

  it('una fecha que no existe no se cuenta: el 31 de febrero no es una fecha', () => {
    expect(salida('2026-02-31').noVerificables?.[0]?.motivo).toBe('falta-fecha');
  });

  it('lo que no tiene forma de fecha tampoco', () => {
    for (const malo of ['', 'ayer', '2026-12', '23/12/2026', '2026-1-5']) {
      expect(salida(malo).noVerificables?.[0]?.motivo, malo).toBe('falta-fecha');
    }
  });

  it('cuenta bien a través de un año bisiesto', () => {
    /* 2028 es bisiesto: del 28-02-2028 al 01-03-2028 hay dos días, no uno. */
    expect(hallazgo('2028-02-28', '2028-03-01')?.vars?.n).toBe(2);
  });

  it('el cambio de horario no corre la cuenta un día', () => {
    /* En el hemisferio norte el horario de verano arranca a mediados de marzo.
       Comparando a medianoche, una de estas cuentas daría 30 o 32. */
    expect(hallazgo('2026-03-01', '2026-03-31')?.vars?.n).toBe(30);
    expect(hallazgo('2026-10-15', '2026-11-14')?.vars?.n).toBe(30);
  });

  it('no lee el reloj del sistema: la fecha de hoy entra como dato', () => {
    /* Si la regla mirara `new Date()` esta prueba cambiaría de resultado cada
       día y no se podría repetir. Dos «hoy» distintos dan dos respuestas. */
    expect(hallazgo('2026-12-01', '2026-12-02')?.vars?.n).toBe(1);
    expect(hallazgo('2026-12-01', '2027-12-01')?.vars?.n).toBe(365);
  });
});
