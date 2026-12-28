/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La app entera montada, para las pruebas que miran el cableado y no una función:
   se aprietan los botones de verdad y se abre el .zip que baja. */

import { h, render, type ComponentType } from 'preact';
import { unzipSync } from 'fflate';
import { expect, vi } from 'vitest';
import { CONFIG } from '../../src/config/app';
import esAR from '../../i18n/es-AR.json';

export function montarApp(App: ComponentType) {
  localStorage.clear();
  localStorage.setItem(CONFIG.clavesGuardadas.idioma, 'es-AR');
  const zips: Blob[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
    zips.push(b as Blob);
    return 'blob:prueba';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const caja = document.createElement('div');
  document.body.append(caja);
  render(h(App, {}), caja);

  const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  const boton = (que: string | RegExp) =>
    [...caja.querySelectorAll('button')].find((b) => {
      const s = b.textContent?.trim() ?? '';
      return typeof que === 'string' ? s.startsWith(que) : que.test(s);
    });
  /** El botón, si está y se puede apretar. */
  const buscar = (que: string | RegExp) => {
    const b = boton(que);
    return b && !b.disabled ? b : undefined;
  };
  async function apretar(que: string | RegExp) {
    await expect
      .poll(() => buscar(que) !== undefined, { timeout: 4000, message: `botón ${que}` })
      .toBe(true);
    buscar(que)!.click();
    await pausa();
  }
  async function confirmarTodo() {
    for (let b = buscar(/^Confirmar$/); b; b = buscar(/^Confirmar$/)) {
      b.click();
      await pausa();
    }
  }
  return {
    caja,
    zips,
    pausa,
    boton,
    buscar,
    apretar,
    confirmarTodo,
    texto: () => caja.textContent ?? '',
    casilla: (rotulo: string) =>
      [...caja.querySelectorAll('label')]
        .find((x) => x.textContent?.includes(rotulo))!
        .querySelector('input')!,
    /** Exporta y abre lo que bajó. */
    async exportar(rotulo: string) {
      const antes = zips.length;
      await apretar(rotulo);
      await expect.poll(() => zips.length, { timeout: 8000 }).toBe(antes + 1);
      await pausa(60);
      const datos = new Uint8Array(await zips.at(-1)!.arrayBuffer());
      return { datos, nombres: Object.keys(unzipSync(datos)) };
    },
    /** El camino de siempre, con el lote de muestra, hasta Exportar. */
    async hastaExportar() {
      await apretar(esAR.p3t);
      await apretar(esAR.tMachine);
      await apretar('Case IH AFS Pro 700');
      await apretar('Ver el archivo');
      await apretar('Definir los datos');
      await apretar(/^Cero$/);
      await apretar('Revisar el archivo');
      await confirmarTodo();
      await apretar('Ir a reparaciones');
      await apretar('Ir a exportar');
      await apretar(/^Descargar$/);
    },
    desmontar() {
      render(null, caja);
      caja.remove();
      vi.restoreAllMocks();
    },
  };
}
export type AppMontada = ReturnType<typeof montarApp>;
