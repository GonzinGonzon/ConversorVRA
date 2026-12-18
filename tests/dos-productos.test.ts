/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Siembra y fertilización en el mismo archivo (M8, D-130).

   Gon: «puede suceder que se haga siembra y fertilización a la vez, por lo que no
   necesariamente están correlacionadas. Es una sola operación, se debería
   verificar todo».

   La geometría es una sola; lo que cambia de un producto al otro es la columna,
   la unidad, la dosis fuera de zona y el total esperado. Acá se prueba que ningún
   número de un producto se mezcle con el del otro. */

import { describe, expect, it } from 'vitest';
import { auditar } from '../src/engine/motor';
import { aplicar } from '../src/engine/reparaciones';
import { claveDosis, delProducto, esTecnica, mapaDe, medir, presupuesto, type Mapa } from '../src/engine/mapa';
import { contextoDe, productosDe } from '../src/app/auditoria';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { exportar } from '../src/io/exportar';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { CONFIG } from '../src/config/app';
import { rect } from './fixtures/limites';
import type { Campo } from '../src/io/dbf';
import type { Producto } from '../src/engine/contexto';
import type { Registro } from '../src/io/shp';

const CAMPOS: Campo[] = [
  { nombre: 'Densidad', tipo: 'N', largo: 9, decimales: 2 },
  { nombre: 'Ferti', tipo: 'N', largo: 9, decimales: 2 },
];

/** Un archivo con DOS columnas de dosis, como los que exporta el Cuffia. */
async function archivoDeDos(
  partes: readonly { x: number; densidad: number; ferti: number }[],
) {
  const e = escribirShapefile(
    partes.map((p) => ({
      anillos: [rect(p.x, 0, 300, 300)],
      atributos: { Densidad: p.densidad, Ferti: p.ferti },
    })),
    CAMPOS,
    { prj: WKT_WGS84 },
  );
  return leerEntradas(
    [
      { nombre: 'p.shp', datos: e.shp },
      { nombre: 'p.shx', datos: e.shx },
      { nombre: 'p.dbf', datos: e.dbf },
      { nombre: 'p.prj', datos: e.prj as Uint8Array },
    ],
    { area: CONFIG.areaDeTrabajo },
  );
}

const SEGUNDO: Producto = {
  columna: 'Ferti',
  unidad: 'kg/ha',
  distanciaSurco: null,
  incremento: null,
  clase: 'producto',
  fueraDeZona: 0,
  totalEsperado: null,
  marbeteMinimo: null,
  marbeteMaximo: null,
};

async function estadoDeDos(
  partes: readonly { x: number; densidad: number; ferti: number }[],
  extra: Partial<Estado> = {},
): Promise<Estado> {
  const lectura = await archivoDeDos(partes);
  return {
    ...ESTADO_INICIAL,
    lectura,
    columna: 'Densidad',
    unidad: 'sem/ha',
    clase: 'producto',
    fueraDeZona: 0,
    producto2: SEGUNDO,
    ...extra,
  };
}

const TRES = [
  { x: 0, densidad: 300000, ferti: 100 },
  { x: 400, densidad: 350000, ferti: 100 },
  { x: 800, densidad: 350000, ferti: 140 },
];

/* ==================== el modelo ==================== */

describe('una operación con dos productos', () => {
  it('cada registro lleva una dosis por producto, en orden', async () => {
    const e = await estadoDeDos(TRES);
    const l = e.lectura!;
    const mapa = mapaDe(l, [resumirColumna(l, 'Densidad'), resumirColumna(l, 'Ferti')]);

    expect(mapa.dosis).toEqual([
      [300000, 100],
      [350000, 100],
      [350000, 140],
    ]);
  });

  it('las cifras de producto salen separadas, cada una con su columna', async () => {
    const e = await estadoDeDos(TRES);
    const c = contextoDe(e)!;

    /* La superficie sale de la medición y no de un número escrito a mano. Los
       tres polígonos no miden exactamente lo mismo —están a longitudes distintas
       y el área es elipsoidal—, así que se compara en relativo. */
    const ha = c.cifras.hectareas / 3;
    const cerca = (x: number, y: number) => expect(Math.abs(x - y) / y).toBeLessThan(1e-6);
    cerca(delProducto(c.cifras, 0).producto, (300000 + 350000 + 350000) * ha);
    cerca(delProducto(c.cifras, 1).producto, (100 + 100 + 140) * ha);
    expect(delProducto(c.cifras, 0).repartoDosis.size).toBe(2);
    expect(delProducto(c.cifras, 1).repartoDosis.size).toBe(2);
  });

  it('productosDe devuelve uno solo cuando no hay segundo', async () => {
    const e = await estadoDeDos(TRES, { producto2: null });
    expect(productosDe(e)).toHaveLength(1);
    expect(productosDe(e)[0]?.columna).toBe('Densidad');
  });
});

