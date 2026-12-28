/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Un registro multiparte son varias figuras con la misma dosis, no un exterior con
   agujeros (D-264).

   La promesa que se fija acá es una sola: juntar los polígonos de igual dosis en un
   registro no cambia lo que hace ninguna reparación. Se prueba comparando cada una
   sobre el mapa suelto y sobre el mismo mapa ya agrupado. Antes se perdían partes
   enteras: 13 ha terminaban en 8 (D-263, P-93). */
import { describe, expect, it } from 'vitest';
import { aplicar, type Entorno, type IdReparacion } from '../src/engine/reparaciones';
import { contarFragmentos } from '../src/engine/limite/recortar';
import { medir, type Dosis, type Mapa } from '../src/engine/mapa';
import { aHectareas } from '../src/io/geometria';
import { areaDelRegistro } from '../src/io/partes';
import { hectareasDe } from '../src/io/a-wgs84';
import type { Anillo, Registro } from '../src/io/shp';

const G = 1 / 111320;
const X0 = -65;
const Y0 = -33;

/** Rectángulo en metros desde el origen, exterior horario como pide el formato. */
const rect = (x: number, y: number, w: number, h: number): Anillo => {
  const k = G / Math.cos((Y0 * Math.PI) / 180);
  const a = X0 + x * k;
  const b = Y0 + y * G;
  const c = X0 + (x + w) * k;
  const d = Y0 + (y + h) * G;
  return [[a, b], [a, d], [c, d], [c, b], [a, b]];
};
const alReves = (a: Anillo): Anillo => [...a].reverse();

const mapa = (zonas: [Anillo[], number][]): Mapa => ({
  registros: zonas.map(([anillos], i): Registro => ({ numero: i + 1, tipo: 5, anillos })),
  dosis: zonas.map(([, d]): Dosis => [d]),
});

/** Dos dosis, seis figuras separadas, dos de ellas chicas y una con un hueco. */
const suelto = (): Mapa =>
  mapa([
    [[rect(0, 0, 200, 200)], 10],
    [[rect(400, 0, 200, 200), alReves(rect(450, 50, 60, 60))], 10],
    [[rect(800, 0, 8, 8)], 10],
    [[rect(0, 400, 200, 100)], 25],
    [[rect(400, 400, 100, 100)], 25],
    [[rect(800, 400, 8, 8)], 25],
  ]);

const ENTORNO: Entorno = {
  perfil: null,
  toleranciaTecnica: 1e-4,
  toleranciaSimplificacion: 1,
  fragmentoMinimoHa: 0.05,
  anchoDeTrabajo: 24,
  lotes: [{ n: 1, exterior: rect(-10, -10, 560, 560), huecos: [], nombre: null }],
  exclusiones: [{ n: 1, exterior: rect(20, 20, 40, 40), huecos: [], nombre: null }],
};

const REPARACIONES: IdReparacion[] = [
  'arreglar-geometria',
  'agrupar-multiparte',
  'simplificar',
  'recortar-al-limite',
  'quitar-sobre-exclusiones',
  'absorber-fragmentos',
  'unir-solapados',
  'agrandar-al-ancho',
  'remuestrear-mayor',
  'remuestrear-menor',
  'remuestrear-dominante',
];

const cifras = (m: Mapa) => {
  const c = medir(m);
  const p = c.porProducto[0]!;
  return { ha: c.hectareas, producto: p.producto, reparto: [...p.repartoDosis].sort((a, b) => a[0] - b[0]) };
};

const seParecen = (a: Mapa, b: Mapa, que: string) => {
  const x = cifras(a);
  const y = cifras(b);
  expect(x.ha, `${que}: hectáreas`).toBeCloseTo(y.ha, 4);
  expect(x.producto, `${que}: producto`).toBeCloseTo(y.producto, 3);
  expect(x.reparto.map((r) => r[0]), `${que}: dosis`).toEqual(y.reparto.map((r) => r[0]));
  x.reparto.forEach((r, i) => expect(r[1], `${que}: ha a ${r[0]}`).toBeCloseTo(y.reparto[i]![1], 4));
};

