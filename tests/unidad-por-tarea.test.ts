/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La unidad que pide el equipo depende de la tarea (D-269, P-43).

   El caso: el AG9500 declara sem/m, que es de siembra, y P09 frenaba con eso una
   fertilización en kg/ha. No declarar una unidad para una tarea no es pedir otra:
   queda sin evaluar, ni aprobada ni bloqueada. */

import { describe, expect, it } from 'vitest';
import { auditoriaDe, entornoDe, haceFaltaElSurco } from '../src/app/auditoria';
import { conCambio } from '../src/app/cambios';
import type { Estado } from '../src/app/flujo';
import { cobertura } from '../src/engine/cobertura';
import { perfilPorId } from '../src/profiles/cargar';
import { datosQueFaltan, unidadDelEquipo, validarPerfil, type Perfil } from '../src/profiles/esquema';
import { trabajo } from './fixtures/estado';
import { rect } from './fixtures/limites';

const perfil = (extra: Partial<Perfil>): Perfil => ({
  id: 'prueba-tarea',
  version: '0.1.0',
  marca: 'Prueba',
  modelos: ['Tarea'],
  tipo: 'monitor',
  salida: {},
  geometria: {},
  atributos: {},
  ceroYFueraDeZona: {},
  fuentes: [{ tipo: 'prueba-propia', nombre: 'perfil inventado solo para las pruebas' }],
  verificacion: { estado: 'documentado' },
  ...extra,
});
const POR_TAREA = perfil({
  operaciones: ['siembra', 'fertilizacion'],
  atributos: { unidadPorTarea: { siembra: 'sem/m', fertilizacion: 'kg/ha' } },
});

const ZONAS = [50, 80].map((dosis, i) => ({ anillos: [rect(i * 400, 0, 300, 300)], dosis }));
const con = (p: Perfil, extra: Partial<Estado>) =>
  trabajo(ZONAS, { equipo: p.id, perfilPropio: p, clase: 'producto', ...extra });
const cuffia = (extra: Partial<Estado>) => trabajo(ZONAS, { equipo: 'cuffia-ag9500', ...extra });

const regla = (e: Estado, id: string) => ({
  sev: auditoriaDe(e).hallazgos.find((h) => h.id === id)?.sev,
  sinEvaluar: auditoriaDe(e).noVerificables.find((x) => x.id === id)?.motivo,
});

describe('qué unidad pide el equipo para cada tarea', () => {
  it('la declarada por tarea', () => {
    expect(unidadDelEquipo(POR_TAREA, 'siembra')).toBe('sem/m');
    expect(unidadDelEquipo(POR_TAREA, 'fertilizacion')).toBe('kg/ha');
    expect(unidadDelEquipo(POR_TAREA, 'pulverizacion')).toBeUndefined();
  });

  it('la unidad única vale para las tareas que el perfil documenta', () => {
    const c = perfilPorId('cuffia-ag9500')!;
    expect(unidadDelEquipo(c, 'siembra')).toBe('sem/m');
    expect(unidadDelEquipo(c, 'fertilizacion')).toBeUndefined();
  });

  it('y para todas si el perfil no dice qué tareas documenta, como hasta ahora', () => {
    const p = perfil({ atributos: { unidad: 'L/ha' } });
    expect(unidadDelEquipo(p, 'pulverizacion')).toBe('L/ha');
    expect(unidadDelEquipo(p, 'siembra')).toBe('L/ha');
  });

  it('declarar las dos formas a la vez es un perfil mal armado', () => {
    const p = perfil({ atributos: { unidad: 'L/ha', unidadPorTarea: { siembra: 'sem/m' } } });
    expect(validarPerfil(p).map((x) => x.campo)).toContain('atributos.unidadPorTarea');
    expect(validarPerfil(POR_TAREA)).toEqual([]);
  });
});

