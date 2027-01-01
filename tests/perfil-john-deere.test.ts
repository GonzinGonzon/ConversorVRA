/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* John Deere: los Gen 4 y G5 por un lado y el GreenStar 3 2630 por otro, porque la carga
   no es la misma (01-01-2027, D-275). Mira qué hace la app con cada dato. */

import { describe, expect, it } from 'vitest';
import { auditoriaDe } from '../src/app/auditoria';
import type { Estado } from '../src/app/flujo';
import { mapaDe } from '../src/engine/mapa';
import { exportar } from '../src/io/exportar';
import { resumirColumna } from '../src/io/leer';
import { nombreDe, perfilPorId } from '../src/profiles/cargar';
import { datosQueFaltan } from '../src/profiles/esquema';
import { lecturaDe, trabajo } from './fixtures/estado';
import { B0, rect } from './fixtures/limites';

const ZONAS = [0, 80].map((dosis, i) => ({ anillos: [rect(i * 400, 0, 300, 300)], dosis }));
const IDS = ['john-deere-gen4', 'john-deere-2630'];
const sev = (e: Estado, id: string) => auditoriaDe(e).hallazgos.find((h) => h.id === id)?.sev;

async function salida(equipo: string) {
  const l = await lecturaDe(ZONAS);
  return exportar({
    mapa: mapaDe(l, [resumirColumna(l, 'dosis')]),
    perfil: perfilPorId(equipo),
    fecha: new Date('2027-01-01T12:00:00'),
    nombreOriginal: 'lote',
    columnas: ['dosis'],
    conMapaDePrueba: false,
    limite: { lotes: [{ n: 1, nombre: 'Lote', exterior: B0(), huecos: [] }], exclusiones: [] },
  });
}

describe.each(IDS)('%s', (id) => {
  it('se ofrece con el nombre que figura en el monitor', () => {
    expect(nombreDe(perfilPorId(id)!)).toBe(
      id === 'john-deere-2630' ? 'John Deere GreenStar 3 2630' : 'John Deere Gen 4 (4600, 4640) / G5',
    );
  });

  it('pone la prescripción en Rx, en la raíz, con todos sus archivos', async () => {
    const rx = (await salida(id)).archivos.map((a) => a.ruta).filter((r) => r.startsWith('Rx/'));
    expect(rx.map((r) => r.slice(r.lastIndexOf('.'))).sort()).toEqual(['.cpg', '.dbf', '.prj', '.shp', '.shx']);
    for (const r of rx) expect(r.split('/')).toHaveLength(2);
  });

  /* En Rx el monitor lo ofrecería como una prescripción más. */
  it('no deja el límite del lote adentro de Rx', async () => {
    const limite = (await salida(id)).archivos.map((a) => a.ruta).filter((r) => /_limite\.shp$/i.test(r));
    expect(limite).toHaveLength(1);
    expect(limite[0]).not.toMatch(/^Rx\//);
  });

  it.each([
    ['siembra', 'sem/ha'],
    ['fertilizacion', 'kg/ha'],
    ['fertilizacion', 'L/ha'],
    ['pulverizacion', 'L/ha'],
  ] as const)('no frena %s en %s: la unidad se elige en el monitor', async (tarea, unidad) => {
    const e = await trabajo(ZONAS, { equipo: id, clase: 'producto', tarea, unidad });
    expect(sev(e, 'P09')).toBeUndefined();
    expect(auditoriaDe(e).hallazgos.filter((h) => h.sev === 'bloquea')).toEqual([]);
  });

  /* La columna se elige en el monitor: la app no puede pedir un nombre fijo. */
  it('pide WGS84 y ningún nombre de columna', async () => {
    const p = perfilPorId(id)!;
    expect([p.geometria.crs, p.atributos.eligeColumna, p.atributos.columnaDosis]).toEqual([4326, true, undefined]);
    const prj = (await salida(id)).archivos.find((a) => /^Rx\/.*\.prj$/.test(a.ruta))!;
    expect(new TextDecoder().decode(prj.datos)).toMatch(/^GEOGCS\["GCS_WGS_1984"/);
  });

  it('dice que el límite no entra como shapefile', () => {
    expect(perfilPorId(id)!.requisitosExternos!.some((r) => r.includes('límite'))).toBe(true);
  });
});

describe('lo que vale para uno y no para el otro', () => {
  it('el cero está documentado en los Gen 4 y G5; en el 2630 no se encontró', () => {
    expect(datosQueFaltan(perfilPorId('john-deere-gen4')!)).toContain('ceroYFueraDeZona');
    expect(perfilPorId('john-deere-gen4')!.ceroYFueraDeZona.aceptaCero).toBe(true);
    expect(perfilPorId('john-deere-2630')!.ceroYFueraDeZona).toEqual({});
  });

  it('solo el 2630 avisa que la siembra no va en miles', () => {
    const miles = (id: string) => perfilPorId(id)!.requisitosExternos!.some((r) => r.includes('miles'));
    expect([miles('john-deere-2630'), miles('john-deere-gen4')]).toEqual([true, false]);
  });
});
