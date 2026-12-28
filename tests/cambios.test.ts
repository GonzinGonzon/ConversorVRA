/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Qué se cae cuando la persona cambia un dato (D-265).

   Una reparación guarda el mapa ya hecho. Si después cambia la columna, el segundo
   producto, el ancho o el límite, ese mapa es de antes: salía con el nombre nuevo y
   las dosis viejas. Y una confirmación vale por el aviso que se leyó, no por el que
   vino a ocupar su lugar. Las dos cosas se resuelven en un solo lugar, `conCambio`,
   por el que pasan todos los cambios. */
import { describe, expect, it } from 'vitest';
import { aplicar, type IdReparacion } from '../src/engine/reparaciones';
import { conCambio } from '../src/app/cambios';
import { registrarDecision } from '../src/app/bitacora-app';
import { revisarCadena } from '../src/engine/bitacora';
import { auditoriaDe, entornoDe, mapaDeTrabajo } from '../src/app/auditoria';
import { estadoDe, respuestaInicial } from '../src/app/limite-app';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { medir } from '../src/engine/mapa';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerEntradas } from '../src/io/leer';
import { leerLimite } from '../src/io/limite/leer-limite';
import { CONFIG } from '../src/config/app';
import type { Producto } from '../src/engine/contexto';
import { limiteShapefile, rect } from './fixtures/limites';

/** Doce cuadrados de 12 m separados, con dos columnas de dosis bien distintas. */
async function estado(extra: Partial<Estado> = {}): Promise<Estado> {
  const s = escribirShapefile(
    Array.from({ length: 12 }, (_, i) => ({
      anillos: [rect(100 + (i % 4) * 100, 100 + Math.floor(i / 4) * 100, 12, 12)],
      atributos: { dosis: i % 2 ? 80 : 120, otra: i % 2 ? 7 : 9 },
    })),
    [
      { nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 },
      { nombre: 'otra', tipo: 'N', largo: 11, decimales: 2 },
    ],
    { prj: WKT_WGS84 },
  );
  const lectura = await leerEntradas(
    [
      { nombre: 'lote.shp', datos: s.shp },
      { nombre: 'lote.shx', datos: s.shx },
      { nombre: 'lote.dbf', datos: s.dbf },
      { nombre: 'lote.prj', datos: s.prj! },
    ],
    { area: CONFIG.areaDeTrabajo },
  );
  const leido = await leerLimite(limiteShapefile([{ anillos: [rect(0, 0, 1000, 1000)] }]), {
    crearDocumento: () => {
      throw new Error('un shapefile no necesita el DOM');
    },
  });
  const limite = estadoDe(leido, respuestaInicial(leido), null);
  return {
    ...ESTADO_INICIAL,
    lectura,
    limite,
    tipo: 'maquina',
    equipo: 'case-ih-pro700',
    anchoDeTrabajo: 24,
    unidad: 'L/ha',
    ...extra,
  };
}

function conReparacion(e: Estado, ...ids: IdReparacion[]): Estado {
  let m = mapaDeTrabajo(e)!;
  let conversion = e.conversion;
  for (const id of ids) {
    const r = aplicar(id, m, entornoDe(e));
    m = r.mapa;
    conversion = r.cambiaUnidad ?? conversion;
  }
  return { ...e, mapa: m, aplicadas: ids, conversion };
}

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

const total = (e: Estado, i = 0) => medir(mapaDeTrabajo(e)!).porProducto[i]?.producto;

