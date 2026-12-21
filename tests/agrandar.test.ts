/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Agrandar al ancho de trabajo (D-237).

   La reparación nació de un archivo real de aplicación por manchones: 956
   polígonos, 924 de ellos rectángulos de 4,10 × 4,09 m a 7,96 m de mediana del
   vecino más cercano. No se tocaban, así que unirlos no hacía nada, y borrarlos
   se llevaba 4,34 de 21,34 ha. */
import { describe, expect, it } from 'vitest';
import { agrandarAlAncho } from '../src/engine/limite/recortar';
import { medir, type Mapa } from '../src/engine/mapa';
import type { Registro } from '../src/io/shp';
import { aplicar, opcionesPara } from '../src/engine/reparaciones';

const M = 111320 * Math.cos((-33.3 * Math.PI) / 180);

/** Un cuadrado de `ladoM` metros centrado en (lon, lat). */
function cuadrado(lon: number, lat: number, ladoM: number) {
  const dx = ladoM / 2 / M;
  const dy = ladoM / 2 / 110540;
  return {
    n: 1,
    anillos: [
      [
        [lon - dx, lat - dy],
        [lon - dx, lat + dy],
        [lon + dx, lat + dy],
        [lon + dx, lat - dy],
        [lon - dx, lat - dy],
      ],
    ],
  } as never;
}

/** Manchones sueltos de `ladoM`, separados `pasoM` para que NO se toquen. */
function manchones(cuantos: number, ladoM: number, pasoM: number, dosis: number[]): Mapa {
  const registros: Registro[] = [];
  const ds: number[][] = [];
  for (let i = 0; i < cuantos; i++) {
    registros.push(cuadrado(-66.3 + (i * pasoM) / M, -33.3, ladoM));
    ds.push([dosis[i % dosis.length] as number]);
  }
  return { registros, dosis: ds } as Mapa;
}

describe('agrandar al ancho de trabajo', () => {
  it('el manchón angosto crece hasta el ancho', () => {
    const m = manchones(1, 4, 40, [10]);
    const antes = medir(m);
    const d = medir(agrandarAlAncho(m, 8));
    /* 4x4 pasa a 8x8: cuatro veces. Se mide la RAZÓN y no los metros cuadrados,
       porque el cuadrado se arma en metros proyectados y la superficie se calcula
       sobre el elipsoide: los 16 m² nominales dan 16,07, y clavar ese número
       haría fallar la prueba el día que cambie la latitud del caso. */
    const razon = d.hectareas / antes.hectareas;
    expect(razon).toBeGreaterThan(3.9);
    expect(razon).toBeLessThan(4.1);
  });

  it('el que ya es más ancho no se toca: conserva sus vértices', () => {
    const m = manchones(1, 50, 200, [10]);
    const antes = medir(m);
    const d = medir(agrandarAlAncho(m, 8));
    expect(d.hectareas).toBeCloseTo(antes.hectareas, 6);
    expect(d.vertices).toBe(antes.vertices);
  });

  it('la dosis no se toca: crece la superficie, no el valor', () => {
    const m = manchones(6, 4, 40, [10, 20, 30]);
    const d = agrandarAlAncho(m, 8);
    const clases = medir(d).porProducto[0]?.repartoDosis;
    expect([...(clases?.keys() ?? [])].sort((a, b) => a - b)).toEqual([10, 20, 30]);
  });

  it('crece la superficie y crece el producto: por eso no se aplica sola', () => {
    const m = manchones(6, 4, 40, [10]);
    const a = medir(m);
    const d = medir(agrandarAlAncho(m, 8));
    expect(d.hectareas).toBeGreaterThan(a.hectareas);
    expect(d.porProducto[0]!.producto).toBeGreaterThan(a.porProducto[0]!.producto);
  });

  it('dos manchones de la misma dosis que quedan pisándose se funden en uno', () => {
    /* Separados 6 m y agrandados a 10: se pisan. Misma dosis, así que salen de a uno. */
    const m = manchones(2, 4, 6, [10]);
    expect(medir(m).objetos).toBe(2);
    expect(medir(agrandarAlAncho(m, 10)).objetos).toBe(1);
  });

  it('dos de dosis DISTINTA que se pisan NO se funden: elegir una sería decidir', () => {
    const m = manchones(2, 4, 6, [10, 20]);
    expect(medir(agrandarAlAncho(m, 10)).objetos).toBe(2);
  });

  it('sin ancho de trabajo no hace nada', () => {
    const m = manchones(3, 4, 40, [10]);
    expect(agrandarAlAncho(m, 0)).toBe(m);
  });

  it('un mapa vacío no se cae', () => {
    const m = { registros: [], dosis: [] } as Mapa;
    expect(agrandarAlAncho(m, 8)).toBe(m);
  });

  it('se ofrece en M01, y solo con ancho de trabajo cargado', () => {
    const ids = ['M01'];
    const con = opcionesPara(ids, { anchoDeTrabajo: 8 } as never).map((o) => o.id);
    const sin = opcionesPara(ids, {} as never).map((o) => o.id);
    expect(con).toContain('agrandar-al-ancho');
    expect(sin).not.toContain('agrandar-al-ancho');
  });

  it('aplicar sin ancho tira un error claro y no un undefined', () => {
    const m = manchones(2, 4, 40, [10]);
    expect(() => aplicar('agrandar-al-ancho', m, {} as never)).toThrow(/ancho de trabajo/);
  });
});
