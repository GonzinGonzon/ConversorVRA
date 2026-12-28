/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lo que se escribe es lo que había en el mapa (D-264): el sentido de los contornos
   que pide el formato, la dosis con los decimales que necesita y cada producto en su
   columna, aunque los nombres se pisen. */
import { describe, expect, it } from 'vitest';
import { exportar } from '../src/io/exportar';
import { leerEntradas } from '../src/io/leer';
import { areaDelAnillo } from '../src/io/geometria';
import { CONFIG } from '../src/config/app';
import type { Dosis, Mapa } from '../src/engine/mapa';
import type { Anillo } from '../src/io/shp';
import type { Perfil } from '../src/profiles/esquema';
import { rect, alReves } from './fixtures/limites';

const mapa = (zonas: [Anillo[], Dosis][]): Mapa => ({
  registros: zonas.map(([anillos], i) => ({ numero: i + 1, tipo: 5, anillos })),
  dosis: zonas.map(([, d]) => d),
});

async function salida(m: Mapa, columnas: string[], perfil: Perfil | null = null, extra = {}) {
  const e = await exportar({
    mapa: m,
    perfil,
    fecha: new Date('2026-12-28T12:00:00'),
    nombreOriginal: 'lote',
    columnas,
    conMapaDePrueba: false,
    ...extra,
  });
  const leido = await leerEntradas(
    e.archivos
      .filter((a) => a.ruta.split('/').pop()!.replace(/\.\w+$/, '') === e.base)
      .map((a) => ({ nombre: a.ruta.split('/').pop()!, datos: a.datos })),
    { area: CONFIG.areaDeTrabajo },
  );
  return { e, leido };
}

const claves = (e: { ajustes: { clave: string }[] }) => e.ajustes.map((a) => a.clave);
const A = rect(0, 0, 200, 200);
const B = rect(400, 0, 200, 200);

const conColumna = (columnaDosis: string, largoNombre?: number): Perfil => ({
  id: 'prueba',
  version: '0.1.0',
  marca: 'Prueba',
  modelos: ['Salida'],
  tipo: 'monitor',
  salida: { formatos: ['shapefile'], ...(largoNombre ? { largoNombre } : {}) },
  geometria: { crs: 4326 },
  atributos: { columnaDosis },
  ceroYFueraDeZona: {},
  fuentes: [{ tipo: 'prueba-propia', nombre: 'inventado para la prueba' }],
  verificacion: { estado: 'documentado' },
});

describe('el sentido de los contornos', () => {
  const exterior = areaDelAnillo(A) > 0 ? A : alReves(A);

  it('sale como lo pide el formato, y el informe dice cuántos se dieron vuelta', async () => {
    const { e, leido } = await salida(mapa([[[alReves(exterior)], [10]], [[B], [20]]]), ['dosis']);
    for (const r of leido.shp.registros) expect(areaDelAnillo(r.anillos[0]!)).toBeGreaterThan(0);
    expect(claves(e)).toContain('aj.contornos');
  });

  it('con agujeros: el exterior para un lado y el agujero para el otro', async () => {
    const hueco = rect(50, 50, 100, 100);
    const { leido } = await salida(mapa([[[exterior, hueco], [10]]]), ['dosis']);
    const signos = leido.shp.registros[0]!.anillos.map((a) => Math.sign(areaDelAnillo(a)));
    expect(signos).toEqual([1, -1]);
  });

  it('un archivo que ya venía bien no agrega ningún aviso', async () => {
    const { e } = await salida(mapa([[[exterior], [10]]]), ['dosis']);
    expect(claves(e)).not.toContain('aj.contornos');
  });
});

describe('la dosis se escribe con los decimales que necesita', () => {
  it('una dosis chica no se redondea a otra ni a cero', async () => {
    const { leido } = await salida(mapa([[[A], [0.125]], [[B], [0.004]]]), ['dosis']);
    expect(leido.dbf.filas.map((f) => f['dosis'])).toEqual([0.125, 0.004]);
  });

  it('una dosis común sigue saliendo con dos, que es lo que se leyó siempre', async () => {
    const { leido } = await salida(mapa([[[A], [56.25]], [[B], [33.333333]]]), ['dosis']);
    expect(leido.dbf.campos.find((c) => c.nombre === 'dosis')?.decimales).toBe(2);
  });

  it('una dosis grande al lado de una chica entra entera en la columna', async () => {
    const { leido } = await salida(mapa([[[A], [80000]], [[B], [0.0012]]]), ['dosis']);
    expect(leido.dbf.filas.map((f) => f['dosis'])).toEqual([80000, 0.0012]);
  });
});

describe('cada producto en su columna', () => {
  it('si la segunda se llama como la que pide el equipo, no pisa a la primera', async () => {
    const { e, leido } = await salida(mapa([[[A], [10, 99]]]), ['dosis', 'Rate'], conColumna('RATE'));
    const nombres = leido.dbf.campos.map((c) => c.nombre);
    expect(new Set(nombres.map((n) => n.toUpperCase())).size).toBe(3);
    expect(leido.dbf.filas[0]!['RATE']).toBe(10);
    expect(leido.dbf.filas[0]![nombres[2]!]).toBe(99);
    expect(claves(e)).toContain('aj.columnaRepetida');
  });

  it('dos nombres largos que empiezan igual quedan distintos al cortarlos', async () => {
    const { leido } = await salida(mapa([[[A], [10, 99]]]), ['fertilizante_n', 'fertilizante_p']);
    const [, uno, dos] = leido.dbf.campos.map((c) => c.nombre);
    expect(uno).not.toBe(dos);
    expect([leido.dbf.filas[0]![uno!], leido.dbf.filas[0]![dos!]]).toEqual([10, 99]);
  });

  it('una columna de dosis llamada ID no queda pisada por el número de polígono', async () => {
    const { leido } = await salida(mapa([[[A], [75]]]), ['ID']);
    expect(leido.dbf.campos).toHaveLength(2);
    expect(leido.dbf.campos.filter((c) => c.nombre === 'ID')).toHaveLength(1);
    expect(leido.dbf.filas[0]!['ID']).toBe(75);
  });
});

it('con un nombre muy corto, el límite no se llama igual que la prescripción', async () => {
  const lote = { n: 1, exterior: A, huecos: [], nombre: null };
  const { e } = await salida(mapa([[[A], [10]]]), ['dosis'], conColumna('RATE', 8), {
    limite: { lotes: [lote], exclusiones: [] },
  });
  expect(e.baseLimite).not.toBe(e.base);
  expect(e.baseLimite!.length).toBeLessThanOrEqual(8);
});
