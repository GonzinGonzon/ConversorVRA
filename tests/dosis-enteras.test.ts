/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El equipo que pide la dosis en números enteros (D-268, P-57).

   Hay terminales que quieren «50» y no «50.00». Lo declara el perfil, con fuente;
   sin ese dato todo sale como siempre. Y si alguna dosis tiene decimales de verdad,
   la app no la redondea: la escribe como está y lo avisa. */

import { describe, expect, it } from 'vitest';
import { auditoriaDe } from '../src/app/auditoria';
import type { Estado } from '../src/app/flujo';
import { mapaDeTrabajo } from '../src/app/auditoria';
import { decimalesPara, dosisConDecimales } from '../src/io/decimales';
import { exportar } from '../src/io/exportar';
import { pideEnteros, type Perfil } from '../src/profiles/esquema';
import { crudo } from './fixtures/dbf';
import { trabajo } from './fixtures/estado';
import { rect } from './fixtures/limites';

const perfil = (atributos: Perfil['atributos']): Perfil => ({
  id: 'prueba-enteros',
  version: '0.1.0',
  marca: 'Prueba',
  modelos: ['Enteros'],
  tipo: 'monitor',
  salida: {},
  geometria: {},
  atributos,
  ceroYFueraDeZona: {},
  fuentes: [{ tipo: 'prueba-propia', nombre: 'perfil inventado solo para las pruebas' }],
  verificacion: { estado: 'documentado' },
});
const ENTEROS = perfil({ dosisEntera: true });

const zonas = (dosis: readonly number[], otra?: readonly number[]) =>
  dosis.map((d, i) => ({
    anillos: [rect(i * 400, 0, 300, 300)],
    dosis: d,
    ...(otra ? { otra: otra[i] as number } : {}),
  }));

const con = (p: Perfil, dosis: readonly number[], extra: Partial<Estado> = {}) =>
  trabajo(zonas(dosis), { equipo: p.id, perfilPropio: p, ...extra });

async function sale(e: Estado, p: Perfil, columnas = ['dosis'], conMapaDePrueba = false) {
  const x = await exportar({
    mapa: mapaDeTrabajo(e)!,
    perfil: p,
    fecha: new Date('2026-12-29T12:00:00'),
    nombreOriginal: 'lote',
    columnas,
    conMapaDePrueba,
  });
  return (prueba = false) =>
    x.archivos.find((a) => a.ruta.endsWith('.dbf') && a.ruta.includes('_PRB') === prueba)!.datos;
}

describe('cuántos decimales se escriben', () => {
  it('sin el dato son dos como mínimo, igual que siempre', () => {
    expect(decimalesPara([50, 80])).toBe(2);
  });

  it('si el equipo pide enteros y todas lo son, ninguno', () => {
    expect(decimalesPara([0, 50, 80], true)).toBe(0);
  });

  it('si alguna tiene decimales, los de siempre: no se redondea', () => {
    expect(decimalesPara([50, 80.5], true)).toBe(2);
    expect(decimalesPara([50, 0.125], true)).toBe(decimalesPara([50, 0.125]));
  });

  it('dice cuáles son, sin repetir y sin contar lo que no se iba a escribir', () => {
    // 50,0000001 se escribe 50,00: es el ruido de una cuenta, no un decimal
    expect(dosisConDecimales([80.5, 50.0000001, 80.5, 12.25])).toEqual([12.25, 80.5]);
  });
});

describe('lo que sale en el archivo', () => {
  it('sin el dato, 50 sale 50.00', async () => {
    const p = perfil({});
    expect(crudo((await sale(await con(p, [50, 80]), p))(), 1)).toEqual(['50.00', '80.00']);
  });

  it('con el dato, 50 sale 50, en la prescripción y en el mapa de prueba', async () => {
    const dbf = await sale(await con(ENTEROS, [50, 80]), ENTEROS, ['dosis'], true);
    expect(crudo(dbf(), 1)).toEqual(['50', '80']);
    expect(crudo(dbf(true), 1)).toEqual(['0', '50', '80', '50', '80']);
  });

  it('con una dosis de 80,5 la escribe como está', async () => {
    const dbf = await sale(await con(ENTEROS, [50, 80.5]), ENTEROS, ['dosis'], true);
    expect(crudo(dbf(), 1)).toEqual(['50.00', '80.50']);
    expect(crudo(dbf(true), 1)).toEqual(['0.00', '50.00', '80.50', '50.00', '80.50']);
  });

  it('cada columna decide por separado', async () => {
    const e = await trabajo(zonas([50, 80], [1.5, 2]), {
      equipo: ENTEROS.id,
      perfilPropio: ENTEROS,
      producto2: { ...SEGUNDO },
    });
    const dbf = (await sale(e, ENTEROS, ['dosis', 'otra']))();
    expect(crudo(dbf, 1)).toEqual(['50', '80']);
    expect(crudo(dbf, 2)).toEqual(['1.50', '2.00']);
  });
});

