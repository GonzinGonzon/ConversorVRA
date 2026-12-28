/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */
/* Lo que se entrega es de lo que hay en pantalla (D-260).

   Lo exportado queda guardado para no rehacerlo si la entrega se cancela. El
   problema es que no vencía: se exportaba para un equipo, se elegía otro en el paso
   1, y «Exportar de nuevo» volvía a entregar los archivos del primero.

   Se prueba con la app entera montada, porque el error estaba en el cableado y no en
   una función: se abre el .zip que baja y se mira qué trae. */

import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/app/App';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { alDia, hechaCon, NO_CAMBIAN_LO_EXPORTADO } from '../src/app/salida-vigente';
import { generarSalida, type Salida } from '../src/app/exportacion';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { leerEntradas } from '../src/io/leer';
import { CONFIG } from '../src/config/app';
import { traductor, type Diccionario } from '../src/i18n/index';
import { montarApp, type AppMontada } from './fixtures/app-montada';
import esAR from '../i18n/es-AR.json';
import en from '../i18n/en.json';

const CUANDO = new Date('2026-12-27T12:00:00Z');

describe('exportar de nuevo, con la app entera', () => {
  let app: AppMontada;
  beforeEach(async () => {
    app = montarApp(App);
    await app.hastaExportar();
  });
  afterEach(() => app.desmontar());

  it('al elegir otro equipo en el paso 1 salen los archivos del equipo nuevo', async () => {
    const a = await app.exportar(esAR.exportBtn);
    expect(a.nombres.some((n) => /PRO700\.shp$/.test(n))).toBe(true);

    await app.apretar(/^1\./);
    await app.apretar('Trimble FMX');
    await app.apretar(/^4\./);
    await app.confirmarTodo();
    await app.apretar(/^6\./);
    expect(app.texto()).toContain(esAR['x.vencidaT']);

    const b = await app.exportar(esAR.exportBtn);
    expect(b.nombres.filter((n) => /PRO700/.test(n))).toEqual([]);
    expect(b.nombres.some((n) => /\.shp$/.test(n))).toBe(true);
    expect(app.texto()).not.toContain(esAR['x.vencidaT']);
  });

  it('al pedir el mapa de prueba después de exportar, el mapa sale', async () => {
    const a = await app.exportar(esAR.exportBtn);
    app.casilla(esAR.testPedir).click();
    await app.pausa();
    const b = await app.exportar(esAR.exportBtn);
    expect(b.nombres.length).toBeGreaterThan(a.nombres.length);
  });

  it('si no cambió nada, «Exportar de nuevo» entrega exactamente lo mismo', async () => {
    const a = await app.exportar(esAR.exportBtn);
    // cambiar a dónde va, o darse una vuelta por otros pasos, no cambia los archivos
    await app.apretar(esAR.dUsb);
    await app.apretar(/^2\./);
    await app.apretar(/^6\./);
    expect(app.texto()).not.toContain(esAR['x.vencidaT']);
    const b = await app.exportar(esAR['x.deNuevo']);
    expect(b.datos).toEqual(a.datos);
  });

  it('al cambiar el idioma el informe se rehace: el PDF sale en ese idioma', async () => {
    await app.exportar(esAR.exportBtn);
    const s = app.caja.querySelector('header select') as HTMLSelectElement;
    s.value = 'en';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    await expect.poll(app.texto, { timeout: 4000 }).toContain(en['x.vencidaT']);
    await app.exportar(en.exportBtn);
    expect(app.texto()).not.toContain(en['x.vencidaT']);
  });

  it('un cambio hecho mientras se exporta también cuenta', async () => {
    app.buscar(esAR.exportBtn)!.click();
    app.casilla(esAR.testPedir).click();
    await expect.poll(() => app.zips.length, { timeout: 8000 }).toBe(1);
    await expect.poll(app.texto).toContain(esAR['x.vencidaT']);
    expect(app.buscar(esAR['x.deNuevo'])).toBeUndefined();
    expect(app.buscar(esAR.exportBtn)).toBeDefined();
  });

  it('en el cierre no se ofrece el informe de antes, y se dice por qué', async () => {
    await app.exportar(esAR.exportBtn);
    await app.apretar('Ver el cierre');
    expect(app.buscar(esAR.pdf)).toBeDefined();
    await app.apretar(/^3\./);
    await app.apretar(/^Sin definir$/);
    await app.apretar(/^7\./);
    expect(app.buscar(esAR.pdf)).toBeUndefined();
    expect(app.texto()).toContain(esAR['x.vencidaT']);
  });
});

describe('qué hace vencer lo exportado', () => {
  let e: Estado;
  let salida: Salida;
  const t = traductor(esAR as unknown as Diccionario);
  beforeAll(async () => {
    const base: Estado = {
      ...ESTADO_INICIAL,
      lectura: await leerEntradas(loteDeEjemplo(), { area: CONFIG.areaDeTrabajo }),
      tipo: 'maquina',
      equipo: 'case-ih-pro700',
      fueraDeZona: 0,
    };
    salida = (await generarSalida(base, t, 'es-AR', CUANDO))!;
    e = { ...base, salida, entrega: { clase: 'zip', nombre: 'x.zip', archivos: 1 }, exportado: true };
  });
  const OTRO = {} as never;
  const campos = Object.keys(ESTADO_INICIAL) as (keyof Estado)[];
  const ignorados = NO_CAMBIAN_LO_EXPORTADO as readonly (keyof Estado)[];

  it('sin cambios es el mismo objeto: no se vuelve a auditar', () => {
    expect(alDia(e, 'es-AR')).toBe(e);
    expect(alDia(ESTADO_INICIAL, 'es-AR')).toBe(ESTADO_INICIAL);
  });

  it.each(campos.filter((c) => !ignorados.includes(c)))('%s', (campo) => {
    const v = alDia({ ...e, [campo]: OTRO }, 'es-AR');
    expect([v.salida, v.entrega, v.exportado, v.salidaVencida]).toEqual([null, null, false, true]);
  });

  it('el idioma', () => {
    expect(alDia(e, 'en').salida).toBeNull();
  });

  /* Lo que no la hace vencer tiene que ser verdad que no cambia los archivos: se
     exporta con cada uno cambiado y se comparan las huellas. */
  const DISTINTO: Partial<Estado> = {
    seCayeron: true,
    caidas: { reparaciones: ['simplificar'], salteados: [], confirmadas: [] },
    pantalla: 'datos',
    volverA: 'datos',
    alcanzado: 3,
    esEjemplo: true,
    retomada: true,
    errorArchivo: { mensaje: { clave: 'x.errorT' } } as Estado['errorArchivo'],
    leyendo: true,
    justificacion: 'otra',
    modoExperto: true,
    destino: 'sd',
    exportado: false,
    salida: null,
    entrega: null,
    salidaVencida: true,
  };
  it.each([...ignorados])('no lo hace vencer, y es cierto que no cambia nada: %s', async (campo) => {
    expect(DISTINTO).toHaveProperty(campo);
    const otro = { ...e, [campo]: DISTINTO[campo] };
    expect(otro[campo]).not.toEqual(ESTADO_INICIAL[campo] === DISTINTO[campo] ? e[campo] : ESTADO_INICIAL[campo]);
    const s = (await generarSalida(otro, t, 'es-AR', CUANDO))!;
    expect(s.archivos.map((a) => a.huella)).toEqual(salida.archivos.map((a) => a.huella));
  });

  it('no guarda adentro la salida anterior: no se encadenan', () => {
    expect(Object.keys(hechaCon(e, 'es-AR').estado)).not.toContain('salida');
  });
});
