/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */
/* Con la app en inglés no queda nada en castellano ni con el nombre de adentro
   (D-255, regla 10).

   Las pantallas se montan de verdad y se mira el texto que sale. Una prueba sobre
   el diccionario no lo agarraba: los tres idiomas estaban completos y lo que
   salía mal no pasaba por ahí. Eran tres cosas distintas:

   - la leyenda del mapa, escrita a mano en castellano;
   - P12, que mandaba el identificador de la tarea («pulverizacion»);
   - Reparaciones y la bitácora, que mostraban `agrupar-multiparte`. */

import { h, render } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import { Cierre, Revision } from '../src/app/pantallas/Pasos';
import { Reparaciones } from '../src/app/pantallas/Reparaciones';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { registrar, type Entrada } from '../src/engine/bitacora';
import { sobreLegible } from '../src/report/etiquetas';
import { VistaPrevia } from '../src/ui/VistaPrevia';
import { PERFILES } from '../src/profiles/cargar';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerEntradas, type Lectura } from '../src/io/leer';
import { CONFIG } from '../src/config/app';
import { traductor, type Diccionario, type Idioma } from '../src/i18n/index';
import esAR from '../i18n/es-AR.json';
import en from '../i18n/en.json';
import ptBR from '../i18n/pt-BR.json';
import type { Campo } from '../src/io/dbf';
import type { Anillo } from '../src/io/shp';

const DIC: Record<Idioma, Diccionario> = {
  'es-AR': esAR as Diccionario,
  en: en as Diccionario,
  'pt-BR': ptBR as Diccionario,
};

