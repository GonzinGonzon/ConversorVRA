/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La tabla de costo se calcula una vez por mapa (D-217).

   Estaba en un `useMemo` con las dependencias correctas, y aun así recalculaba:
   `useMemo` vive en el componente, y salir de la pantalla lo desmonta. Volver a
   entrar arrancaba con el guardado vacío. Medido con el archivo real de un cliente,
   entrar a Reparaciones trababa el hilo unos 700 ms CADA vez, porque mostrar lo que
   cuesta «recortar al límite» es recortar los 956 registros de verdad.

   Acá no se mide tiempo —eso depende de la máquina y da pruebas que fallan solas—
   sino cuántas veces se hace la cuenta, contando las llamadas a `aplicar`. */

import { describe, expect, it, vi, beforeEach } from 'vitest';

const llamadas = { aplicar: 0 };

vi.mock('../src/engine/reparaciones', async () => {
  const real = await vi.importActual<typeof import('../src/engine/reparaciones')>(
    '../src/engine/reparaciones',
  );
  return {
    ...real,
    aplicar: (...args: Parameters<typeof real.aplicar>) => {
      llamadas.aplicar++;
      return real.aplicar(...args);
    },
  };
});

const { costoDeCadaOpcionParaPruebas } = await import('../src/app/pantallas/Reparaciones');

describe('la tabla de costo sobrevive a salir y volver', () => {
  const mapa = {
    registros: [{ numero: 1, anillos: [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0]]], atributos: {} }],
    dosis: [[1]],
    columnas: ['dosis'],
  } as never;
  const entorno = {
    perfil: null,
    toleranciaTecnica: 0.0001,
    toleranciaSimplificacion: 0.00001,
    fragmentoMinimoHa: 0.05,
  } as never;
  const e = { equipo: 'eq-1', limite: { clase: 'no-cargado' } } as never;

  beforeEach(() => {
    llamadas.aplicar = 0;
  });

  /* Que la PRIMERA vez cuente es la mitad de la prueba: sin eso, un caso donde no
     se ofrece ninguna opción pasaría en vacío, contando 0 contra 0. */
  it('la segunda entrada no vuelve a calcular', () => {
    costoDeCadaOpcionParaPruebas(mapa, ['L05'], entorno, e);
    const primera = llamadas.aplicar;
    expect(primera).toBeGreaterThan(0);
    costoDeCadaOpcionParaPruebas(mapa, ['L05'], entorno, e);
    expect(llamadas.aplicar).toBe(primera);
  });

  it('y devuelve exactamente lo mismo', () => {
    const a = costoDeCadaOpcionParaPruebas(mapa, ['L05'], entorno, e);
    const b = costoDeCadaOpcionParaPruebas(mapa, ['L05'], entorno, e);
    expect(b).toBe(a);
  });

  it('con otros pendientes, sí vuelve a calcular', () => {
    costoDeCadaOpcionParaPruebas(mapa, ['L05'], entorno, e);
    const primera = llamadas.aplicar;
    costoDeCadaOpcionParaPruebas(mapa, ['L05', 'M04'], entorno, e);
    expect(llamadas.aplicar).toBeGreaterThan(primera);
  });

  it('con otro límite, sí vuelve a calcular', () => {
    costoDeCadaOpcionParaPruebas(mapa, ['L05'], entorno, e);
    const guardada = costoDeCadaOpcionParaPruebas(mapa, ['L05'], entorno, e);
    const otro = { equipo: 'eq-1', limite: { clase: 'no-cargado' } } as never;
    expect(costoDeCadaOpcionParaPruebas(mapa, ['L05'], entorno, otro)).not.toBe(guardada);
  });

  it('con otro mapa, sí vuelve a calcular', () => {
    const otroMapa = { ...(mapa as object) } as never;
    const a = costoDeCadaOpcionParaPruebas(mapa, ['L05'], entorno, e);
    expect(costoDeCadaOpcionParaPruebas(otroMapa, ['L05'], entorno, e)).not.toBe(a);
  });
});
