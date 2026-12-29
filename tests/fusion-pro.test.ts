/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El Fusion Pro, de punta a punta (D-271): la fertilización va en kg/ha y en números
   enteros; la siembra, en semillas por metro, donde los decimales son lo normal. */

import { describe, expect, it } from 'vitest';
import { auditoriaDe, mapaDeTrabajo } from '../src/app/auditoria';
import type { Estado } from '../src/app/flujo';
import { CONFIG } from '../src/config/app';
import { exportar } from '../src/io/exportar';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerEntradas } from '../src/io/leer';
import { perfilPorId } from '../src/profiles/cargar';
import { ESTADO_INICIAL } from '../src/app/flujo';
import { crudo } from './fixtures/dbf';
import { rect } from './fixtures/limites';

const FUSION = perfilPorId('cuffia-fusion-pro')!;

async function con(columna: string, dosis: readonly number[], extra: Partial<Estado>): Promise<Estado> {
  const s = escribirShapefile(
    dosis.map((d, i) => ({ anillos: [rect(i * 400, 0, 300, 300)], atributos: { [columna]: d } })),
    [{ nombre: columna, tipo: 'N', largo: 11, decimales: 2 }],
    { prj: WKT_WGS84 },
  );
  const lectura = await leerEntradas(
    [
      { nombre: 'lote.shp', datos: s.shp },
      { nombre: 'lote.shx', datos: s.shx },
      { nombre: 'lote.dbf', datos: s.dbf },
      { nombre: 'lote.prj', datos: s.prj! },
    ],
    { area: CONFIG.areaDeTrabajo },
  );
  return {
    ...ESTADO_INICIAL,
    lectura,
    columna,
    tipo: 'maquina',
    equipo: 'cuffia-fusion-pro',
    clase: 'producto',
    fueraDeZona: 0,
    ...extra,
  };
}

const ferti = (dosis: readonly number[] = [50, 70]) =>
  con('Ferti', dosis, { tarea: 'fertilizacion', unidad: 'kg/ha' });
const siembra = () =>
  con('Densidad', [3.85, 4.2], { tarea: 'siembra', unidad: 'sem/m', distanciaSurco: 52 });

const ids = (e: Estado) => auditoriaDe(e).hallazgos.map((h) => h.id);
const sinEvaluar = (e: Estado) => auditoriaDe(e).noVerificables.map((x) => x.id);

const sale = async (e: Estado) => {
  const x = await exportar({
    mapa: mapaDeTrabajo(e)!,
    perfil: FUSION,
    fecha: new Date('2026-12-29T12:00:00'),
    nombreOriginal: 'lote',
    columnas: [e.columna],
    tarea: e.tarea,
    conMapaDePrueba: true,
  });
  const dbf = (prueba: boolean) =>
    x.archivos.find((a) => a.ruta.endsWith('.dbf') && a.ruta.includes('_PRB') === prueba)!;
  return { receta: dbf(false), prueba: dbf(true) };
};

describe('fertilización en kg/ha', () => {
  it('pasa P09 y P12, que corren las dos, y no avisa P13', async () => {
    const e = await ferti();
    for (const id of ['P09', 'P12', 'P13']) {
      expect(ids(e), id).not.toContain(id);
      expect(sinEvaluar(e), id).not.toContain(id);
    }
  });

  it('sale 50 y 70, en la raíz, con la columna Ferti', async () => {
    const { receta, prueba } = await sale(await ferti());
    expect(receta.ruta).not.toContain('/');
    expect(new TextDecoder().decode(receta.datos.subarray(64, 75))).toBe('Ferti\0\0\0\0\0\0');
    expect(crudo(receta.datos, 1)).toEqual(['50', '70']);
    expect(crudo(prueba.datos, 1)).toEqual(['0', '50', '70', '50', '70']);
  });

  it('P09 corre de verdad: con la unidad de la siembra frena', async () => {
    expect(ids({ ...(await ferti()), unidad: 'sem/m' })).toContain('P09');
  });

  it('una dosis con decimales sí avisa', async () => {
    expect(ids(await ferti([50, 70.5]))).toContain('P13');
  });

  it('el nombre Ferti no frena: el equipo deja elegir la columna', async () => {
    const e = await ferti();
    expect(FUSION.atributos.eligeColumna).toBe(true);
    expect(auditoriaDe(e).hallazgos.filter((h) => h.sev === 'bloquea')).toEqual([]);
  });
});

describe('siembra en semillas por metro', () => {
  it('3,85 sem/m no dispara P13 y pasa P09', async () => {
    const e = await siembra();
    for (const id of ['P09', 'P12', 'P13']) {
      expect(ids(e), id).not.toContain(id);
      expect(sinEvaluar(e), id).not.toContain(id);
    }
  });

  it('sale con sus decimales', async () => {
    expect(crudo((await sale(await siembra())).receta.datos, 1)).toEqual(['3.85', '4.20']);
  });
});

describe('lo que el perfil no afirma', () => {
  it('no arranca verificado y deja escrita la reserva sobre el modelo', () => {
    expect(FUSION.verificacion.estado).toBe('documentado');
    expect(FUSION.fuentes[0]?.nota).toContain('FGS Black');
  });

  it('sin límite de polígonos ni sistema de coordenadas: no hay fuente', () => {
    expect(FUSION.geometria).toEqual({});
  });
});