const CAMPOS: Campo[] = [
  { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
  { nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 },
];

const cuadrado = (x: number, y: number, lado: number): Anillo => [
  [x, y],
  [x, y + lado],
  [x + lado, y + lado],
  [x + lado, y],
  [x, y],
];

async function archivo(): Promise<Lectura> {
  const s = escribirShapefile(
    [6, 9, 12].map((d, i) => ({
      anillos: [cuadrado(-66 + i * 0.02, -33.5, 0.01)],
      atributos: { ID: i + 1, dosis: d },
    })),
    CAMPOS,
    { prj: WKT_WGS84 },
  );
  return leerEntradas(
    [
      { nombre: 'lote.shp', datos: s.shp },
      { nombre: 'lote.shx', datos: s.shx },
      { nombre: 'lote.dbf', datos: s.dbf },
      { nombre: 'lote.prj', datos: s.prj as Uint8Array },
    ],
    { area: CONFIG.areaDeTrabajo },
  );
}

const estado = async (extra: Partial<Estado> = {}): Promise<Estado> => ({
  ...ESTADO_INICIAL,
  lectura: await archivo(),
  tipo: 'dron',
  columna: 'dosis',
  unidad: 'L/ha',
  ...extra,
});

let caja: HTMLElement | null = null;
afterEach(() => {
  if (caja) render(null, caja);
  caja = null;
});

/** Monta un componente y devuelve lo que se lee en pantalla. */
function texto(componente: unknown, props: Record<string, unknown>, idioma: Idioma): string {
  caja = document.createElement('div');
  render(
    h(componente as never, {
      set: () => undefined,
      ir: () => undefined,
      t: traductor(DIC[idioma]),
      idioma,
      ...props,
    } as never),
    caja,
  );
  return (caja.textContent ?? '').replace(/\s+/g, ' ');
}

const entrada = async (sobre: string, extra: Partial<Entrada> = {}): Promise<readonly Entrada[]> =>
  registrar([], { modo: 'normal', tipo: 'reparacion-aplicada', sobre, detalle: 'x', ...extra });

describe('la leyenda del mapa', () => {
  const leyenda = async (metodo: 'valores' | 'cuantiles', idioma: Idioma) =>
    texto(
      VistaPrevia,
      { lectura: await archivo(), clases: [1, 2, 3], porDosis: [{ dosis: 6, hectareas: 1 }], unidad: 'L/ha', metodo },
      idioma,
    );

  it('en castellano dice lo mismo que decía', async () => {
    expect(await leyenda('valores', 'es-AR')).toContain('sin mapa de fondo. · un color por valor');
    expect(await leyenda('cuantiles', 'es-AR')).toContain('sin mapa de fondo. · cuantiles, 3 clases');
  });

  it('en inglés y en portugués no queda en castellano', async () => {
    for (const idioma of ['en', 'pt-BR'] as const) {
      expect(await leyenda('valores', idioma)).not.toContain('un color por valor');
      expect(await leyenda('cuantiles', idioma)).not.toContain('cuantiles');
    }
    expect(await leyenda('valores', 'en')).toContain('one color per value');
    expect(await leyenda('cuantiles', 'en')).toContain('quantiles, 3 classes');
  });
});

describe('P12 nombra la tarea en el idioma de la pantalla', () => {
  const soloPulveriza = PERFILES.find((p) => p.operaciones?.join() === 'pulverizacion');

  const revision = async (idioma: Idioma) => {
    expect(soloPulveriza, 'no hay ningún perfil que solo documente pulverización').toBeDefined();
    return texto(
      Revision,
      { e: await estado({ equipo: soloPulveriza!.id, tarea: 'siembra', unidad: 'kg/ha' }) },
      idioma,
    );
  };

  it('en inglés', async () => {
    const x = await revision('en');
    expect(x).toContain('You declared seeding');
    expect(x).toContain('is for: spraying.');
    expect(x).not.toMatch(/pulverizacion|siembra/i);
  });

  it('en portugués', async () => {
    const x = await revision('pt-BR');
    expect(x).toContain('Você declarou semeadura');
    expect(x).toContain('para: pulverização.');
  });

  it('y en castellano, con su acento', async () => {
    const x = await revision('es-AR');
    expect(x).toContain('Declaraste siembra');
    expect(x).toContain('para: pulverización.');
  });
});

describe('una reparación se llama por su nombre', () => {
  it('en la lista de aplicadas', async () => {
    const e = await estado({ aplicadas: ['agrupar-multiparte'] });
    expect(texto(Reparaciones, { e }, 'es-AR')).toContain('Agrupar por dosis (multiparte)');
    const ingles = texto(Reparaciones, { e }, 'en');
    expect(ingles).toContain('Group by rate (multipart)');
    expect(ingles).not.toContain('agrupar-multiparte');
  });

  it('en la bitácora del cierre', async () => {
    const e = await estado({ bitacora: await entrada('agrupar-multiparte') });
    const x = texto(Cierre, { e }, 'en');
    expect(x).toContain('Repair applied · Group by rate (multipart)');
    expect(x).not.toContain('agrupar-multiparte');
  });
});

describe('de qué habla cada entrada de la bitácora', () => {
  const t = traductor(DIC.en);

  it('el sello del equipo y el límite del lote tienen nombre', () => {
    expect(sobreLegible('verificacion', t)).toBe('Equipment not verified');
    expect(sobreLegible('limite', t)).toBe('Field boundary');
  });

  it('el código de una regla queda como está: es el mismo que se ve en Revisión', () => {
    for (const id of ['P12', 'M05#2', 'P04, M04']) expect(sobreLegible(id, t)).toBe(id);
  });

  it('lo que no conoce lo deja tal cual, incluido un nombre heredado de Object', () => {
    for (const id of ['cuffia-ag9500', '—', 'constructor', 'toString']) {
      expect(sobreLegible(id, t)).toBe(id);
    }
  });

  it('no escribe el nombre dos veces cuando el detalle ya lo dice', async () => {
    const e = await estado({
      bitacora: await entrada('agrupar-multiparte', { detalle: 'Group by rate (multipart)' }),
    });
    expect(texto(Cierre, { e }, 'en').split('Group by rate (multipart)').length - 1).toBe(1);
  });
});