/* ==================== las reglas por producto ==================== */

describe('las reglas corren por producto', () => {
  it('A01 informa un total por producto, y cada uno dice de cuál habla', async () => {
    const c = contextoDe(await estadoDeDos(TRES))!;
    const a = auditar(c);
    const totales = a.hallazgos.filter((h) => h.id.startsWith('A01'));

    expect(totales).toHaveLength(2);
    expect(totales[0]?.id).toBe('A01');
    expect(totales[1]?.id).toBe('A01#2');
    expect(totales.map((h) => h.producto)).toEqual(['Densidad', 'Ferti']);
  });

  it('con un solo producto los ids no cambian y no se marca el producto', async () => {
    const c = contextoDe(await estadoDeDos(TRES, { producto2: null }))!;
    const a = auditar(c);
    const totales = a.hallazgos.filter((h) => h.id.startsWith('A01'));

    expect(totales).toHaveLength(1);
    expect(totales[0]?.id).toBe('A01');
    expect(totales[0]?.producto).toBeUndefined();
  });

  it('M05 pide la dosis fuera de zona de cada producto por separado', async () => {
    const e = await estadoDeDos(TRES, {
      fueraDeZona: 0,
      producto2: { ...SEGUNDO, fueraDeZona: null },
    });
    const a = auditar(contextoDe(e)!);
    const m05 = a.hallazgos.filter((h) => h.id.startsWith('M05'));

    // los dos productos se revisan; solo al segundo le falta declararla
    expect(m05).toHaveLength(2);
    const falta = m05.filter((h) => h.sev === 'advierte');
    expect(falta).toHaveLength(1);
    expect(falta[0]?.id).toBe('M05#2');
    expect(falta[0]?.producto).toBe('Ferti');
  });

  it('P09 bloquea si al segundo producto le falta la unidad', async () => {
    const e = await estadoDeDos(TRES, { producto2: { ...SEGUNDO, unidad: '' } });
    const a = auditar(contextoDe(e)!);
    const p09 = a.hallazgos.find((h) => h.id === 'P09#2');

    expect(p09?.sev).toBe('bloquea');
    expect(p09?.producto).toBe('Ferti');
  });

  it('comparar la unidad contra la del equipo queda sin evaluar para el segundo', async () => {
    const e = await estadoDeDos(TRES);
    const a = auditar(contextoDe(e)!);

    /* El perfil declara UN canal: pedirle al fertilizante la unidad de la
       sembradora sería inventar un dato de monitor (regla 6, P-43). */
    expect(a.noVerificables.map((x) => x.id)).toContain('P09#2');
    expect(a.hallazgos.some((h) => h.id === 'P09#2')).toBe(false);
  });
});

/* ==================== las reparaciones ==================== */

describe('las reparaciones no rompen el otro producto', () => {
  const mapaDeDos = (dosis: (number | null)[][]): Mapa => ({
    registros: dosis.map((_, i) => ({ numero: i + 1, tipo: 5, anillos: [rect(i * 400, 0, 300, 300)] }) as Registro),
    dosis,
  });

  it('agrupar en multiparte solo junta lo que coincide en los DOS productos', () => {
    /* Tres polígonos: los dos primeros comparten la densidad pero no el
       fertilizante. Mirando solo la densidad se juntarían y el fertilizante del
       segundo se perdería. */
    const m = mapaDeDos([
      [350000, 100],
      [350000, 140],
      [350000, 100],
    ]);
    const r = aplicar('agrupar-multiparte', m, {
      perfil: null,
      toleranciaTecnica: CONFIG.toleranciaTecnica,
      toleranciaSimplificacion: CONFIG.toleranciaSimplificacion,
      fragmentoMinimoHa: CONFIG.fragmentoMinimoHa,
    });

    expect(r.mapa.registros).toHaveLength(2);
    expect(new Set(r.mapa.dosis.map(claveDosis))).toEqual(
      new Set(['350000|100', '350000|140']),
    );
  });

  it('un cambio que deja quieto el primero y mueve el segundo no es técnico', () => {
    const antes = medir(mapaDeDos([[350000, 100], [350000, 140]]));
    // misma densidad, mismo total de fertilizante, pero el reparto cambió
    const despues = medir(mapaDeDos([[350000, 120], [350000, 120]]));

    const p = presupuesto(antes, despues);
    // los totales de los dos productos quedan donde estaban
    for (const i of [0, 1]) {
      const base = Math.abs(delProducto(antes, i).producto);
      expect(Math.abs(delProducto(p.delta, i).producto) / base).toBeLessThan(1e-6);
    }
    // pero el reparto del segundo cambió, y eso cuesta
    expect(delProducto(antes, 1).repartoDosis.size).toBe(2);
    expect(delProducto(despues, 1).repartoDosis.size).toBe(1);
    expect(esTecnica(p, CONFIG.toleranciaTecnica)).toBe(false);
  });
});

