/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */
/* Que el ISO-XML salga DE VERDAD por la exportación (D-244).

   Las otras dos pruebas miran la conversión y el XML por separado. Esta mira el
   cable: que el perfil lo pida, que la unidad llegue y que el archivo aparezca
   en la ruta correcta. Es lo que se rompe cuando alguien cambia la firma de
   `exportar` y las pruebas de unidad siguen pasando. */
import { describe, expect, it } from 'vitest';
import { exportar } from '../src/io/exportar';
import { perfilPorId } from '../src/profiles/cargar';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { mapaDe } from '../src/engine/mapa';
import { CONFIG } from '../src/config/app';
import { decirDato } from '../src/i18n/formato';
import type { Mapa } from '../src/engine/mapa';

/* Pocos polígonos a propósito: el formato admite hasta 254 zonas y el lote de
   ejemplo con 40 entra holgado. El caso de los que no entran ya está probado en
   isoxml-escribir. */
async function mapaDeEjemplo(cuantos = 40): Promise<Mapa> {
  const l = await leerEntradas(loteDeEjemplo({ cuantos }), { area: CONFIG.areaDeTrabajo });
  return mapaDe(l, [resumirColumna(l, 'dosis')]);
}

const FECHA = new Date('2026-12-21T12:00:00');

async function correr(extra: Record<string, unknown> = {}) {
  return exportar({
    mapa: await mapaDeEjemplo(),
    perfil: perfilPorId('case-ih-pro700'),
    fecha: FECHA,
    nombreOriginal: 'lote',
    columnas: ['dosis'],
    conMapaDePrueba: false,
    unidad: 'kg/ha',
    tarea: 'fertilizacion',
    ...extra,
  });
}

const taskdata = (e: Awaited<ReturnType<typeof correr>>) =>
  e.archivos.find((a) => a.ruta === 'TASKDATA/TASKDATA.XML');

describe('el ISO-XML sale por la exportacion', () => {
  it('el equipo que lo declara recibe TASKDATA/TASKDATA.XML', async () => {
    const t = taskdata(await correr());
    expect(t, 'no salio el TASKDATA').toBeDefined();
    const xml = new TextDecoder().decode(t!.datos);
    const d = new DOMParser().parseFromString(xml, 'application/xml');
    expect(d.querySelector('parsererror')).toBeNull();
    expect(d.querySelectorAll('TZN').length).toBeGreaterThan(0);
    expect(d.querySelector('PDV')?.getAttribute('A')).toBe('0006');
  });

  it('el shapefile sigue saliendo: el ISO-XML se suma, no reemplaza', async () => {
    const e = await correr();
    expect(e.archivos.some((a) => a.ruta.endsWith('.shp'))).toBe(true);
    expect(taskdata(e)).toBeDefined();
  });

  it('un equipo que no lo declara no lo recibe', async () => {
    const e = await correr({ perfil: perfilPorId('cuffia-ag9500') });
    expect(taskdata(e)).toBeUndefined();
  });

  it('sin unidad no sale, y el informe dice por que', async () => {
    const e = await correr({ unidad: undefined });
    expect(taskdata(e)).toBeUndefined();
    expect(e.ajustes.map(decirDato).join(' ')).toContain('unidad');
  });

  it('con dos productos no sale a medias: lo dice y el shapefile lleva los dos', async () => {
    const e = await correr({ columnas: ['dosis', 'ferti'] });
    expect(taskdata(e)).toBeUndefined();
    expect(e.ajustes.map(decirDato).join(' ')).toContain('dos productos');
    expect(e.archivos.some((a) => a.ruta.endsWith('.shp'))).toBe(true);
  });
});
