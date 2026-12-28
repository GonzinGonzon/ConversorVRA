/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */
/* Descartar las reparaciones las descarta a todas, también la del límite (D-259).

   «Sacar los huecos del límite» es la única que no vive en el mapa. Al cambiar de
   equipo, de tarea, de modelo o de unidad se borraba el mapa reparado y la lista de
   aplicadas, y el límite quedaba sin los huecos: la reparación seguía puesta, ya no
   figuraba, y no se podía deshacer. Se prueba apretando cada botón, porque el
   descuido estaba repetido en cada uno. */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { h, render } from 'preact';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { conCambio, type Cambiar } from '../src/app/cambios';
import { ESTADO_INICIAL, paraOtroEquipo, type Estado } from '../src/app/flujo';
import { auditoriaDe, entornoDe } from '../src/app/auditoria';
import { estadoDe, limiteCon, respuestaInicial } from '../src/app/limite-app';
import { guardarPerfil, perfilesGuardados } from '../src/app/perfiles-guardados';
import { EquipoPropio } from '../src/app/pantallas/EquipoPropio';
import { Cierre, Datos, Equipo } from '../src/app/pantallas/Pasos';
import { CONFIG } from '../src/config/app';
import { opcionesPara } from '../src/engine/reparaciones';
import { PERFILES } from '../src/profiles/cargar';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerEntradas, type Lectura } from '../src/io/leer';
import { leerLimite } from '../src/io/limite/leer-limite';
import { traductor, type Diccionario } from '../src/i18n/index';
import type { Anillo } from '../src/io/shp';
import esAR from '../i18n/es-AR.json';

const cuadro = (x: number, y: number, l: number): Anillo => [[x, y], [x, y + l], [x + l, y + l], [x + l, y], [x, y]];
const entradas = (anillos: Anillo[], base: string) => {
  const s = escribirShapefile(
    [{ anillos, atributos: { ID: 1, dosis: 6 } }],
    [
      { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
      { nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 },
    ],
    { prj: WKT_WGS84 },
  );
  return (['shp', 'shx', 'dbf', 'prj'] as const).map((k) => ({ nombre: `${base}.${k}`, datos: s[k] as Uint8Array }));
};

let lectura: Lectura;
let entero: Estado['limite'];
let sinHuecos: Estado['limite'];
beforeAll(async () => {
  lectura = await leerEntradas(entradas([cuadro(-65.899, -33.599, 0.001)], 'lote'), { area: CONFIG.areaDeTrabajo });
  const l = await leerLimite(
    entradas([cuadro(-65.9, -33.6, 0.01), [...cuadro(-65.895, -33.595, 0.002)].reverse() as Anillo], 'limite'),
    { crearDocumento: () => null as never },
  );
  entero = estadoDe(l, respuestaInicial(l), null);
  sinHuecos = limiteCon(entero, null, true);
});

const EQUIPO = 'trimble-fmx-tmx2050';
const reparado = (extra: Partial<Estado> = {}): Estado => ({
  ...ESTADO_INICIAL,
  lectura,
  tipo: 'maquina',
  equipo: EQUIPO,
  fueraDeZona: 0,
  limite: sinHuecos,
  aplicadas: ['quitar-huecos-del-limite'],
  ...extra,
});
const CONVERTIDO: Partial<Estado> = {
  aplicadas: ['quitar-huecos-del-limite', 'convertir-unidad'],
  conversion: { de: 'L/ha', a: 'mL/ha', factor: 1000 } as Estado['conversion'],
};
const huecos = (e: Estado) => (e.limite.clase === 'cargado' ? e.limite.lotes[0]!.huecos.length : -1);

let caja: HTMLElement | null = null;
afterEach(() => {
  if (caja) render(null, caja);
  caja = null;
  localStorage.clear();
});
function pantalla(componente: unknown, inicial: Estado) {
  let e = inicial;
  const set: Cambiar = (c) => void (e = conCambio(e, c));
  caja = document.createElement('div');
  const props = { e, set, t: traductor(esAR as unknown as Diccionario), idioma: 'es-AR', ir: () => undefined };
  render(h(componente as never, props as never), caja);
  const boton = (texto: string) => {
    const b = [...caja!.querySelectorAll('button')].find((x) => x.textContent?.trim().startsWith(texto));
    if (!b) throw new Error(`no está el botón «${texto}»`);
    b.click();
  };
  return { e: () => e, boton, caja };
}
const descartado = (e: Estado) => {
  expect(e.aplicadas).toEqual([]);
  expect(e.mapa).toBeNull();
  expect(huecos(e)).toBe(1);
  expect(e.limite.clase === 'cargado' && e.limite.sinHuecos).toBe(false);
};

describe('la reparación del límite se va con las demás', () => {
  it('el caso de prueba: reparado no tiene huecos, y sin reparar sí', () => {
    expect(huecos(reparado())).toBe(0);
    expect(huecos({ ...reparado(), limite: entero })).toBe(1);
  });

  it('al elegir otro tipo de equipo', () => {
    const p = pantalla(Equipo, reparado());
    p.boton(esAR.tDrone);
    expect(p.e().tipo).toBe('dron');
    descartado(p.e());
  });

  it('al cambiar qué se va a aplicar', () => {
    const p = pantalla(Equipo, reparado(CONVERTIDO));
    p.boton('Siembra');
    expect(p.e().tarea).toBe('siembra');
    descartado(p.e());
  });

  it('pero no se cae lo que no tiene nada que ver con lo que cambió', () => {
    const p = pantalla(Equipo, reparado());
    p.boton('Fertilización');
    expect(p.e().aplicadas).toEqual(['quitar-huecos-del-limite']);
    expect(huecos(p.e())).toBe(0);
  });

  it('al elegir otro modelo', () => {
    const p = pantalla(Equipo, reparado());
    p.boton('Case IH AFS Pro 700');
    expect(p.e().equipo).not.toBe(EQUIPO);
    descartado(p.e());
  });

  it('al usar un equipo propio guardado', () => {
    guardarPerfil({ ...PERFILES.find((x) => x.id === EQUIPO)!, id: 'propio-1' });
    expect(perfilesGuardados()).toHaveLength(1);
    const p = pantalla(EquipoPropio, reparado());
    p.boton(esAR.propioUsar);
    expect(p.e().equipo).toBe('propio-1');
    descartado(p.e());
  });

  it('al cambiar la unidad con una conversión puesta', () => {
    const p = pantalla(Datos, reparado(CONVERTIDO));
    const s = [...p.caja!.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'mL/ha'))!;
    s.value = 'mL/ha';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    expect(p.e().unidad).toBe('mL/ha');
    expect(p.e().conversion).toBeNull();
    descartado(p.e());
  });

  it('al exportar para otro equipo', async () => {
    const p = pantalla(Cierre, reparado());
    p.boton(esAR.zOtroT);
    await expect.poll(() => p.e().equipo).toBeNull();
    descartado(p.e());
  });

  it('al empezar otro archivo', () => {
    const p = pantalla(Cierre, reparado());
    p.boton(esAR.again);
    expect(p.e().lectura).toBeNull();
    expect(p.e().aplicadas).toEqual([]);
    expect(p.e().mapa).toBeNull();
    // el límite era del lote anterior: se va entero, y no solo lo que se le reparó
    expect(p.e().limite.clase).toBe('no-cargado');
  });
});