/* ==================== la exportación ==================== */

describe('el archivo que sale lleva los dos productos', () => {
  it('escribe las dos columnas y vuelven con los mismos valores', async () => {
    const e = await estadoDeDos(TRES);
    const l = e.lectura!;
    const mapa = mapaDe(l, [resumirColumna(l, 'Densidad'), resumirColumna(l, 'Ferti')]);

    const x = await exportar({
      mapa,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['Densidad', 'Ferti'],
      conMapaDePrueba: false,
    });

    const partes = x.archivos
      .filter((a) => a.ruta.startsWith('lote.'))
      .map((a) => ({ nombre: a.ruta, datos: a.datos }));
    const vuelto = await leerEntradas(partes, { area: CONFIG.areaDeTrabajo });

    expect(vuelto.dbf.campos.map((c) => c.nombre)).toEqual(['ID', 'Densidad', 'Ferti']);
    expect(resumirColumna(vuelto, 'Densidad').valores).toEqual([300000, 350000, 350000]);
    expect(resumirColumna(vuelto, 'Ferti').valores).toEqual([100, 100, 140]);
  });

  it('escribir una sola columna perdería el otro producto', async () => {
    const e = await estadoDeDos(TRES);
    const l = e.lectura!;
    const mapa = mapaDe(l, [resumirColumna(l, 'Densidad'), resumirColumna(l, 'Ferti')]);

    const x = await exportar({
      mapa,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['Densidad'],
      conMapaDePrueba: false,
    });
    const partes = x.archivos
      .filter((a) => a.ruta.startsWith('lote.'))
      .map((a) => ({ nombre: a.ruta, datos: a.datos }));
    const vuelto = await leerEntradas(partes, { area: CONFIG.areaDeTrabajo });

    // es lo que NO tiene que pasar: por eso la app exporta todas las columnas
    expect(vuelto.dbf.campos.map((c) => c.nombre)).not.toContain('Ferti');
  });
});

/* ==================== A06: un producto en cero ==================== */

/* Las cuatro prescripciones del Cuffia traen `Ferti` en 0 en todo el lote y la
   app informaba «0 kg» sin decir nada más (P-44, aprobado por Gon). */

describe('A06 · un producto que queda en cero', () => {
  const EN_CERO = [
    { x: 0, densidad: 300000, ferti: 0 },
    { x: 400, densidad: 350000, ferti: 0 },
    { x: 800, densidad: 350000, ferti: 0 },
  ];

  it('informa cuando la columna es cero en todo el lote', async () => {
    const a = auditar(contextoDe(await estadoDeDos(EN_CERO))!);
    const a06 = a.hallazgos.filter((h) => h.id.startsWith('A06'));

    expect(a06).toHaveLength(1);
    expect(a06[0]?.id).toBe('A06#2');
    expect(a06[0]?.sev).toBe('informa');
    expect(a06[0]?.producto).toBe('Ferti');
    // dice qué columna y cuántas hectáreas
    expect(a06[0]?.vars?.v).toBe('Ferti');
  });

  it('no dice nada si el producto tiene dosis', async () => {
    const a = auditar(contextoDe(await estadoDeDos(TRES))!);
    expect(a.hallazgos.some((h) => h.id.startsWith('A06'))).toBe(false);
  });

  it('unos ceros sueltos no la disparan: de eso habla P05', async () => {
    const mezclado = [
      { x: 0, densidad: 300000, ferti: 0 },
      { x: 400, densidad: 350000, ferti: 100 },
      { x: 800, densidad: 350000, ferti: 0 },
    ];
    const a = auditar(contextoDe(await estadoDeDos(mezclado))!);
    expect(a.hallazgos.some((h) => h.id.startsWith('A06'))).toBe(false);
  });

  it('con un solo producto también corre, y el id no lleva sufijo', async () => {
    const e = await estadoDeDos(EN_CERO, {
      columna: 'Ferti',
      unidad: 'kg/ha',
      producto2: null,
    });
    const a06 = auditar(contextoDe(e)!).hallazgos.filter((h) => h.id.startsWith('A06'));

    expect(a06).toHaveLength(1);
    expect(a06[0]?.id).toBe('A06');
    expect(a06[0]?.producto).toBeUndefined();
  });
});
