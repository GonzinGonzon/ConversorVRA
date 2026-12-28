/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Cargar otro archivo no puede arrastrar nada del anterior (D-257).

   Con una reparación aplicada, «Cambiar archivo» borraba la lectura y dejaba el mapa
   reparado. La app mostraba el nombre del archivo nuevo y revisaba y exportaba el
   mapa del anterior, sin ningún aviso. Apareció al probar un Gauss-Krüger después de
   un UTM: tenía que bloquearse y no se bloqueó. */

// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest';
import { h, render } from 'preact';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { auditoriaDe, entornoDe, mapaDeTrabajo } from '../src/app/auditoria';
import { conCambio, type Cambiar } from '../src/app/cambios';
import { cargarArchivos, cargarEjemplo } from '../src/app/cargar';
import { estadoDe, limiteCon, respuestaInicial } from '../src/app/limite-app';
import { Archivo } from '../src/app/pantallas/Archivo';
import { traductor, type Diccionario } from '../src/i18n/index';
import esAR from '../i18n/es-AR.json';
import { aplicar } from '../src/engine/reparaciones';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerLimite } from '../src/io/limite/leer-limite';
import type { Anillo } from '../src/io/shp';

const UTM20S =
  'PROJCS["WGS_1984_UTM_Zone_20S",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",10000000.0],PARAMETER["Central_Meridian",-63.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';
const cuadro = (x: number, y: number, l: number): Anillo => [[x, y], [x, y + l], [x + l, y + l], [x + l, y], [x, y]];

const archivos = (anillos: Anillo[], prj: string, base: string): { nombre: string; datos: Uint8Array }[] => {
  const s = escribirShapefile(
    [{ anillos, atributos: { ID: 1, dosis: base === 'primero' ? 6 : 40 } }],
    [
      { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
      { nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 },
    ],
    { prj },
  );
  return (['shp', 'shx', 'dbf', 'prj'] as const).map((k) => ({ nombre: `${base}.${k}`, datos: s[k] as Uint8Array }));
};
const comoFiles = (l: ReturnType<typeof archivos>): File[] =>
  l.map((x) => new File([x.datos as BlobPart], x.nombre));

const PRIMERO = archivos([cuadro(230000, 6278000, 500)], UTM20S, 'primero');
const SEGUNDO = archivos([cuadro(250000, 6290000, 700)], UTM20S, 'segundo');

/** Un trabajo terminado con el primer archivo: reparado, confirmado y exportado. */
async function terminado(): Promise<{ e: () => Estado; set: Cambiar }> {
  let e: Estado = {
    ...ESTADO_INICIAL,
    tipo: 'maquina',
    equipo: 'trimble-fmx-tmx2050',
    fueraDeZona: 0,
  };
  const set: Cambiar = (c) => void (e = conCambio(e, c));
  await cargarArchivos(e, set, comoFiles(PRIMERO));
  set({
    mapa: aplicar('reproyectar', mapaDeTrabajo(e)!, entornoDe(e)).mapa,
    aplicadas: ['reproyectar'],
    conversion: { de: 'L/ha' } as unknown as Estado['conversion'],
    confirmadas: new Set(['C01']),
    salteados: new Set(['G02', 'L05']),
    justificacion: 'lo hablé con el del equipo',
    exportado: true,
    salida: { archivos: [] } as unknown as Estado['salida'],
    entrega: { ok: true } as unknown as Estado['entrega'],
    bitacora: [{ sobre: 'algo' } as unknown as Estado['bitacora'][number]],
  });
  return { e: () => e, set };
}

const nadaDelAnterior = (e: Estado) => {
  expect(e.mapa).toBeNull();
  expect(e.aplicadas).toEqual([]);
  expect(e.conversion).toBeNull();
  expect([...e.confirmadas]).toEqual([]);
  expect([...e.salteados]).toEqual([]);
  expect(e.justificacion).toBe('');
  expect(e.exportado).toBe(false);
  expect(e.salida).toBeNull();
  expect(e.entrega).toBeNull();
};

let caja: HTMLElement | null = null;
afterEach(() => {
  if (caja) render(null, caja);
  caja = null;
});

describe('cargar otro archivo', () => {
  it('«Cambiar archivo» ya limpia, antes de elegir el nuevo', async () => {
    const { e, set } = await terminado();
    caja = document.createElement('div');
    const t = traductor(esAR as unknown as Diccionario);
    render(h(Archivo as never, { e: e(), set, t, idioma: 'es-AR', ir: () => undefined } as never), caja);
    [...caja.querySelectorAll('button')].find((b) => b.textContent === esAR.changeFile)!.click();
    expect(e().lectura).toBeNull();
    nadaDelAnterior(e());
  });

  it('se revisa el nuevo y no el mapa reparado del anterior', async () => {
    const { e, set } = await terminado();
    expect(auditoriaDe(e()).hallazgos.some((h) => h.id === 'G02')).toBe(false);
    await cargarArchivos(e(), set, comoFiles(SEGUNDO));
    expect(e().lectura?.conjunto.base).toBe('segundo');
    expect(mapaDeTrabajo(e())!.dosis).toEqual([[40]]);
    expect(auditoriaDe(e()).hallazgos.find((h) => h.id === 'G02')?.sev).toBe('bloquea');
  });

  it('no queda nada de lo que se decidió o se exportó con el anterior', async () => {
    const { e, set } = await terminado();
    await cargarArchivos(e(), set, comoFiles(SEGUNDO));
    nadaDelAnterior(e());
  });

  it('tampoco si el nuevo no se puede leer', async () => {
    const { e, set } = await terminado();
    await cargarArchivos(e(), set, [new File(['no es un mapa'], 'nota.txt')]);
    expect(e().lectura).toBeNull();
    expect(e().errorArchivo).not.toBeNull();
    nadaDelAnterior(e());
  });

  it('ni al probar con el ejemplo', async () => {
    const { e, set } = await terminado();
    await cargarEjemplo(e(), set);
    expect(e().esEjemplo).toBe(true);
    nadaDelAnterior(e());
  });

  it('el equipo y la bitácora siguen: no son del archivo', async () => {
    const { e, set } = await terminado();
    await cargarArchivos(e(), set, comoFiles(SEGUNDO));
    expect(e().equipo).toBe('trimble-fmx-tmx2050');
    expect(e().bitacora).toHaveLength(1);
  });

  it('el límite sigue, y si una reparación le había sacado los huecos, vuelven', async () => {
    const { e, set } = await terminado();
    const conHueco = archivos(
      [cuadro(-65.9, -33.6, 0.01), [...cuadro(-65.897, -33.597, 0.002)].reverse()],
      WKT_WGS84,
      'limite',
    );
    const l = await leerLimite(conHueco, { crearDocumento: () => null as never });
    const entero = estadoDe(l, respuestaInicial(l), null);
    const sinHuecos = limiteCon(entero, null, true);
    if (entero.clase !== 'cargado' || sinHuecos.clase !== 'cargado') throw new Error('sin límite');
    expect(entero.lotes[0]!.huecos).toHaveLength(1);
    expect(sinHuecos.lotes[0]!.huecos).toHaveLength(0);

    set({ limite: sinHuecos, aplicadas: ['quitar-huecos-del-limite'] });
    await cargarArchivos(e(), set, comoFiles(SEGUNDO));
    const despues = e().limite;
    if (despues.clase !== 'cargado') throw new Error('se perdió el límite');
    expect(despues.sinHuecos).toBe(false);
    expect(despues.lotes[0]!.huecos).toHaveLength(1);
  });
});
