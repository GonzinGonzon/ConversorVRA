/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La tarea de aplicación se declara, no se deduce (D-234).

   Antes salía de la unidad, y de la PRIMERA operación de esa unidad. Las dos
   pruebas de abajo sobre `L/ha` y `kg/ha` son las que fallaban con el método
   viejo: fertilizar líquido quedaba anotado como pulverización. */
import { describe, expect, it } from 'vitest';
import { sirveParaLaTarea, unidadesDe } from '../src/config/unidades';
import { REGLAS } from '../src/engine/reglas';
import type { Operacion, Perfil } from '../src/profiles/esquema';
import { PERFILES } from '../src/profiles/cargar';

/** Corre solo P12, con lo justo: la tarea declarada y el perfil. */
function P12(tarea: Operacion, operaciones: Operacion[] | undefined) {
  const regla = REGLAS.find((r) => r.id === 'P12');
  const perfil = { operaciones } as unknown as Perfil;
  return regla?.evaluar({ tarea, perfil } as never);
}

describe('las unidades sirven para TODAS sus tareas, no solo la primera', () => {
  it('L/ha sirve para pulverizar y para fertilizar', () => {
    expect(sirveParaLaTarea('L/ha', 'pulverizacion')).toBe(true);
    expect(sirveParaLaTarea('L/ha', 'fertilizacion')).toBe(true);
    expect(sirveParaLaTarea('L/ha', 'siembra')).toBe(false);
  });

  it('kg/ha sirve para fertilizar y para sembrar', () => {
    expect(sirveParaLaTarea('kg/ha', 'fertilizacion')).toBe(true);
    expect(sirveParaLaTarea('kg/ha', 'siembra')).toBe(true);
  });

  it('el desplegable de fertilización ofrece L/ha, que antes no aparecía', () => {
    expect(unidadesDe('fertilizacion').map((u) => u.id)).toContain('L/ha');
  });

  it('el de siembra ofrece kg/ha, que antes tampoco', () => {
    expect(unidadesDe('siembra').map((u) => u.id)).toContain('kg/ha');
  });

  it('cada tarea ofrece al menos una unidad: un desplegable vacío bloquea el paso', () => {
    for (const op of ['pulverizacion', 'fertilizacion', 'siembra'] as const) {
      expect(unidadesDe(op).length, `${op} se quedó sin unidades`).toBeGreaterThan(0);
    }
  });

  it('una unidad que no existe no sirve para ninguna tarea', () => {
    expect(sirveParaLaTarea('no-existe', 'pulverizacion')).toBe(false);
  });
});

describe('P12: el equipo documenta la tarea', () => {
  it('calla cuando el perfil declara la tarea', () => {
    expect(P12('siembra', ['pulverizacion', 'siembra'])?.hallazgos).toEqual([]);
  });

  it('avisa, y no bloquea, cuando el perfil no la declara', () => {
    const h = P12('siembra', ['pulverizacion'])?.hallazgos?.[0];
    expect(h?.id).toBe('P12');
    expect(h?.sev).toBe('advierte');
    expect(h?.seConfirma).toBe(true);
  });

  it('el perfil que no declara nada queda sin evaluar, no aprobado', () => {
    const r = P12('siembra', undefined);
    expect(r?.hallazgos).toEqual([]);
    expect(r?.noVerificables?.[0]?.campo).toBe('operaciones');
  });

  it('una lista vacía es lo mismo que no declarar', () => {
    expect(P12('siembra', [])?.noVerificables?.[0]?.campo).toBe('operaciones');
  });
});

/* D-235: `operaciones` son las tareas con PRESCRIPCIÓN documentada, no las que la
   máquina sabe hacer. Estos valores salieron de leer los manuales; si alguien los
   amplía sin fuente, la prueba avisa. */
describe('qué tarea documenta cada equipo', () => {
  const ops = (id: string) => PERFILES.find((x) => x.id === id)?.operaciones;

  it('los Agras documentan pulverizar y fertilizar, no sembrar', () => {
    /* El manual nombra «variable rate» una sola vez y es dentro de «Spraying
       Operation». El equipo esparce semilla; la prescripción para eso, no. */
    for (const id of ['dji-agras-t100', 'dji-agras-t70p']) {
      expect(ops(id), id).toEqual(['pulverizacion', 'fertilizacion']);
    }
  });

  it('XAG igual: su VRA nombra plaguicidas y fertilizantes, no semilla', () => {
    expect(ops('xag')).toEqual(['pulverizacion', 'fertilizacion']);
  });

  /* D-239 revisó a D-235. La investigación mostró que las terminales SÍ documentan
     sus tareas, así que ahora las declaran todas, cada una con su fuente. */
  it('las tres terminales que lo documentan declaran las tres tareas', () => {
    for (const id of ['case-ih-pro700', 'muller-touch-800', 'trimble-fmx-tmx2050']) {
      expect(ops(id)?.slice().sort(), id).toEqual(['fertilizacion', 'pulverizacion', 'siembra']);
    }
  });

  it('el Cuffia declara solo siembra: lee sem/m, que es de siembra y de nada más', () => {
    expect(ops('cuffia-ag9500')).toEqual(['siembra']);
  });

  it('ningún perfil quedó sin declarar tareas', () => {
    for (const p of PERFILES) {
      expect(p.operaciones?.length, `${p.id} no declara ninguna tarea`).toBeGreaterThan(0);
    }
  });

  it('todo equipo que declara tareas trae al menos una fuente', () => {
    for (const p of PERFILES.filter((x) => x.operaciones?.length)) {
      expect(p.fuentes.length, `${p.id} declara tareas sin fuente`).toBeGreaterThan(0);
    }
  });
});
