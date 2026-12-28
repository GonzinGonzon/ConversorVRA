/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lo que se lleva al lote es lo que se vio en la pantalla.

   Es la prueba que faltaba: cada reparación, y cada dato que se cambia después de
   repararla, se exporta de verdad y se vuelve a leer con el lector de la app. Si el
   mapa quedó viejo, perdió una parte o salió con la columna equivocada, se ve acá sin
   que haga falta haber pensado en ese caso. */
import { describe, expect, it } from 'vitest';
import { aplicar, opcionesPara, type IdReparacion } from '../src/engine/reparaciones';
import { conCambio } from '../src/app/cambios';
import { contextoCon, entornoDe, mapaDeTrabajo, repartoDe, hectareasActuales } from '../src/app/auditoria';
import { generarSalida } from '../src/app/exportacion';
import { REGLAS } from '../src/engine/reglas';
import { REGLAS_LIMITE } from '../src/engine/reglas-limite';
import { mapaDe, medir, type Cifras } from '../src/engine/mapa';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { CONFIG } from '../src/config/app';
import { traductor, type Diccionario } from '../src/i18n/index';
import type { Estado } from '../src/app/flujo';
import type { Producto } from '../src/engine/contexto';
import { alReves, rect } from './fixtures/limites';
import { limiteDe, trabajo, type Zona } from './fixtures/estado';
import esAR from '../i18n/es-AR.json';

const t = traductor(esAR as unknown as Diccionario);
const AHORA = new Date(2026, 11, 28);

/* Un mapa con de todo: zonas de dos partes, una con hueco, una dibujada al revés, dos
   que se pisan, pedacitos y más dosis que las que acepta un equipo chico. */
const ZONAS: Zona[] = [
  { anillos: [rect(0, 0, 200, 200), rect(600, 0, 120, 120)], dosis: 80, otra: 7 },
  { anillos: [rect(200, 0, 200, 200), alReves(rect(260, 60, 60, 60))], dosis: 120, otra: 9 },
  { anillos: [rect(0, 200, 200, 200)], dosis: 95.5, otra: 8 },
  { anillos: [alReves(rect(200, 200, 200, 200))], dosis: 140, otra: 11 },
  { anillos: [rect(380, 200, 100, 200)], dosis: 60, otra: 6 },
  { anillos: [rect(800, 0, 6, 6)], dosis: 150, otra: 12 },
  { anillos: [rect(850, 0, 8, 8)], dosis: 110, otra: 5 },
  { anillos: [rect(600, 60, 120, 120)], dosis: 80, otra: 7 },
];
const PRODUCTO: Producto = {
  columna: 'otra',
  unidad: 'kg/ha',
  distanciaSurco: null,
  incremento: null,
  clase: 'producto',
  fueraDeZona: null,
  totalEsperado: null,
  marbeteMinimo: null,
  marbeteMaximo: null,
};

async function elLimite(): Promise<Estado['limite']> {
  const l = await limiteDe([rect(-20, -20, 900, 440), alReves(rect(500, 300, 40, 40))]);
  const monte = await limiteDe([rect(620, 20, 40, 40)]);
  if (l.clase !== 'cargado' || monte.clase !== 'cargado') throw new Error('no se cargó el límite');
  return { ...l, exclusiones: monte.lotes };
}
const base = async (extra: Partial<Estado> = {}): Promise<Estado> =>
  trabajo(ZONAS, { anchoDeTrabajo: 24, limite: await elLimite(), ...extra });

function reparado(e: Estado, id: IdReparacion): Estado {
  const r = aplicar(id, mapaDeTrabajo(e)!, entornoDe(e));
  return { ...e, mapa: r.mapa, aplicadas: [...e.aplicadas, id], conversion: r.cambiaUnidad ?? e.conversion };
}

/** Exporta, y vuelve a leer lo que salió. */
async function releer(e: Estado) {
  const s = (await generarSalida(e, t, 'es-AR', AHORA))!;
  const de = `${s.exportacion.base}.`;
  const entradas = s.archivos
    .filter((a) => a.ruta.split('/').at(-1)!.startsWith(de))
    .map((a) => ({ nombre: a.ruta.split('/').at(-1)!, datos: a.datos }));
  const l = await leerEntradas(entradas, { area: CONFIG.areaDeTrabajo });
  const m = mapaDe(l, s.exportacion.columnas.map((c) => resumirColumna(l, c)));
  return { s, l, cifras: medir(m) };
}

/** Las cifras del mapa que se está mostrando. */
const enPantalla = (e: Estado): Cifras => contextoCon(e, mapaDeTrabajo(e)!)!.cifras;

