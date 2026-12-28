/* @vitest-environment happy-dom */
/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La app entera, con un archivo propio de dos columnas: reparar, volver atrás a cambiar
   un dato, y ver que lo que dice la pantalla y lo que baja sean lo de ahora. */
import { unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/app/App';
import { mapaDe, medir } from '../src/engine/mapa';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { CONFIG } from '../src/config/app';
import { limiteShapefile, rect } from './fixtures/limites';
import { archivosDe, type Zona } from './fixtures/estado';
import { montarApp, type AppMontada } from './fixtures/app-montada';
import esAR from '../i18n/es-AR.json';

let app: AppMontada;
beforeEach(() => {
  app = montarApp(App);
});
afterEach(() => app.desmontar());

const ZONAS: Zona[] = Array.from({ length: 6 }, (_, i) => ({
  anillos: [rect(i * 300, 0, 250, 250)],
  dosis: i % 2 ? 80 : 120,
  otra: i % 2 ? 7 : 9,
}));

async function cargar(donde: HTMLInputElement, entradas: { nombre: string; datos: Uint8Array }[]) {
  const archivos = entradas.map((x) => new File([x.datos as BlobPart], x.nombre));
  Object.defineProperty(donde, 'files', { value: archivos, configurable: true });
  donde.dispatchEvent(new Event('change', { bubbles: true }));
  await app.pausa(60);
}

/** Elige el equipo y carga el archivo; con `limite`, también el límite. */
async function empezar(zonas = ZONAS, limite?: { nombre: string; datos: Uint8Array }[]) {
  await app.apretar(esAR.p1t);
  await app.apretar(esAR.tMachine);
  await app.apretar('Case IH AFS Pro 700');
  await app.apretar(/^(Elegir|Ver) el archivo/);
  const archivos = () => [...app.caja.querySelectorAll<HTMLInputElement>('input[type=file]')];
  await cargar(archivos()[0]!, archivosDe(zonas));
  await expect.poll(() => app.buscar('Definir los datos') !== undefined, { timeout: 4000 }).toBe(true);
  if (limite) {
    await cargar(archivos().at(-1)!, limite);
    await expect.poll(() => app.texto()).toContain('límite');
  }
  await app.apretar('Definir los datos');
  await app.apretar(/^Cero$/);
}
async function hastaReparaciones() {
  await app.apretar('Revisar el archivo');
  await app.confirmarTodo();
  await app.apretar('Ir a reparaciones');
}
async function hastaDescargar() {
  await app.apretar(/^5\./);
  await app.apretar('Ir a exportar');
  await app.apretar(/^Descargar$/);
}
/** Elige una opción en el primer desplegable que la tenga, o en el último con -1. */
const elegir = async (columna: string, cual = 0) => {
  const s = [...app.caja.querySelectorAll('select')]
    .filter((x) => [...x.options].some((o) => o.value === columna))
    .at(cual)!;
  s.value = columna;
  s.dispatchEvent(new Event('change', { bubbles: true }));
  await app.pausa();
};

/** Lo que bajó, vuelto a leer: hectáreas y total por columna. */
async function loQueBajo(datos: Uint8Array) {
  const zip = unzipSync(datos);
  const nombres = Object.keys(zip).filter((n) => /\.(shp|shx|dbf|prj|cpg)$/.test(n) && !/_LIM/i.test(n));
  const l = await leerEntradas(
    nombres.map((n) => ({ nombre: n.split('/').at(-1)!, datos: zip[n]! })),
    { area: CONFIG.areaDeTrabajo },
  );
  const columnas = l.columnasNumericas.map((c) => c.nombre).filter((n) => !/^(ID|NUM_POL)$/i.test(n));
  const m = medir(mapaDe(l, columnas.map((c) => resumirColumna(l, c))));
  const dosis = [...m.porProducto[0]!.repartoDosis.keys()].sort((a, b) => a - b);
  return { columnas, dosis, hectareas: m.hectareas, totales: m.porProducto.map((p) => Math.round(p.producto)) };
}
const TOTAL = { dosis: Math.round(18.75 * 200), otra: Math.round(18.75 * 16) };

describe('cambiar un dato después de reparar', () => {
  /* Zonas de 12 m para un equipo de 24: M01 ofrece agrandarlas. */
  const CHICAS: Zona[] = ZONAS.map((z, i) => ({ ...z, anillos: [rect(i * 300, 0, 12, 12)] }));

  it('saca la reparación, lo avisa, lo anota y exporta las dosis nuevas', async () => {
    await empezar(CHICAS);
    const ancho = app.casilla(esAR.fAncho);
    ancho.value = '24';
    ancho.dispatchEvent(new Event('input', { bubbles: true }));
    await app.pausa();
    await hastaReparaciones();
    await app.apretar(esAR.apply);
    await app.apretar(/^3\./);
    expect(app.texto()).not.toContain(esAR.caidasT);

    await elegir('otra');
    expect(app.texto()).toContain(esAR.caidasT);
    await app.apretar(esAR.caidasOk);
    expect(app.texto()).not.toContain(esAR.caidasT);

    await app.apretar('Revisar el archivo');
    await app.confirmarTodo();
    await hastaDescargar();
    const { datos } = await app.exportar(esAR.exportBtn);
    const x = await loQueBajo(datos);
    const ha = (6 * 144) / 10000;
    expect(x.hectareas).toBeCloseTo(ha, 3);
    expect(x.dosis).toEqual([7, 9]);

    await app.apretar('Ver el cierre');
    expect(app.texto()).toContain(esAR['log.seCayo']);
  });
});

describe('con dos productos', () => {
  it('bajan los dos, y el cierre los nombra', async () => {
    await empezar();
    await app.apretar(esAR.dProd2);
    await elegir('g/ha', -1);
    for (const b of [...app.caja.querySelectorAll('button')].filter((x) => x.textContent?.trim() === 'Cero')) {
      b.click();
      await app.pausa();
    }
    await hastaReparaciones();
    await app.apretar('Ir a exportar');
    await app.apretar(/^Descargar$/);
    const { datos } = await app.exportar(esAR.exportBtn);
    const x = await loQueBajo(datos);
    expect(x.columnas).toHaveLength(2);
    expect(Math.abs(x.totales[0]! - TOTAL.dosis)).toBeLessThan(20);
    expect(Math.abs(x.totales[1]! - TOTAL.otra)).toBeLessThan(5);
    await app.apretar('Ver el cierre');
    expect(app.texto()).toContain(`${esAR.sumProd} · dosis`);
    expect(app.texto()).toContain(`${esAR.sumProd} · otra`);
  });
});

describe('un límite con un problema', () => {
  it('no frena: la prescripción sale sin él y se dice', async () => {
    await empezar(ZONAS, limiteShapefile([{ anillos: [rect(9000, 9000, 500, 500)] }]));
    await hastaReparaciones();
    await app.apretar('Ir a exportar');
    await app.apretar(/^Descargar$/);
    expect(app.texto()).toContain(esAR['x.limiteNoSaleT']);
    const { nombres } = await app.exportar(esAR.exportBtn);
    expect(nombres.filter((n) => n.endsWith('.shp'))).toHaveLength(1);
  });
});

describe('«Empezar otro archivo»', () => {
  it('no arrastra el límite ni el segundo producto', async () => {
    await empezar(ZONAS, limiteShapefile([{ anillos: [rect(-20, -20, 1900, 300)] }]));
    await app.apretar(esAR.dProd2);
    await elegir('g/ha', -1);
    await app.apretar('Revisar el archivo');
    await app.confirmarTodo();
    await app.apretar('Ir a reparaciones');
    await app.apretar('Ir a exportar');
    await app.apretar(/^Descargar$/);
    await app.exportar(esAR.exportBtn);
    await app.apretar('Ver el cierre');
    await app.apretar(esAR.again);
    expect(app.buscar(/^3\./)).toBeUndefined();
    await empezarDeNuevo();
    expect(app.buscar(esAR.dProd2)).toBeDefined();
    await app.apretar(/^2\./);
    expect(app.texto()).not.toContain('limite.shp');
  });

  async function empezarDeNuevo() {
    if (app.buscar(esAR.p1t)) await app.apretar(esAR.p1t);
    await app.apretar(esAR.tMachine);
    await app.apretar('Case IH AFS Pro 700');
    await app.apretar(/^(Elegir|Ver) el archivo/);
    await cargar(app.caja.querySelector<HTMLInputElement>('input[type=file]')!, archivosDe(ZONAS));
    await app.apretar('Definir los datos');
  }
});
