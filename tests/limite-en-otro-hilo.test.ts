/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Medir contra el límite se fue al worker, y mientras tanto no se miente (D-216).

   `medirRelacion` tarda 1,5 s con el archivo real de un cliente. Corriendo en el
   hilo de la pantalla, entrar al paso de Datos la congelaba. Ahora va al mismo
   worker que los solapes.

   Lo que se fija acá es lo que importa de ese cambio: que mientras no está la
   respuesta las reglas digan «todavía no se sabe» con el motivo correcto, y no que
   el límite está bien. */

import { describe, expect, it } from 'vitest';
import { medicionDe, generacionDeMedicion } from '../src/app/limite-medido';
import { REGLAS_LIMITE } from '../src/engine/reglas-limite';
import type { Anillo } from '../src/io/shp';

const cuadrado = (x0: number, y0: number, x1: number, y1: number): Anillo =>
  [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]] as Anillo;
const poli = (n: number, a: Anillo) => ({ n, exterior: a, huecos: [] });
const registro = (numero: number, a: Anillo) => ({ numero, anillos: [a], atributos: {} });

describe('la medición del límite en otro hilo', () => {
  /* En Node no hay `Worker`, así que acá se calcula sincrónico: el valor vuelve
     derecho, sin pasar por «todavía no se sabe». Las pruebas de siempre ven lo
     mismo de siempre. */
  it('sin worker calcula en el momento y no devuelve «calculando»', () => {
    const mapa = {};
    const m = medicionDe(
      mapa,
      [registro(1, cuadrado(0, 0, 0.001, 0.001)) as never],
      [poli(1, cuadrado(0, 0, 0.002, 0.002)) as never],
      [],
      [1],
    );
    expect(m).not.toBe('calculando');
    expect(m).not.toBeNull();
    expect((m as { haDentro: number }).haDentro).toBeGreaterThan(0);
  });

  /* Las exclusiones van por referencia, igual que los lotes: en la app las dos
     salen del estado y no cambian de identidad si nadie las tocó. */
  it('la segunda vez no vuelve a calcular', () => {
    const mapa = {};
    const registros = [registro(1, cuadrado(0, 0, 0.001, 0.001)) as never];
    const lotes = [poli(1, cuadrado(0, 0, 0.002, 0.002)) as never];
    const sin: never[] = [];
    medicionDe(mapa, registros, lotes, sin, [1]);
    const gen = generacionDeMedicion();
    medicionDe(mapa, registros, lotes, sin, [1]);
    expect(generacionDeMedicion()).toBe(gen);
  });

  it('con otros polígonos de límite, sí vuelve a calcular', () => {
    const mapa = {};
    const registros = [registro(1, cuadrado(0, 0, 0.001, 0.001)) as never];
    const sin: never[] = [];
    medicionDe(mapa, registros, [poli(1, cuadrado(0, 0, 0.002, 0.002)) as never], sin, [1]);
    const gen = generacionDeMedicion();
    medicionDe(mapa, registros, [poli(1, cuadrado(0, 0, 0.003, 0.003)) as never], sin, [1]);
    expect(generacionDeMedicion()).toBeGreaterThan(gen);
  });
});

describe('mientras se mide, las reglas del límite no dan por revisado', () => {
  const base = {
    limite: { clase: 'cargado' as const, respuesta: {}, lotes: [{}], exclusiones: [], medida: null },
    superposicionMinima: 0.9,
    salteados: new Set<string>(),
  };

  for (const id of ['L04', 'L05', 'L06', 'L07']) {
    it(`${id} dice cuál de las tres cosas pasó: se está midiendo, falló, o falta contestar`, () => {
      const regla = REGLAS_LIMITE.find((r) => r.id === id)!;
      const midiendo = regla.evaluar({ ...base, midiendoLimite: true } as never);
      const fallo = regla.evaluar({ ...base, midiendoLimite: false } as never);
      const sinContestar = regla.evaluar({
        ...base,
        limite: { ...base.limite, respuesta: null, lotes: [] },
        midiendoLimite: false,
      } as never);
      expect(midiendo.noVerificables?.[0]?.motivo).toBe('limite-midiendose');
      expect(fallo.noVerificables?.[0]?.motivo).toBe('limite-sin-medir');
      expect(sinContestar.noVerificables?.[0]?.motivo).toBe('falta-L02');
    });

    it(`${id} no devuelve ningún hallazgo mientras se mide`, () => {
      const regla = REGLAS_LIMITE.find((r) => r.id === id)!;
      const r = regla.evaluar({ ...base, midiendoLimite: true } as never);
      expect(r.hallazgos ?? []).toHaveLength(0);
    });
  }
});