const SEGUNDO = {
  columna: 'otra',
  unidad: 'kg/ha',
  distanciaSurco: null,
  incremento: null,
  clase: 'producto' as const,
  fueraDeZona: 0,
  totalEsperado: null,
  marbeteMinimo: null,
  marbeteMaximo: null,
};

describe('P13 avisa cuando el equipo pide enteros y hay decimales', () => {
  const p13 = (e: Estado) => auditoriaDe(e).hallazgos.filter((h) => h.id.startsWith('P13'));

  it('advierte y se confirma, con las dosis y los polígonos', async () => {
    const [h] = p13(await con(ENTEROS, [50, 80.5, 12.25]));
    expect(h).toMatchObject({ id: 'P13', sev: 'advierte', seConfirma: true, registros: [2, 3] });
    expect(h?.vars).toMatchObject({ n: 2, total: 3, cuales: { n: [12.25, 80.5], mas: false } });
  });

  it('con todas enteras no dice nada', async () => {
    expect(p13(await con(ENTEROS, [50, 80]))).toEqual([]);
  });

  it('sin el dato en el perfil no dice nada, ni figura como no evaluada', async () => {
    const e = await con(perfil({}), [50, 80.5]);
    expect(p13(e)).toEqual([]);
    expect(auditoriaDe(e).noVerificables.some((x) => x.id === 'P13')).toBe(false);
  });

  it('mira el número que se escribe, ya multiplicado por el factor de escala', async () => {
    expect(p13(await con(perfil({ dosisEntera: true, factorEscala: 10 }), [5.5, 8]))).toEqual([]);
    expect(p13(await con(perfil({ dosisEntera: true, factorEscala: 0.1 }), [55, 80]))).toHaveLength(1);
  });

  it('mira también el segundo producto', async () => {
    const e = await trabajo(zonas([50, 80], [1.5, 2]), {
      equipo: ENTEROS.id,
      perfilPropio: ENTEROS,
      producto2: SEGUNDO,
    });
    expect(p13(e).map((h) => h.id)).toEqual(['P13#2']);
  });
});

/* Un equipo puede pedir enteros en fertilizante y no en semilla: 3,85 semillas por metro
   es una dosis normal (D-271). */
describe('declarado solo para una tarea', () => {
  const POR_TAREA = perfil({ dosisEntera: ['fertilizacion'] });
  const ids = (e: Estado) => auditoriaDe(e).hallazgos.map((h) => h.id);

  it('vale para esa tarea y para ninguna otra', () => {
    expect(pideEnteros(POR_TAREA, 'fertilizacion')).toBe(true);
    expect(pideEnteros(POR_TAREA, 'siembra')).toBe(false);
    expect(pideEnteros(POR_TAREA, undefined)).toBe(false);
    expect(pideEnteros(ENTEROS, undefined)).toBe(true);
    expect(pideEnteros(null, 'fertilizacion')).toBe(false);
  });

  it('avisa en esa tarea y no en otra', async () => {
    expect(ids(await con(POR_TAREA, [50, 80.5], { tarea: 'fertilizacion' }))).toContain('P13');
    expect(ids(await con(POR_TAREA, [50, 80.5], { tarea: 'siembra' }))).not.toContain('P13');
  });

  it('del segundo producto no se sabe la tarea: queda sin evaluar', async () => {
    const e = await trabajo(zonas([50, 80], [1.5, 2]), {
      equipo: POR_TAREA.id,
      perfilPropio: POR_TAREA,
      tarea: 'fertilizacion',
      producto2: SEGUNDO,
    });
    expect(ids(e)).not.toContain('P13#2');
    expect(auditoriaDe(e).noVerificables).toContainEqual({ id: 'P13#2', motivo: 'falta-tarea' });
  });
});
