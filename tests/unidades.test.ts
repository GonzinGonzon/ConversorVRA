/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Las unidades de dosis (pedido de Gon, 30-11-2026: siembra y fertilización).

   Lo que se prueba acá es la aritmética y la lista, no qué unidad acepta cada
   equipo: eso es un dato del perfil y necesita fuente (regla 6 del proyecto). */

import { describe, expect, it } from 'vitest';
import {
  baseDe,
  esPorDistancia,
  factorDelTotal,
  unidadPorId,
  UNIDADES,
} from '../src/config/unidades';

describe('la lista de unidades', () => {
  it('ningún id se repite', () => {
    const ids = UNIDADES.map((u) => u.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  /* La pantalla agrupa por la PRIMERA operación de cada unidad. Si alguna tuviera la
     lista vacía, esa unidad no aparecería en ningún grupo y se perdería del select. */
  it('todas entran en algún grupo de la pantalla', () => {
    for (const u of UNIDADES) {
      expect(u.operaciones.length, `${u.id} no tiene operación`).toBeGreaterThan(0);
      expect(['pulverizacion', 'fertilizacion', 'siembra']).toContain(u.operaciones[0]);
    }
  });

  it('están las de siembra que pidió Gon', () => {
    for (const id of ['sem/ha', 'sem/m', 'Ksem/ha']) {
      expect(unidadPorId(id), `falta ${id}`).not.toBe(null);
    }
  });

  it('el total de cada unidad tiene nombre', () => {
    for (const u of UNIDADES) expect(baseDe(u.id).length).toBeGreaterThan(0);
  });
});

describe('el factor del total', () => {
  it('por hectárea es directo', () => {
    expect(factorDelTotal('L/ha', null)).toBe(1);
    expect(factorDelTotal('kg/ha', null)).toBe(1);
    expect(factorDelTotal('sem/ha', null)).toBe(1);
  });

  it('mil semillas por hectárea son mil semillas', () => {
    expect(factorDelTotal('Ksem/ha', null)).toBe(1000);
  });

  it('por metro de surco, sin distanciamiento no hay total', () => {
    expect(esPorDistancia('sem/m')).toBe(true);
    expect(factorDelTotal('sem/m', null)).toBe(null);
    expect(factorDelTotal('sem/m', 0)).toBe(null);
  });

  /* 10.000 m² dividido 0,52 m son 19.230,77 m de surco por hectárea. Con 6 sem/m,
     115.385 semillas por hectárea, que es el número que sale en una sembradora. */
  it('con 52 cm entre surcos hay 19.230,77 m de surco por hectárea', () => {
    const factor = factorDelTotal('sem/m', 52) as number;
    expect(factor).toBeCloseTo(19230.77, 2);
    expect(6 * factor).toBeCloseTo(115384.6, 1);
  });

  it('a menor distanciamiento, más metros de surco', () => {
    const a = factorDelTotal('sem/m', 35) as number;
    const b = factorDelTotal('sem/m', 70) as number;
    expect(a).toBeCloseTo(b * 2, 6);
  });

  it('una unidad que no está en la lista se trata como por hectárea', () => {
    expect(factorDelTotal('cosa/ha', null)).toBe(1);
    expect(baseDe('cosa/ha')).toBe('');
  });
});
