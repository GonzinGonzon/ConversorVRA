/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */
/* No se exporta un mapa que todavía no se terminó de revisar (D-261).

   Las superposiciones se buscan en otro hilo y tardan. El botón de avanzar ya
   esperaba (D-210), pero con un segundo archivo en la misma sesión los pasos ya
   están habilitados: por la barra se llegaba a Exportar, y ahí nadie miraba si la
   cuenta seguía. Dos polígonos encimados con dosis distintas, que frenan, salían.

   En las pruebas no hay `Worker` y todo se calcula en el momento. Acá se pone uno
   falso que contesta cuando se le dice, y con lo que se le dice. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pedido, Respuesta } from '../src/engine/limite/geometria.worker';
import type { SolapeGeometrico } from '../src/engine/limite/medir';
import { montarApp, type AppMontada } from './fixtures/app-montada';
import esAR from '../i18n/es-AR.json';

const pedidos: Pedido[] = [];
let alLlegar: (e: { data: Respuesta }) => void = () => undefined;
let alCaerse: () => void = () => undefined;
class HiloFalso {
  addEventListener(que: string, fn: typeof alLlegar) {
    if (que === 'message') alLlegar = fn;
    if (que === 'error') alCaerse = fn as () => void;
  }
  postMessage(p: Pedido) {
    pedidos.push(p);
  }
}
/** El hilo termina todo lo que tenga pendiente. */
const terminar = (pares: SolapeGeometrico[] = []) => {
  for (const p of pedidos.splice(0)) alLlegar({ data: { id: p.id, clase: 'solapes', pares, sinComparar: [] } });
};

describe('exportar mientras se buscan superposiciones', () => {
  let app: AppMontada;
  beforeEach(async () => {
    pedidos.length = 0;
    vi.stubGlobal('Worker', HiloFalso);
    vi.resetModules(); // el hilo se crea una sola vez por módulo
    app = montarApp((await import('../src/app/App')).App);

    // el primer archivo, completo: deja todos los pasos habilitados
    const seguir = setInterval(() => terminar(), 5);
    await app.hastaExportar();
    clearInterval(seguir);
    await app.exportar(esAR.exportBtn);

    // el segundo, con la cuenta sin terminar, y a Exportar por la barra de pasos
    await app.apretar('Conversor de prescripciones');
    await app.apretar(esAR.p3t);
    await expect.poll(() => pedidos.length).toBe(1);
    await app.apretar(/^4\./);
    await app.confirmarTodo();
    await app.apretar(/^6\./);
  });
  afterEach(() => {
    app.desmontar();
    vi.unstubAllGlobals();
  });
  const puertas = () =>
    [...app.caja.querySelectorAll('.puerta')].map((p) => p.getAttribute('data-ok'));

  it('el botón espera, y dice por qué', () => {
    expect(app.boton(esAR.exportBtn)!.disabled).toBe(true);
    expect(app.boton(esAR.exportBtn)!.parentElement!.textContent).toContain(esAR.h7);
    // y no manda a resolver un bloqueo que quizás no existe
    expect(app.texto()).not.toContain(esAR['x.faltaBloqueo']);
  });

  it('no da por resuelto lo que todavía no se sabe', () => {
    expect(puertas()).toEqual(['no', 'no']);
  });

  it('cuando termina y no hay nada, se puede exportar', async () => {
    terminar();
    await expect.poll(() => app.buscar(esAR.exportBtn) !== undefined).toBe(true);
    expect(puertas()).toEqual(['si', 'si']);
    await expect.poll(app.texto).not.toContain(esAR.h7);
    expect((await app.exportar(esAR.exportBtn)).nombres.some((n) => /\.shp$/.test(n))).toBe(true);
  });

  it('si el hilo contesta que falló, no se exporta hasta confirmarlo (D-263)', async () => {
    for (const p of pedidos.splice(0)) alLlegar({ data: { id: p.id, clase: 'falla' } });
    await expect.poll(app.texto).toContain(esAR['x.faltaConfirmar']);
    expect(app.boton(esAR.exportBtn)!.disabled).toBe(true);
    expect(puertas()).toEqual(['si', 'no']);

    await app.apretar(/^4\./);
    expect(app.texto()).toContain(esAR.fG07bT);
    await app.confirmarTodo();
    await app.apretar(/^6\./);
    expect(puertas()).toEqual(['si', 'si']);
    expect((await app.exportar(esAR.exportBtn)).nombres.some((n) => /\.shp$/.test(n))).toBe(true);
  });

  it('si no se pudo con algunos, la advertencia deja verlos en el mapa', async () => {
    for (const p of pedidos.splice(0))
      alLlegar({ data: { id: p.id, clase: 'solapes', pares: [], sinComparar: [0, 1] } });
    await app.apretar(/^4\./);
    await expect.poll(app.texto).toContain(esAR.fG07bT);
    const ficha = [...app.caja.querySelectorAll('.hallazgos > li')].find((li) =>
      li.textContent!.includes(esAR.fG07bT),
    )!;
    expect(ficha.textContent).toContain(esAR.verMapa);
  });

  it('cuando termina y hay dos encimados con dosis distintas, sigue sin poder', async () => {
    terminar([{ i: 0, j: 1, ha: 3 }]);
    await expect.poll(app.texto).toContain(esAR['x.faltaBloqueo']);
    expect(app.boton(esAR.exportBtn)!.disabled).toBe(true);
    expect(puertas()[0]).toBe('no');
  });

  /* El worker se muere con un archivo muy grande. Quedaba «Estamos calculando» para
     siempre: nadie escuchaba que se había caído (D-266). */
  it('si el hilo se cae, la cuenta se hace acá y se puede exportar', async () => {
    alCaerse();
    await expect.poll(() => app.buscar(esAR.exportBtn) !== undefined).toBe(true);
    expect(puertas()).toEqual(['si', 'si']);
    expect((await app.exportar(esAR.exportBtn)).nombres.some((n) => /\.shp$/.test(n))).toBe(true);
    // y no se le vuelve a pedir nada a un hilo que no contesta
    expect(pedidos.length).toBe(1);
  });
});
