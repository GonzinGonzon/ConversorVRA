/* @vitest-environment happy-dom */
/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lo que un aviso promete tiene que estar en la pantalla a la que manda (D-267). */
import { h, render } from 'preact';
import { describe, expect, it } from 'vitest';
import { auditoriaDe } from '../src/app/auditoria';
import { conCambio, type Cambio } from '../src/app/cambios';
import { Reparaciones } from '../src/app/pantallas/Reparaciones';
import { traductor, type Diccionario } from '../src/i18n/index';
import type { Estado } from '../src/app/flujo';
import { limiteDe, trabajo } from './fixtures/estado';
import { rect } from './fixtures/limites';
import esAR from '../i18n/es-AR.json';

const t = traductor(esAR as unknown as Diccionario);

function pantalla(inicial: Estado) {
  let e = inicial;
  const caja = document.createElement('div');
  const pintar = () =>
    render(h(Reparaciones as never, { e, set, t, idioma: 'es-AR', ir: () => undefined } as never), caja);
  const set = (c: Cambio) => {
    e = conCambio(e, c);
    pintar();
  };
  pintar();
  const tarjeta = (titulo: string) =>
    [...caja.querySelectorAll('ul.opciones > li')].find((x) => x.querySelector('h3')?.textContent === titulo);
  return { e: () => e, caja, tarjeta, titulos: () => [...caja.querySelectorAll('ul.opciones > li h3')].map((x) => x.textContent) };
}

const PRODUCTO_2 = {
  columna: 'otra', unidad: 'kg/ha', distanciaSurco: null, incremento: null, clase: 'producto',
  fueraDeZona: 0, totalEsperado: null, marbeteMinimo: null, marbeteMaximo: null,
} as Estado['producto2'];

describe('las reparaciones que se ofrecen', () => {
  it('un aviso que es solo del segundo producto también tiene las suyas', async () => {
    // zonas chicas: el primero con tres dosis, el segundo con cinco
    const zonas = Array.from({ length: 20 }, (_, i) => ({
      anillos: [rect((i % 5) * 60, Math.floor(i / 5) * 60, 20, 20)],
      dosis: [80, 100, 120][i % 3]!,
      otra: [5, 6, 7, 8, 9][i % 5]!,
    }));
    const e = await trabajo(zonas, { producto2: PRODUCTO_2 });
    const mandan = auditoriaDe(e).hallazgos.filter((x) => x.resolverEn === 'reparaciones').map((x) => x.id);
    expect(mandan).toEqual(['M02#2']);
    expect(pantalla(e).titulos()).toContain(esAR.repClaMayorT);
  });

  it('una zona larga y angosta también se puede agrandar', async () => {
    // 300 m de largo por 10 de ancho, con una pasada de 30
    const e = await trabajo(
      [0, 1, 2, 3].map((i) => ({ anillos: [rect(0, i * 200, 300, 10)], dosis: i % 2 ? 80 : 120 })),
      { anchoDeTrabajo: 30 },
    );
    expect(auditoriaDe(e).hallazgos.find((x) => x.id === 'M01')?.resolverEn).toBe('reparaciones');
    expect(pantalla(e).titulos()).toContain(esAR.repAnchoT);
  });

  it('las astillas que deja el recorte se pueden fundir después de recortar', async () => {
    const zonas = [
      { anillos: [rect(0, 0, 500, 500)], dosis: 80 },
      { anillos: [rect(495, 0, 300, 40)], dosis: 120 },
      { anillos: [rect(0, 495, 300, 300)], dosis: 100 },
    ];
    const p = pantalla(await trabajo(zonas, { limite: await limiteDe([rect(0, 0, 500, 500)]) }));
    const recorte = p.tarjeta(esAR.oRecortarT)!;
    expect(recorte.textContent).toMatch(/Deja astillas de menos de 0,05 ha: \d/);
    [...recorte.querySelectorAll('button')].find((b) => b.textContent === esAR.apply)!.click();
    await new Promise((r) => setTimeout(r, 30));
    expect(p.e().aplicadas).toEqual(['recortar-al-limite']);
    expect(p.titulos()).toContain(esAR.oFragT);
    expect(p.titulos()).not.toContain(esAR.oRecortarT);
  });

  it('una reparación que no corta no habla de astillas', async () => {
    const zonas = Array.from({ length: 20 }, (_, i) => ({
      anillos: [rect((i % 5) * 60, Math.floor(i / 5) * 60, 20, 20)],
      dosis: [80, 90, 100, 110, 120][i % 5]!,
    }));
    const p = pantalla(await trabajo(zonas));
    expect(p.titulos()).toContain(esAR.repClaMayorT);
    expect(p.caja.textContent).not.toMatch(/astillas/);
  });
});
