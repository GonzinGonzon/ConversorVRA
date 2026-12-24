/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* M01 y M03: las dos reglas que piden un dato a la persona y no al perfil.

   D-222: el ancho de trabajo es del implemento y el escalón de dosis es del
   controlador de caudal. Ninguno es propiedad del modelo de monitor —una misma
   pantalla maneja un botalón de 24 metros o uno de 36— así que no pueden salir de
   `data/perfiles`. Los escribe la persona por trabajo, y sin ellos las reglas
   quedan **no evaluadas**, que es distinto de aprobadas (regla 6).

   Lo que estas pruebas fijan, sobre todo, es ese «no evaluada»: una regla que se
   callara al faltarle el dato diría que revisó algo que no revisó. */

import { describe, expect, it } from 'vitest';
import { REGLAS } from '../src/engine/reglas';

const M01 = REGLAS.find((r) => r.id === 'M01')!;
const M03 = REGLAS.find((r) => r.id === 'M03')!;

/** Un rectángulo de a × b metros, en grados cerca del ecuador. */
function rect(a: number, b: number) {
  const dx = a / 111320;
  const dy = b / 110540;
  return [[[0, 0], [0, dy], [dx, dy], [dx, 0], [0, 0]]];
}

const conZonas = (zonas: [number, number][], ancho: number | null) =>
  ({
    anchoDeTrabajo: ancho,
    indiceProducto: 0,
    mapa: {
      registros: zonas.map(([a, b], i) => ({ numero: i + 1, anillos: rect(a, b), atributos: {} })),
      dosis: zonas.map(() => [2]),
    },
  }) as never;

const conDosis = (dosis: number[], paso: number | null) =>
  ({
    unidad: 'L/ha',
    indiceProducto: 0,
    productos: [{ incremento: paso }],
    cifras: { porProducto: [{ repartoDosis: new Map(dosis.map((d) => [d, 1])) }] },
  }) as never;

describe('M01, zonas más angostas que una pasada', () => {
  it('sin ancho queda NO EVALUADA, no aprobada', () => {
    const s = M01.evaluar(conZonas([[5, 400]], null));
    expect(s.hallazgos).toEqual([]);
    expect(s.noVerificables[0]).toMatchObject({ id: 'M01', motivo: 'falta-ancho' });
  });

  it('con un ancho de 0 tampoco se inventa nada', () => {
    expect(M01.evaluar(conZonas([[5, 400]], 0)).noVerificables[0]?.motivo).toBe('falta-ancho');
  });

  /* En una franja larga, 2·área/perímetro da su ancho real: es el caso que importa
     y donde la estimación es exacta. Una franja de 8 m contra un botalón de 24. */
  it('marca una franja más angosta que el botalón', () => {
    const h = M01.evaluar(conZonas([[8, 400]], 24)).hallazgos?.[0];
    expect(h?.sev).toBe('advierte');
    expect(h?.vars).toMatchObject({ n: 1, ancho: { n: 24, u: 'm' } });
    expect(h?.vars?.min).toMatchObject({ u: 'm', d: 1 });
    expect((h?.vars?.min as { n: number }).n).toBeGreaterThan(7);
    expect((h?.vars?.min as { n: number }).n).toBeLessThan(9);
  });

  it('no dice nada cuando todas las zonas son más anchas que la pasada', () => {
    expect(M01.evaluar(conZonas([[200, 400], [300, 300]], 24)).hallazgos).toEqual([]);
  });

  it('cuenta cuántas son y qué parte de la superficie cubren', () => {
    const h = M01.evaluar(conZonas([[8, 400], [8, 400], [200, 400]], 24)).hallazgos?.[0];
    expect(h?.vars?.n).toBe(2);
    expect(h?.vars?.total).toBe(3);
  });

  it('advierte, nunca bloquea', () => {
    expect(M01.evaluar(conZonas([[1, 500]], 36)).hallazgos?.[0]?.sev).toBe('advierte');
  });
});

describe('M03, dosis que el controlador no puede dar', () => {
  it('sin escalón queda NO EVALUADA, no aprobada', () => {
    const s = M03.evaluar(conDosis([1, 2, 3], null));
    expect(s.hallazgos).toEqual([]);
    expect(s.noVerificables[0]).toMatchObject({ id: 'M03', motivo: 'falta-incremento' });
  });

  it('con todas las dosis en un escalón no dice nada', () => {
    expect(M03.evaluar(conDosis([0.5, 1, 1.5, 2], 0.5)).hallazgos).toEqual([]);
  });

  it('marca las que caen entre dos escalones', () => {
    const h = M03.evaluar(conDosis([1, 1.3, 2], 0.5)).hallazgos?.[0];
    expect(h?.sev).toBe('advierte');
    expect(h?.vars).toMatchObject({ n: 1, total: 3, paso: { n: 0.5, u: 'L/ha' } });
    expect((h?.vars?.cuales as { n: number[] }).n).toContain(1.3);
  });

  /* 0,3 / 0,1 no da 3 exacto en coma flotante. Sin tolerancia, esta prueba marcaría
     una dosis que en realidad cae justo en el escalón. */
  it('no marca una dosis que cae justo, aunque la división no sea exacta', () => {
    expect(M03.evaluar(conDosis([0.3], 0.1)).hallazgos).toEqual([]);
    expect(M03.evaluar(conDosis([0.7, 2.1], 0.1)).hallazgos).toEqual([]);
  });

  it('advierte, nunca bloquea', () => {
    expect(M03.evaluar(conDosis([1.07], 0.5)).hallazgos?.[0]?.sev).toBe('advierte');
  });
});
