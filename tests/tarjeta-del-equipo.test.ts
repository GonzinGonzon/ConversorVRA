/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */
/* La tarjeta del equipo del paso 1. Los requisitos salían pegados con puntos en un solo
   renglón alineado a la derecha: con cuatro o cinco no se distinguía dónde terminaba uno. */

import { h, render } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import { ESTADO_INICIAL } from '../src/app/flujo';
import { Equipo } from '../src/app/pantallas/Pasos';
import { selloVisible } from '../src/profiles/verificacion';
import { perfilPorId, PERFILES } from '../src/profiles/cargar';
import { traductor, type Diccionario } from '../src/i18n/index';
import esAR from '../i18n/es-AR.json';
import en from '../i18n/en.json';
import ptBR from '../i18n/pt-BR.json';

const t = traductor(esAR as unknown as Diccionario);
let caja: HTMLElement;
afterEach(() => render(null, caja));

function filaDeRequisitos(id: string): HTMLElement {
  const p = perfilPorId(id)!;
  const e = { ...ESTADO_INICIAL, tipo: p.tipo === 'dron' ? 'dron' : 'maquina', equipo: id };
  caja = document.createElement('div');
  render(h(Equipo as never, { e, set: () => undefined, t, idioma: 'es-AR', ir: () => undefined } as never), caja);
  const fila = [...caja.querySelectorAll('tr')].find((x) => x.querySelector('th')?.textContent === t('sReq'));
  return fila!.querySelector('td')!;
}

describe('los requisitos del equipo', () => {
  it('van uno por renglón, enteros y en orden, en todos los perfiles que traen varios', () => {
    const varios = PERFILES.filter((p) => (p.requisitosExternos?.length ?? 0) > 1);
    expect(varios.length).toBeGreaterThan(3);
    for (const p of varios) {
      const renglones = [...filaDeRequisitos(p.id).querySelectorAll('li')].map((x) => x.textContent);
      expect(renglones, p.id).toEqual(p.requisitosExternos);
      render(null, caja);
    }
  });

  it('sin requisitos dice que no hay dato, y no deja una lista vacía', () => {
    const td = filaDeRequisitos('cuffia-ag9500');
    expect(td.textContent).toBe(t('sinDato'));
    expect(td.querySelector('ul')).toBeNull();
  });
});

/* La nota decía que el sello bajaba a «Desactualizado». No baja desde el 30-11-2026: la
   app avisa y lo deja escrito, que es lo que dice la banda de al lado. */
describe('la nota del firmware dice lo que la app hace', () => {
  it('no promete que el sello cambie, en ninguno de los tres idiomas', () => {
    const p = perfilPorId('cuffia-ag9500')!;
    const probado = { ...p, verificacion: { ...p.verificacion, versionProbada: '1.0' } };
    const s = selloVisible(probado, { firmware: '2.0' });
    expect([s.estado, s.otraVersion]).toEqual([p.verificacion.estado, true]);
    for (const d of [esAR, en, ptBR]) expect(d.eFwNote).not.toMatch(/desactualizad|outdated|desatualizad/i);
  });
});