describe('P09 compara contra la unidad de la tarea', () => {
  it('no frena una fertilización en kg/ha en el AG9500: queda sin evaluar y P12 avisa', async () => {
    const e = await cuffia({ tarea: 'fertilizacion', unidad: 'kg/ha' });
    expect(regla(e, 'P09')).toEqual({ sev: undefined, sinEvaluar: 'sin-dato-de-perfil' });
    expect(regla(e, 'P12').sev).toBe('advierte');
  });

  it('una siembra en kg/ha en el AG9500 sigue frenada', async () => {
    expect(regla(await cuffia({ tarea: 'siembra', unidad: 'kg/ha' }), 'P09').sev).toBe('bloquea');
  });

  it('con la unidad de la tarea pasa, y con la de la otra tarea frena', async () => {
    const e = await con(POR_TAREA, { tarea: 'fertilizacion', unidad: 'kg/ha' });
    expect(regla(e, 'P09')).toEqual({ sev: undefined, sinEvaluar: undefined });
    expect(regla({ ...e, tarea: 'siembra' }, 'P09').sev).toBe('bloquea');
  });

  it('que falte la unidad frena igual, aunque el perfil no declare la tarea', async () => {
    expect(regla(await cuffia({ tarea: 'fertilizacion', unidad: '' }), 'P09').sev).toBe('bloquea');
  });
});

describe('el segundo producto', () => {
  it('queda sin evaluar porque nadie dijo de qué tarea es, aunque el perfil declare las dos', async () => {
    const e = await con(POR_TAREA, {
      tarea: 'siembra',
      unidad: 'sem/m',
      distanciaSurco: 52,
      producto2: {
        columna: 'otra',
        unidad: 'kg/ha',
        distanciaSurco: null,
        incremento: null,
        clase: 'producto',
        fueraDeZona: 0,
        totalEsperado: null,
        marbeteMinimo: null,
        marbeteMaximo: null,
      },
    });
    expect(regla(e, 'P09#2')).toEqual({ sev: undefined, sinEvaluar: 'falta-tarea' });
  });
});

describe('lo que depende de esa unidad también mira la tarea', () => {
  it('la conversión se ofrece solo hacia la unidad de la tarea', async () => {
    const e = await con(POR_TAREA, { tarea: 'fertilizacion', unidad: 't/ha' });
    expect(entornoDe(e).conversion).toMatchObject({ de: 't/ha', a: 'kg/ha' });
    const c = await cuffia({ tarea: 'fertilizacion', unidad: 'kg/ha', distanciaSurco: 52 });
    expect(entornoDe(c).conversion).toBeUndefined();
  });

  it('no pide el distanciamiento para fertilizar porque la siembra vaya en sem/m', async () => {
    expect(haceFaltaElSurco(await cuffia({ tarea: 'fertilizacion', unidad: 'kg/ha' }))).toBe(false);
    expect(haceFaltaElSurco(await cuffia({ tarea: 'siembra', unidad: 'sem/ha' }))).toBe(true);
  });

  it('cambiar de tarea saca la conversión hecha, aunque la unidad quede igual', async () => {
    const e = await con(POR_TAREA, { tarea: 'fertilizacion', unidad: 't/ha' });
    const hecha: Estado = {
      ...e,
      aplicadas: ['convertir-unidad'],
      conversion: { de: 't/ha', a: 'kg/ha', factor: 1000, distanciaSurco: null },
    };
    const d = conCambio(hecha, { tarea: 'siembra' });
    expect(d.aplicadas).toEqual([]);
    expect(d.conversion).toBeNull();
  });

  it('el paso 1 dice que la unidad falta para esa tarea y no para la otra', () => {
    const c = perfilPorId('cuffia-ag9500')!;
    expect(datosQueFaltan(c, 'siembra')).not.toContain('atributos.unidad');
    expect(datosQueFaltan(c, 'fertilizacion')).toContain('atributos.unidad');
    expect(cobertura(c, 'fertilizacion').sinVerificar).toContain('P09');
    expect(cobertura(c, 'siembra').sinVerificar).not.toContain('P09');
    expect(datosQueFaltan(POR_TAREA)).not.toContain('atributos.unidad');
  });
});
