/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* D-250 dejó la fecha del dato escrita cruda: A05 mandaba la cadena ISO y la
   pantalla la dibujaba tal cual, así que los tres idiomas leían «2026-08-15».
   Es la misma deuda que D-249 saldó para los números, un día después y con la
   misma forma: el motor emite el dato, la pantalla le pone el idioma.

   Lo que se fija acá es que `fecha` traduzca el orden de los campos de cada
   idioma, y sobre todo que una fecha que no se puede leer salga tal cual y
   nunca como «Invalid Date». Una fecha rota en la pantalla es peor que una
   fecha fea: la persona cree que la app entendió algo que no entendió. */

import { describe, expect, it } from 'vitest';
import { interpolar } from '../src/i18n/index';
import { fecha, medidasLegibles } from '../src/i18n/formato';

describe('la fecha se lee en el idioma de quien mira', () => {
  it('cada idioma ordena los campos a su manera', () => {
    const f = { iso: '2026-08-15' };
    expect(fecha(f, 'es-AR')).toBe('15/8/2026');
    expect(fecha(f, 'pt-BR')).toBe('15/08/2026');
    expect(fecha(f, 'en')).toBe('8/15/2026');
  });

  it('no corre el día por la zona horaria', () => {
    /* Con `new Date('2026-01-01')` y un huso al oeste de Greenwich, el día que
       se dibuja es el 31 de diciembre. La fecha del dato es un día del
       calendario, no un instante: se lee en UTC. */
    expect(fecha({ iso: '2026-01-01' }, 'es-AR')).toBe('1/1/2026');
    expect(fecha({ iso: '2026-12-31' }, 'es-AR')).toBe('31/12/2026');
  });

  it('una fecha que el calendario no tiene no se inventa', () => {
    /* `Date.parse('2026-02-31')` no falla en todos los motores: corre al 3 de
       marzo. Mostrar «3/3/2026» donde la persona escribió el 31 de febrero
       sería inventarle un dato. */
    expect(fecha({ iso: '2026-02-31' }, 'es-AR')).toBe('2026-02-31');
  });

  it('una fecha mal escrita sale tal cual, nunca «Invalid Date»', () => {
    for (const malo of ['', 'ayer', '23/12/2026', '2026-12', '2026-1-5']) {
      expect(fecha({ iso: malo }, 'es-AR'), `con ${JSON.stringify(malo)}`).toBe(malo);
    }
  });

  it('el año bisiesto existe', () => {
    expect(fecha({ iso: '2028-02-29' }, 'es-AR')).toBe('29/2/2028');
    expect(fecha({ iso: '2026-02-29' }, 'es-AR')).toBe('2026-02-29');
  });
});

describe('la fecha viaja como las medidas', () => {
  it('medidasLegibles la formatea igual que una medida', () => {
    expect(medidasLegibles({ f: { iso: '2026-08-15' } }, 'en')?.['f']).toBe('8/15/2026');
    expect(medidasLegibles({ f: { iso: '2026-08-15' } }, 'es-AR')?.['f']).toBe('15/8/2026');
  });

  it('no toca lo que no es una fecha', () => {
    const v = medidasLegibles({ t: 'texto', n: 5, m: { n: 1.5, u: 'm' } }, 'es-AR');
    expect(v?.['t']).toBe('texto');
    expect(v?.['n']).toBe(5);
    expect(v?.['m']).toBe('1,5 m');
  });

  it('interpolar no deja un [object Object] si la fecha no pasó por el formateador', () => {
    /* La misma red que `Medida` tiene desde D-249: si una pantalla nueva se
       olvida de llamar a `medidasLegibles`, se ve la fecha cruda, que es fea
       pero legible, y no «[object Object]». */
    expect(interpolar('el dato es del {f}', { f: { iso: '2026-08-15' } })).toBe(
      'el dato es del 2026-08-15',
    );
  });
});
