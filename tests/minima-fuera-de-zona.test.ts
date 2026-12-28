/* @vitest-environment happy-dom */
/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* «Mínima» era un 6 escrito en el código, de cuando el único ejemplo era en L/ha: con
   una prescripción de semilla declaraba 6 sem/ha. Ahora es la dosis más baja del mapa,
   se lee en el botón, y si cambia la columna deja de estar declarada (regla 6). */
import { h, render } from 'preact';
import { describe, expect, it } from 'vitest';
import { conCambio, type Cambio } from '../src/app/cambios';
import { Datos } from '../src/app/pantallas/Pasos';
import { cargarLectura } from '../src/app/cargar';
import { traductor, type Diccionario } from '../src/i18n/index';
import type { Estado } from '../src/app/flujo';
import { lecturaDe, trabajo } from './fixtures/estado';
import { rect } from './fixtures/limites';
import esAR from '../i18n/es-AR.json';

const zonas = (dosis: number[], otra: number[]) =>
  dosis.map((d, i) => ({ anillos: [rect(i * 300, 0, 200, 200)], dosis: d, otra: otra[i]! }));

async function pantalla(extra: Partial<Estado> = {}) {
  let e = await trabajo(zonas([0, 60000, 82000, 0], [7, 9, 12, 7]), { tarea: 'siembra', unidad: 'sem/ha', fueraDeZona: null, ...extra });
  const set = (c: Cambio) => void (e = conCambio(e, c));
  const caja = document.createElement('div');
  const props = { e, set, t: traductor(esAR as unknown as Diccionario), idioma: 'es-AR', ir: () => undefined };
  render(h(Datos as never, props as never), caja);
  const boton = [...caja.querySelectorAll('button')].find((b) => b.textContent?.startsWith(esAR.zMin))!;
  return { e: () => e, set, boton, caja };
}

describe('la dosis mínima fuera de zona sale del mapa', () => {
  it('es la más baja que no sea cero, y el botón la dice', async () => {
    const p = await pantalla();
    expect(p.boton.textContent).toBe('Mínima · 60.000 sem/ha');
    // la nota de la columna cuenta las de este archivo: decía siempre «3 valores»
    expect(p.caja.textContent).toContain('3 dosis distintas · 0 filas sin dato');
    p.boton.click();
    expect(p.e().fueraDeZona).toBe(60000);
  });

  it('al elegir otra columna deja de estar declarada, y el cero se queda', async () => {
    const e = await trabajo(zonas([5, 8], [7, 9]), { fueraDeZona: 5 });
    expect(conCambio(e, { columna: 'otra' }).fueraDeZona).toBeNull();
    expect(conCambio({ ...e, fueraDeZona: 0 }, { columna: 'otra' }).fueraDeZona).toBe(0);
    expect(conCambio(e, { totalEsperado: 9 }).fueraDeZona).toBe(5);
  });

  it('la del segundo producto también, cuando cambia SU columna', async () => {
    const e = await trabajo(zonas([5, 8], [7, 9]), {
      producto2: {
        columna: 'otra', unidad: 'kg/ha', distanciaSurco: null, incremento: null, clase: 'producto',
        fueraDeZona: 7, totalEsperado: null, marbeteMinimo: null, marbeteMaximo: null,
      },
    });
    const conColumna = (columna: string) => conCambio(e, { producto2: { ...e.producto2!, columna } });
    expect(conColumna('dosis').producto2!.fueraDeZona).toBeNull();
    expect(conCambio(e, { totalEsperado: 9 }).producto2!.fueraDeZona).toBe(7);
  });

  it('con otro archivo sigue solo si el archivo trae esa dosis', async () => {
    const cargar = async (dosis: number[]) => {
      let e = await trabajo(zonas([5, 8], [7, 9]), { fueraDeZona: 5 });
      const l = await lecturaDe(zonas(dosis, dosis));
      await cargarLectura((c) => void (e = conCambio(e, c)), async () => l);
      return e.fueraDeZona;
    };
    expect(await cargar([5, 9])).toBe(5);
    expect(await cargar([20, 30])).toBeNull();
  });
});