describe('y lo que eso arregla', () => {
  it('si el equipo pide el límite sin huecos vuelve a avisar por los huecos, y se los puede volver a sacar', () => {
    // el T100 es el único del catálogo que pide el límite sin huecos
    const antes = reparado({ tipo: 'dron', equipo: 'dji-agras-t100' });
    expect(auditoriaDe(antes).hallazgos.map((x) => x.id)).not.toContain('L08');
    const e: Estado = { ...antes, ...paraOtroEquipo(antes), equipo: 'dji-agras-t100' };
    const ids = auditoriaDe(e).hallazgos.map((x) => x.id);
    expect(ids).toContain('L08');
    expect(opcionesPara(ids, entornoDe(e)).map((o) => o.id)).toContain('quitar-huecos-del-limite');
  });

  it('un límite que nadie tocó queda igual: no hay que volver a medirlo', () => {
    const e = reparado({ limite: entero, aplicadas: ['agrupar-multiparte'] });
    expect({ ...e, ...paraOtroEquipo(e) }.limite).toBe(entero);
  });
});

it('nadie descarta reparaciones por su cuenta: se olvidaría del límite', () => {
  const src = join(__dirname, '../src');
  const sueltos = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .flatMap((f) =>
      readFileSync(join(src, f), 'utf8')
        .split('\n')
        .filter((l) => /aplicadas: \[\]/.test(l))
        .map(() => f.replace(/\\/g, '/')),
    );
  /* El estado inicial y `sinReparaciones`; y deshacer, que rehace el mapa y el
     límite desde el archivo. */
  expect(sueltos.sort()).toEqual([
    'app/flujo.ts',
    'app/flujo.ts',
    'app/pantallas/Reparaciones.tsx',
  ]);
});