async function loMismo(e: Estado, que: string) {
  const { s, l, cifras } = await releer(e);
  const p = enPantalla(e);
  expect(cifras.hectareas, `${que}: hectáreas`).toBeCloseTo(p.hectareas, 3);
  expect(hectareasActuales(e), `${que}: el cierre`).toBeCloseTo(p.hectareas, 6);
  expect(s.informe.totales.hectareas, `${que}: el informe`).toBeCloseTo(p.hectareas, 3);
  p.porProducto.forEach((x, i) => {
    const y = cifras.porProducto[i]!;
    expect(y.producto, `${que}: producto ${i + 1}`).toBeCloseTo(x.producto, 1);
    expect([...y.repartoDosis.keys()].sort(), `${que}: dosis ${i + 1}`).toEqual([...x.repartoDosis.keys()].sort());
    expect(repartoDe(e, i).reduce((a, r) => a + r.hectareas, 0)).toBeCloseTo(p.hectareas, 3);
  });
  // ningún contorno sale dado vuelta: la superficie de cada objeto es positiva
  expect(l.hectareasPorRegistro.every((h) => h > 0), `${que}: superficies`).toBe(true);
}

const TODAS = opcionesPara(
  [...REGLAS, ...REGLAS_LIMITE].map((r) => r.id),
  {
    anchoDeTrabajo: 24,
    solapesIguales: 1,
    lotes: [{ huecos: [[]] }],
    exclusiones: [{}],
    perfil: { atributos: { minimo: 1 } },
  } as never,
)
  .map((o) => o.id)
  // el rango sale del perfil, y ninguno del catálogo de esta prueba lo declara
  .filter((id) => id !== 'recortar-rango');

describe('lo que sale es lo que se vio', () => {
  it('sin reparar', async () => loMismo(await base(), 'original'));

  it('con dos productos', async () => loMismo(await base({ producto2: PRODUCTO }), 'dos productos'));

  it('hay reparaciones para probar', () => {
    expect(TODAS).toEqual(expect.arrayContaining(['unir-solapados', 'quitar-sobre-exclusiones', 'absorber-fragmentos']));
    expect(TODAS.length).toBeGreaterThanOrEqual(14);
  });

  it.each(TODAS)('después de %s', async (id) => {
    const e = await base({ producto2: PRODUCTO });
    await loMismo(reparado(e, id), id);
  });
});

describe('cambiar un dato después de reparar no deja el mapa viejo', () => {
  /* El tercero dice cuáles de las tres reparaciones de abajo se tienen que caer. */
  type Id = 'agrandar-al-ancho' | 'remuestrear-mayor' | 'recortar-al-limite';
  const LAS_TRES: Id[] = ['agrandar-al-ancho', 'remuestrear-mayor', 'recortar-al-limite'];
  const cambios: [string, () => Promise<Partial<Estado>> | Partial<Estado>, Id[]][] = [
    ['la columna', () => ({ columna: 'otra' }), LAS_TRES],
    ['el segundo producto', () => ({ producto2: PRODUCTO }), LAS_TRES],
    ['el ancho', () => ({ anchoDeTrabajo: 40 }), ['agrandar-al-ancho', 'remuestrear-mayor']],
    ['el equipo', () => ({ equipo: 'cuffia-ag9500' }), LAS_TRES],
    ['la unidad', () => ({ unidad: 'g/ha' }), []],
    ['el límite', async () => ({ limite: await limiteDe([rect(-20, -20, 300, 300)]) }), ['remuestrear-mayor', 'recortar-al-limite']],
    ['sacar el límite', () => ({ limite: { clase: 'no-cargado' } }), ['remuestrear-mayor', 'recortar-al-limite']],
    ['el archivo', async () => ({ lectura: (await trabajo(ZONAS.slice(0, 3))).lectura }), LAS_TRES],
  ];

  it.each(cambios)('%s', async (que, cambio, seCaen) => {
    const e = await base();
    for (const id of LAS_TRES) {
      const c = await cambio();
      const d = conCambio(reparado(e, id), c);
      await loMismo(d, `${id}, después ${que}`);
      expect(d.mapa === null, `${id}, después ${que}: ¿se cayó?`).toBe(seCaen.includes(id));
      // y si se cayó, el mapa es el que daría empezar de nuevo
      if (d.mapa === null) {
        const nuevo = enPantalla({ ...e, ...c });
        expect(enPantalla(d).porProducto.map((x) => x.producto)).toEqual(nuevo.porProducto.map((x) => x.producto));
      }
    }
  });
});

describe('con dos productos, los dos están en todos lados', () => {
  it('en el archivo, el informe, el PDF y la hoja', async () => {
    const e = await base({ producto2: { ...PRODUCTO, fueraDeZona: 0 } });
    const { s } = await releer(e);
    expect(s.exportacion.columnas).toHaveLength(2);
    expect(s.informe.totales.porProducto.map((p) => p.columna)).toEqual(['dosis', 'otra']);
    expect(s.informe.totales.porProducto.map((p) => p.columnaEnElArchivo)).toEqual(s.exportacion.columnas);
    expect(s.hoja.productos.map((p) => [p.columna, p.unidad])).toEqual([
      [s.exportacion.columnas[0], 'L/ha'],
      [s.exportacion.columnas[1], 'kg/ha'],
    ]);
  });
});