describe('una reparación se cae cuando cambia el dato con el que se hizo', () => {
  const casos: [string, IdReparacion, Partial<Estado>][] = [
    ['la columna de dosis', 'agrupar-multiparte', { columna: 'otra' }],
    ['el segundo producto', 'agrupar-multiparte', { producto2: PRODUCTO }],
    ['el equipo', 'agrupar-multiparte', { equipo: 'cuffia-ag9500' }],
    ['el ancho, si agrandó al ancho', 'agrandar-al-ancho', { anchoDeTrabajo: 36 }],
    ['el ancho, si remuestreó', 'remuestrear-mayor', { anchoDeTrabajo: 36 }],
    ['el límite, si recortó contra él', 'recortar-al-limite', { limite: { clase: 'no-cargado' } }],
  ];

  it.each(casos)('%s', async (_, id, cambio) => {
    const antes = conReparacion(await estado(), id);
    const e = conCambio(antes, cambio);
    expect(e.mapa).toBeNull();
    expect(e.aplicadas).toEqual([]);
    expect(e.seCayeron).toBe(true);
    expect(e.caidas?.reparaciones).toEqual([id]);
    // y lo que queda es exactamente el archivo leído con el dato nuevo
    const limpio = { ...(await estado()), ...cambio, lectura: antes.lectura };
    expect(total(e)).toBeCloseTo(total(limpio)!, 6);
  });

  it('lo que no usa el dato que cambió se queda', async () => {
    const e = conReparacion(await estado(), 'agrupar-multiparte');
    for (const cambio of [
      { anchoDeTrabajo: 36 },
      { limite: { clase: 'no-cargado' } as const },
      { totalEsperado: 500 },
      { fueraDeZona: 0 },
      { unidad: 'mL/ha' },
      { pantalla: 'datos' as const },
    ]) {
      const d = conCambio(e, cambio);
      expect(d.aplicadas, JSON.stringify(cambio)).toEqual(['agrupar-multiparte']);
      expect(d.mapa).toBe(e.mapa);
      expect(d.seCayeron).toBe(false);
    }
  });

  it('el segundo producto entra con sus dosis, no en cero', async () => {
    const e = conCambio(conReparacion(await estado(), 'agrupar-multiparte'), { producto2: PRODUCTO });
    expect(total(e, 1)).toBeGreaterThan(0);
    // y tocarle la unidad después no rehace nada: las dosis son las mismas
    const r = conReparacion(e, 'agrupar-multiparte');
    expect(conCambio(r, { producto2: { ...PRODUCTO, unidad: 'g/ha' } }).aplicadas).toEqual(['agrupar-multiparte']);
  });

  it('volver a elegir lo mismo no tira nada', async () => {
    const e = conReparacion(await estado(), 'agrandar-al-ancho');
    expect(conCambio(e, { equipo: e.equipo, anchoDeTrabajo: 24, columna: 'dosis' }).mapa).toBe(e.mapa);
  });

  it('aplicar o deshacer una reparación no pasa por acá: trae su propio mapa', async () => {
    const e = await estado();
    const r = conReparacion(e, 'agrandar-al-ancho');
    const d = conCambio(e, { mapa: r.mapa, aplicadas: r.aplicadas });
    expect(d.aplicadas).toEqual(['agrandar-al-ancho']);
    expect(d.seCayeron).toBe(false);
  });
});

describe('una confirmación vale por el aviso que se leyó', () => {
  const pendientes = (e: Estado) =>
    auditoriaDe(e).hallazgos.filter((h) => h.seConfirma).map((h) => h.id);

  it('cambiar de equipo las borra todas, y los bloqueos salteados también', async () => {
    const e = await estado();
    const c = { ...e, confirmadas: new Set(pendientes(e)), salteados: new Set(['P05']) };
    expect(c.confirmadas.size).toBeGreaterThan(0);
    const d = conCambio(c, { equipo: 'cuffia-ag9500' });
    expect([...d.confirmadas, ...d.salteados]).toEqual([]);
  });

  it('otro dato borra solo las del aviso que cambió', async () => {
    const e = await estado({ totalEsperado: 9000 });
    const ids = pendientes(e);
    expect(ids).toContain('A01');
    expect(ids.length).toBeGreaterThan(1);
    const d = conCambio({ ...e, confirmadas: new Set(ids) }, { totalEsperado: 7000 });
    expect(d.confirmadas.has('A01')).toBe(false);
    expect([...d.confirmadas].sort()).toEqual(ids.filter((x) => x !== 'A01').sort());
  });

  it('moverse por la app no las toca', async () => {
    const e = await estado();
    const c = { ...e, confirmadas: new Set(pendientes(e)) };
    expect(conCambio(c, { pantalla: 'exportar', alcanzado: 6 }).confirmadas).toBe(c.confirmadas);
  });

  it('dos cambios sobre el mismo estado se suman, no se pisan', async () => {
    const e = await estado();
    const con = (id: string) => (v: Estado) => ({ confirmadas: new Set([...v.confirmadas, id]) });
    expect([...conCambio(conCambio(e, con('a')), con('b')).confirmadas]).toEqual(['a', 'b']);
  });
});

describe('la bitácora no pierde una entrada', () => {
  const armar = (e0: Estado) => {
    let e = e0;
    return {
      ver: () => e,
      set: (p: Parameters<typeof conCambio>[1]) => {
        e = conCambio(e, p);
      },
    };
  };
  const d = (sobre: string) => ({ tipo: 'confirmacion' as const, sobre, detalle: sobre });

  it('dos decisiones en el mismo instante quedan las dos, en una cadena sana', async () => {
    const app = armar(await estado({ bitacora: [] }));
    const e = app.ver();
    await Promise.all(['a', 'b', 'c'].map((x) => registrarDecision(e, app.set, d(x))));
    expect(app.ver().bitacora.map((x) => x.sobre)).toEqual(['a', 'b', 'c']);
    expect(await revisarCadena(app.ver().bitacora)).toEqual([]);
  });

  it('y siguen encadenadas las que vienen después', async () => {
    const app = armar(await estado({ bitacora: [] }));
    await registrarDecision(app.ver(), app.set, d('a'));
    await registrarDecision(app.ver(), app.set, d('b'));
    expect(app.ver().bitacora.map((x) => x.sobre)).toEqual(['a', 'b']);
  });

  it('una que llega tarde no se mete en el trabajo que se empezó después', async () => {
    const app = armar(await estado({ bitacora: [] }));
    const tarde = registrarDecision(app.ver(), app.set, d('vieja'));
    app.set({ bitacora: [] });
    await tarde;
    expect(app.ver().bitacora).toEqual([]);
  });
});
