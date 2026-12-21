/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La conversión a unidades ISOBUS (D-244).

   Estas pruebas valen más que las del XML. Un XML mal armado lo rechaza el
   monitor; una dosis mal convertida la ACEPTA y la aplica. */
import { describe, expect, it } from 'vitest';
import { aEnteroIsobus, traducir, TOPE_ISOBUS } from '../src/io/isoxml/ddi';
import { UNIDADES } from '../src/config/unidades';

/** El entero, o el caso si no salió. */
function ent(dosis: number, unidad: string): number | string {
  const r = aEnteroIsobus(dosis, unidad);
  return r.clase === 'ok' ? r.valor : r.clase;
}

describe('de nuestra unidad al entero ISOBUS', () => {
  /* Calculados a mano desde la definición del registro, no desde la tabla del
     código: si la tabla está mal, estos números no la acompañan. */
  it('L/ha: 1 L sobre 1 ha son 100 mm3/m2, y el paso vale 0,01', () => {
    expect(ent(1, 'L/ha')).toBe(10_000);
    expect(ent(100, 'L/ha')).toBe(1_000_000);
  });

  it('kg/ha: 150 kg sobre 1 ha son 15.000 mg/m2, y el paso vale 1', () => {
    expect(ent(150, 'kg/ha')).toBe(15_000);
  });

  it('sem/ha: 300.000 semillas sobre 1 ha son 30 por m2, y el paso vale 0,001', () => {
    expect(ent(300_000, 'sem/ha')).toBe(30_000);
  });

  /* Los pares equivalentes son la prueba más fuerte de las tres: no hace falta
     recalcular nada, solo que dos formas de decir lo mismo den lo mismo. Un
     factor mal puesto en una sola fila de la tabla rompe acá. */
  describe('dos formas de decir la misma dosis dan el mismo entero', () => {
    it('1000 mL/ha es 1 L/ha', () => {
      expect(ent(1000, 'mL/ha')).toBe(ent(1, 'L/ha'));
    });

    it('1000 g/ha es 1 kg/ha', () => {
      expect(ent(1000, 'g/ha')).toBe(ent(1, 'kg/ha'));
    });

    it('1 t/ha es 1000 kg/ha', () => {
      expect(ent(1, 't/ha')).toBe(ent(1000, 'kg/ha'));
    });

    it('80 Ksem/ha es 80.000 sem/ha', () => {
      expect(ent(80, 'Ksem/ha')).toBe(ent(80_000, 'sem/ha'));
    });
  });

  it('el mismo DDI para las unidades que miden lo mismo', () => {
    expect(traducir('L/ha')?.ddi).toBe(traducir('mL/ha')?.ddi);
    expect(traducir('g/ha')?.ddi).toBe(traducir('kg/ha')?.ddi);
    expect(traducir('t/ha')?.ddi).toBe(traducir('kg/ha')?.ddi);
    expect(traducir('sem/ha')?.ddi).toBe(traducir('Ksem/ha')?.ddi);
  });

  it('cada DDI es el del registro oficial', () => {
    expect(traducir('L/ha')?.ddi).toBe(1);
    expect(traducir('kg/ha')?.ddi).toBe(6);
    expect(traducir('sem/ha')?.ddi).toBe(11);
  });
});

describe('lo que no se puede escribir se dice, no se adivina', () => {
  it('sem/m no se traduce: pasarla a espaciamiento es decisión de quien aplica', () => {
    expect(traducir('sem/m')).toBeNull();
    expect(ent(5, 'sem/m')).toBe('sin-traduccion');
  });

  it('una unidad que no existe tampoco', () => {
    expect(ent(1, 'quintales/legua')).toBe('sin-traduccion');
  });

  it('una dosis que no entra en el rango se avisa, no se recorta', () => {
    expect(ent(25_000, 't/ha')).toBe('no-entra');
    expect(ent(TOPE_ISOBUS / 10_000, 'L/ha')).toBe(TOPE_ISOBUS);
  });

  it('una dosis chica que caeria a cero se avisa: el equipo no aplicaria nada ahi', () => {
    expect(ent(2, 'g/ha')).toBe('se-redondea-a-cero');
    expect(ent(0, 'kg/ha')).toBe(0);
  });
});

describe('la tabla no se queda atras de la lista de unidades', () => {
  /* Si alguien agrega una unidad por hectárea a UNIDADES y no la traduce acá, el
     archivo ISO-XML saldría sin esa dosis. Que lo diga una prueba y no el lote. */
  it('toda unidad por hectarea tiene traduccion', () => {
    const sin = UNIDADES.filter((u) => u.por === 'ha' && !traducir(u.id)).map((u) => u.id);
    expect(sin, `sin traducir: ${sin.join(', ')}`).toEqual([]);
  });
});