describe('un registro multiparte se repara igual que sus partes sueltas', () => {
  const agrupado = aplicar('agrupar-multiparte', suelto(), ENTORNO).mapa;

  it('la prueba parte de dos registros con tres figuras cada uno', () => {
    expect(agrupado.registros.length).toBe(2);
    seParecen(agrupado, suelto(), 'agrupar');
  });

  it.each(REPARACIONES)('%s', (id) => {
    seParecen(aplicar(id, agrupado, ENTORNO).mapa, aplicar(id, suelto(), ENTORNO).mapa, id);
  });

  it('también de a dos, una atrás de la otra', () => {
    for (const a of REPARACIONES)
      for (const b of REPARACIONES) {
        if (a === b) continue;
        const paso1 = aplicar(a, agrupado, ENTORNO).mapa;
        const paso1Suelto = aplicar(a, suelto(), ENTORNO).mapa;
        seParecen(aplicar(b, paso1, ENTORNO).mapa, aplicar(b, paso1Suelto, ENTORNO).mapa, `${a} + ${b}`);
      }
  });

  it('y con manchones chicos, que es donde el remuestreo sí trabaja', () => {
    const chicos = mapa(
      Array.from({ length: 36 }, (_, i) => [
        [rect((i % 6) * 14, Math.floor(i / 6) * 14, 5, 5)],
        i % 3 === 0 ? 30 : 12,
      ]),
    );
    const juntos = aplicar('agrupar-multiparte', chicos, ENTORNO).mapa;
    expect(juntos.registros.length).toBe(2);
    for (const id of REPARACIONES)
      seParecen(aplicar(id, juntos, ENTORNO).mapa, aplicar(id, chicos, ENTORNO).mapa, id);
  });

  it('los pedacitos se cuentan por figura y no por registro', () => {
    expect(contarFragmentos(agrupado, 0.05).cuantos).toBe(2);
    expect(contarFragmentos(suelto(), 0.05).cuantos).toBe(2);
  });

  it('ninguna de las que no recortan ni agrandan pierde superficie', () => {
    const antes = medir(agrupado).hectareas;
    for (const id of ['unir-solapados', 'absorber-fragmentos', 'agrupar-multiparte'] as const)
      expect(medir(aplicar(id, agrupado, ENTORNO).mapa).hectareas, id).toBeCloseTo(antes, 3);
  });
});

describe('la superficie no depende del sentido en que se dibujó el contorno', () => {
  const reg = (...anillos: Anillo[]): Registro => ({ numero: 1, tipo: 5, anillos });
  const ha = (r: Registro) => aHectareas(areaDelRegistro(r));

  it('un contorno al revés mide lo mismo que al derecho', () => {
    expect(ha(reg(alReves(rect(0, 0, 200, 200))))).toBeCloseTo(4, 1);
  });

  it('dos partes al revés suman, y no se anulan con una al derecho', () => {
    expect(ha(reg(rect(0, 0, 200, 200), alReves(rect(400, 0, 200, 200))))).toBeCloseTo(8, 1);
  });

  it('un agujero dibujado en el mismo sentido que el exterior igual se resta', () => {
    expect(ha(reg(rect(0, 0, 200, 200), rect(50, 50, 100, 100)))).toBeCloseTo(3, 1);
  });

  it('una isla adentro del agujero vuelve a sumar', () => {
    const r = reg(rect(0, 0, 200, 200), alReves(rect(50, 50, 100, 100)), rect(75, 75, 50, 50));
    expect(ha(r)).toBeCloseTo(3.25, 1);
  });

  it('en un archivo en metros que no se puede convertir, también', () => {
    const cuadrado: Anillo = [[0, 0], [200, 0], [200, 200], [0, 200], [0, 0]];
    const crs = { clase: 'proyectado', nombre: 'x', wkt: 'PROJCS["no existe"]' } as never;
    expect(hectareasDe([reg(cuadrado)], crs)[0]).toBeCloseTo(4, 6);
    expect(hectareasDe([reg(alReves(cuadrado))], crs)[0]).toBeCloseTo(4, 6);
  });
});
