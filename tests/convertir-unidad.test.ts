/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Convertir la unidad de la dosis (M9, bloque 2).

   El caso de verdad: el Cuffia AG9500 pide sem/m y casi todo lo que sale de un SIG
   está en sem/ha. Hasta acá, elegir el Cuffia con un archivo en sem/ha bloqueaba
   con P09 y no había más camino que volver a Datos y mentir sobre la unidad.

   Lo que se prueba, sobre todo, es que el total no se mueva: una conversión que
   cambia la cantidad de semillas que entran al lote no es una conversión, es un
   error. Y que no se aplique sola (regla 3 del proyecto), porque cambia la dosis
   de todas las zonas. */

import { describe, expect, it } from 'vitest';
import {
  dosisConvertida,
  factorDelTotal,
  factorEntreBases,
  magnitudDe,
  sePuedeConvertir,
} from '../src/config/unidades';
import { auditar } from '../src/engine/motor';
import { REGLAS } from '../src/engine/reglas';
import {
  aplicar,
  opcionesPara,
  perdidaAlRedondear,
  type Entorno,
} from '../src/engine/reparaciones';
import { delProducto, mapaDe, medir, type Mapa } from '../src/engine/mapa';
import {
  auditoriaDe,
  contextoDe,
  entornoDe,
  haceFaltaElSurco,
  productosDe,
  productosDeclaradosDe,
  totalDeProductoDe,
} from '../src/app/auditoria';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { armarInforme } from '../src/report/datos';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerEntradas, resumirColumna, type Lectura } from '../src/io/leer';
import { CONFIG } from '../src/config/app';
import type { Campo } from '../src/io/dbf';
import type { Anillo } from '../src/io/shp';
import type { Conversion } from '../src/config/unidades';

const AREA = CONFIG.areaDeTrabajo;
const SURCO = 52;
/* Metros de surco en una hectárea con 52 cm: 10.000 / 0,52. Escrito acá para que
   la prueba no repita la fórmula que está probando. */
const METROS_POR_HA = 10000 / 0.52;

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

/** Un archivo de siembra en sem/ha, como el que sale de cualquier SIG. */
async function archivo(dosis: readonly number[], campos: Campo[] = CAMPOS): Promise<Lectura> {
  const e = escribirShapefile(
    dosis.map((d, i) => ({
      anillos: [cuadrado(-66 + i * 0.02, -33.5, 0.01)],
      atributos: { ID: i + 1, dosis: d },
    })),
    campos,
    { prj: WKT_WGS84 },
  );
  return leerEntradas(
    [
      { nombre: 'lote.shp', datos: e.shp },
      { nombre: 'lote.shx', datos: e.shx },
      { nombre: 'lote.dbf', datos: e.dbf },
      { nombre: 'lote.prj', datos: e.prj as Uint8Array },
    ],
    { area: AREA },
  );
}

const DOSIS = [280000, 300000, 320000];

/** El estado como lo deja el paso Datos: archivo en sem/ha y el Cuffia elegido. */
async function estado(extra: Partial<Estado> = {}): Promise<Estado> {
  return {
    ...ESTADO_INICIAL,
    lectura: await archivo(DOSIS),
    equipo: 'cuffia-ag9500',
    tipo: 'maquina',
    tarea: 'siembra',
    columna: 'dosis',
    unidad: 'sem/ha',
    clase: 'producto',
    distanciaSurco: SURCO,
    incremento: null,
    fueraDeZona: 0,
    ...extra,
  };
}

/** El T100 pide L/ha para fertilizar: con kg/ha no hay conversión posible. */
const FERTI_EN_T100: Partial<Estado> = {
  equipo: 'dji-agras-t100',
  tarea: 'fertilizacion',
  unidad: 'kg/ha',
};

const mapaDe1 = (l: Lectura): Mapa => mapaDe(l, [resumirColumna(l, 'dosis')]);

const cerca = (x: number, y: number, tol = 1e-6) => expect(Math.abs(x - y) / y).toBeLessThan(tol);

/* ==================== la cuenta ==================== */

describe('la cuenta de la conversión', () => {
  it('de sem/ha a sem/m divide por los metros de surco que hay en una hectárea', () => {
    const r = sePuedeConvertir('sem/ha', 'sem/m', SURCO);
    expect(r.se).toBe(true);
    if (!r.se) return;
    cerca(r.factor, 1 / METROS_POR_HA);
    // 300.000 sem/ha con 52 cm son 15,6 semillas por metro de surco
    expect(dosisConvertida(300000, r.factor)).toBe(15.6);
  });

  it('de sem/m a sem/ha multiplica, y es el mismo factor con el que se saca el total', () => {
    const r = sePuedeConvertir('sem/m', 'sem/ha', SURCO);
    expect(r.se).toBe(true);
    if (!r.se) return;
    cerca(r.factor, METROS_POR_HA);
    /* Que sea el MISMO factor que `factorDelTotal` no es casualidad: es lo que
       garantiza que la app no pueda decir un total y convertir con otro. */
    cerca(r.factor, factorDelTotal('sem/m', SURCO) as number);
  });

  it('ida y vuelta deja la dosis donde estaba', () => {
    const ida = sePuedeConvertir('sem/ha', 'sem/m', SURCO);
    const vuelta = sePuedeConvertir('sem/m', 'sem/ha', SURCO);
    expect(ida.se && vuelta.se).toBe(true);
    if (!ida.se || !vuelta.se) return;
    const enMetros = dosisConvertida(300000, ida.factor);
    expect(dosisConvertida(enMetros, vuelta.factor)).toBeCloseTo(300000, 0);
  });

  it('entre unidades de la misma base es el múltiplo y no hace falta el surco', () => {
    const r = sePuedeConvertir('sem/ha', 'Ksem/ha', null);
    expect(r.se).toBe(true);
    if (!r.se) return;
    expect(r.factor).toBeCloseTo(0.001, 12);
    expect(dosisConvertida(300000, r.factor)).toBe(300);
  });

  it('entre bases de la misma magnitud también convierte', () => {
    const r = sePuedeConvertir('L/ha', 'mL/ha', null);
    expect(r.se).toBe(true);
    if (!r.se) return;
    expect(r.factor).toBeCloseTo(1000, 9);
    expect(magnitudDe('L/ha')).toBe('volumen');
    expect(magnitudDe('mL/ha')).toBe('volumen');
  });

  it('sin el distanciamiento no hay con qué hacer la cuenta', () => {
    expect(sePuedeConvertir('sem/ha', 'sem/m', null)).toEqual({
      se: false,
      porque: 'falta-surco',
    });
  });

  it('entre magnitudes distintas no convierte: haría falta la densidad', () => {
    expect(sePuedeConvertir('kg/ha', 'L/ha', null)).toEqual({
      se: false,
      porque: 'otra-magnitud',
    });
    expect(sePuedeConvertir('sem/ha', 'kg/ha', null)).toEqual({
      se: false,
      porque: 'otra-magnitud',
    });
  });

  it('una unidad que no está en la lista queda como desconocida, no como distinta', () => {
    expect(sePuedeConvertir('sem/ha', 'bolsas/ha', null)).toEqual({
      se: false,
      porque: 'desconocida',
    });
    expect(magnitudDe('bolsas/ha')).toBe(null);
  });

  it('el total esperado se convierte con las bases, no con el factor de la dosis', () => {
    // sem/m a sem/ha multiplica las dosis por 19.231 y deja el total en semillas
    expect(factorEntreBases('sem/m', 'sem/ha')).toBe(1);
    expect(factorEntreBases('L/ha', 'mL/ha')).toBe(1000);
    expect(factorEntreBases('t/ha', 'kg/ha')).toBe(1000);
    expect(factorEntreBases('kg/ha', 'L/ha')).toBe(null);
  });
});

/* ==================== P09 manda a reparaciones ==================== */

describe('P09 cuando la unidad se puede convertir', () => {
  const p09 = (c: ReturnType<typeof contextoDe>) =>
    auditar(c!, REGLAS).hallazgos.find((h) => h.id === 'P09');

  it('sigue bloqueando, pero manda a reparaciones y no de vuelta a Datos', async () => {
    const h = p09(contextoDe(await estado()));
    expect(h?.sev).toBe('bloquea');
    expect(h?.titulo).toBe('rP09convT');
    expect(h?.resolverEn).toBe('reparaciones');
    expect(h?.vars).toMatchObject({ v: 'sem/ha', max: 'sem/m' });
  });

  it('sin el distanciamiento lo dice y manda a Datos, que es donde se declara', async () => {
    const h = p09(contextoDe(await estado({ distanciaSurco: null })));
    expect(h?.sev).toBe('bloquea');
    expect(h?.titulo).toBe('rP09sinSurcoT');
    expect(h?.resolverEn).toBe('datos');
  });

  it('entre magnitudes distintas explica que no las convierte', async () => {
    const h = p09(contextoDe(await estado({ ...FERTI_EN_T100, tipo: 'dron' })));
    expect(h?.titulo).toBe('rP09otraMagT');
    expect(h?.resolverEn).toBe('datos');
  });

  it('cuando la unidad ya coincide, no dice nada', async () => {
    const h = p09(contextoDe(await estado({ unidad: 'sem/m' })));
    expect(h).toBeUndefined();
  });
});

/* ==================== la reparación ==================== */

describe('la reparación «convertir unidad»', () => {
  it('se ofrece para P09 solo cuando la conversión se puede hacer', async () => {
    const e = await estado();
    const ids = (x: Entorno) => opcionesPara(['P09'], x).map((o) => o.id);
    expect(ids(entornoDe(e))).toContain('convertir-unidad');
    // sin distanciamiento no se ofrece: no se puede hacer la cuenta
    expect(ids(entornoDe(await estado({ distanciaSurco: null })))).not.toContain('convertir-unidad');
    // y con otra magnitud tampoco
    expect(ids(entornoDe(await estado(FERTI_EN_T100)))).not.toContain(
      'convertir-unidad',
    );
  });

  it('multiplica la columna y deja el total en semillas igual', async () => {
    const e = await estado();
    const mapa = mapaDe1(e.lectura!);
    const r = aplicar('convertir-unidad', mapa, entornoDe(e));

    expect(r.mapa.dosis.map((d) => d[0])).toEqual([14.56, 15.6, 16.64]);

    /* La prueba que importa: las semillas que entran al lote son las mismas. El
       antes se mide en sem/ha y el después en sem/m, así que cada uno se lleva a
       semillas con su propio factor. */
    const antes = delProducto(r.presupuesto.antes, 0).producto * (factorDelTotal('sem/ha', SURCO) as number);
    const despues =
      delProducto(r.presupuesto.despues, 0).producto * (factorDelTotal('sem/m', SURCO) as number);
    cerca(despues, antes, 1e-3);
  });

  it('no se aplica sola: cambia la dosis de todas las zonas (regla 3)', async () => {
    const e = await estado();
    const r = aplicar('convertir-unidad', mapaDe1(e.lectura!), entornoDe(e));
    expect(r.familia).toBe('con-costo');
    expect(r.opcion.familiaDeclarada).toBe('con-costo');
  });

  it('dice qué conversión hizo, para que el estado y el informe la puedan guardar', async () => {
    const e = await estado();
    const r = aplicar('convertir-unidad', mapaDe1(e.lectura!), entornoDe(e));
    expect(r.cambiaUnidad?.de).toBe('sem/ha');
    expect(r.cambiaUnidad?.a).toBe('sem/m');
    expect(r.cambiaUnidad?.distanciaSurco).toBe(SURCO);
    cerca(r.cambiaUnidad?.factor as number, 1 / METROS_POR_HA);
  });

  it('no toca la geometría ni el segundo producto', async () => {
    const e = await estado({
      producto2: {
        columna: 'ID',
        unidad: 'kg/ha',
        distanciaSurco: null,
        incremento: null,
        clase: 'producto',
        fueraDeZona: 0,
        totalEsperado: null,
        marbeteMinimo: null,
        marbeteMaximo: null,
      },
    });
    const l = e.lectura!;
    const mapa = mapaDe(l, [resumirColumna(l, 'dosis'), resumirColumna(l, 'ID')]);
    const r = aplicar('convertir-unidad', mapa, entornoDe(e));

    expect(medir(r.mapa).vertices).toBe(medir(mapa).vertices);
    cerca(medir(r.mapa).hectareas, medir(mapa).hectareas);
    // el fertilizante queda intacto: el perfil declara un canal (P-43)
    expect(r.mapa.dosis.map((d) => d[1])).toEqual([1, 2, 3]);
  });

  it('sin saber de cuál a cuál, no inventa nada: falla', async () => {
    const e = await estado();
    const sinConversion: Entorno = { ...entornoDe(e) };
    delete (sinConversion as { conversion?: unknown }).conversion;
    expect(() => aplicar('convertir-unidad', mapaDe1(e.lectura!), sinConversion)).toThrow();
  });
});

/* ==================== lo que guarda el estado ==================== */

describe('la conversión en el estado', () => {
  const CONV: Conversion = { de: 'sem/ha', a: 'sem/m', factor: 1 / METROS_POR_HA, distanciaSurco: SURCO };

  it('el producto de trabajo queda en la unidad nueva y lo declarado no cambia', async () => {
    const e = await estado({ conversion: CONV, fueraDeZona: 300000, totalEsperado: 8400000 });

    expect(productosDe(e)[0].unidad).toBe('sem/m');
    expect(productosDe(e)[0].fueraDeZona).toBe(15.6);
    // el total esperado está en semillas y ahí se queda: la base no cambió
    expect(productosDe(e)[0].totalEsperado).toBe(8400000);

    expect(productosDeclaradosDe(e)[0].unidad).toBe('sem/ha');
    expect(productosDeclaradosDe(e)[0].fueraDeZona).toBe(300000);
  });

  it('el total esperado sí se convierte cuando la conversión cambia la base', async () => {
    const e = await estado({
      unidad: 'L/ha',
      conversion: { de: 'L/ha', a: 'mL/ha', factor: 1000, distanciaSurco: null },
      totalEsperado: 531,
    });
    expect(productosDe(e)[0].totalEsperado).toBe(531000);
  });

  it('el entorno sale de la unidad DECLARADA, así rehacer vuelve a dar lo mismo', async () => {
    /* Si saliera de la unidad de trabajo, al rehacer las reparaciones desde el
       original una conversión ya aplicada daría factor 1: el mapa quedaría en
       sem/ha con el estado diciendo que está en sem/m. */
    const e = await estado({ conversion: CONV, aplicadas: ['convertir-unidad'] });
    expect(entornoDe(e).conversion).toEqual({ de: 'sem/ha', a: 'sem/m', distanciaSurco: SURCO });

    const r = aplicar('convertir-unidad', mapaDe1(e.lectura!), entornoDe(e));
    expect(r.mapa.dosis.map((d) => d[0])).toEqual([14.56, 15.6, 16.64]);
  });

  it('con la conversión puesta, P09 deja de bloquear y el total sigue siendo el mismo', async () => {
    const antes = await estado();
    const totalAntes = totalDeProductoDe(antes, 0);

    const mapa = aplicar('convertir-unidad', mapaDe1(antes.lectura!), entornoDe(antes)).mapa;
    const despues: Estado = {
      ...antes,
      mapa,
      conversion: CONV,
      aplicadas: ['convertir-unidad'],
    };

    expect(auditoriaDe(antes).hallazgos.some((h) => h.id === 'P09')).toBe(true);
    expect(auditoriaDe(despues).hallazgos.some((h) => h.id === 'P09')).toBe(false);
    cerca(totalDeProductoDe(despues, 0) as number, totalAntes as number, 1e-3);
  });
});

/* ==================== lo que declara el informe ==================== */

describe('el informe declara la conversión', () => {
  it('con unidad original, unidad de destino, factor y distanciamiento', async () => {
    const e = await estado();
    const mapa = aplicar('convertir-unidad', mapaDe1(e.lectura!), entornoDe(e)).mapa;
    const conversion = aplicar('convertir-unidad', mapaDe1(e.lectura!), entornoDe(e)).cambiaUnidad!;
    const c = contextoDe({ ...e, mapa, conversion, aplicadas: ['convertir-unidad'] })!;

    const informe = armarInforme({
      contexto: c,
      huellaDelPerfil: null,
      firmwareDeclarado: null,
      auditoria: auditar(c, REGLAS),
      bitacora: [],
      confirmadas: new Set(),
      exportacion: null,
      responsable: '',
      nombreDeLaApp: 'prueba',
      versionDeLaApp: '0',
      generadoEl: new Date('2026-12-01T12:00:00Z'),
    });

    expect(informe.datos.unidad).toBe('sem/m');
    expect(informe.datos.conversionDeUnidad?.de).toBe('sem/ha');
    expect(informe.datos.conversionDeUnidad?.a).toBe('sem/m');
    expect(informe.datos.conversionDeUnidad?.distanciaSurcoCm).toBe(SURCO);
    cerca(informe.datos.conversionDeUnidad?.factor as number, 1 / METROS_POR_HA);
  });

  it('sin conversión, el informe lo dice con un null y no con un silencio', async () => {
    const c = contextoDe(await estado({ unidad: 'sem/m' }))!;
    const informe = armarInforme({
      contexto: c,
      huellaDelPerfil: null,
      firmwareDeclarado: null,
      auditoria: auditar(c, REGLAS),
      bitacora: [],
      confirmadas: new Set(),
      exportacion: null,
      responsable: '',
      nombreDeLaApp: 'prueba',
      versionDeLaApp: '0',
      generadoEl: new Date('2026-12-01T12:00:00Z'),
    });
    expect(informe.datos.conversionDeUnidad).toBe(null);
  });
});

/* ==================== el camino no puede quedar sin salida ==================== */

describe('el distanciamiento se pregunta cuando hace falta', () => {
  it('cuando la dosis del archivo está por metro de surco', async () => {
    expect(haceFaltaElSurco(await estado({ unidad: 'sem/m' }))).toBe(true);
  });

  it('y también cuando la que pide el equipo lo está, aunque el archivo sea por hectárea', async () => {
    /* Era un bloqueo sin salida: P09 mandaba a declarar el distanciamiento en
       Datos y el campo no aparecía, porque Ksem/ha es por hectárea. */
    expect(haceFaltaElSurco(await estado({ unidad: 'Ksem/ha' }))).toBe(true);
  });

  it('y no se pregunta cuando ninguna de las dos lo necesita', async () => {
    expect(haceFaltaElSurco(await estado({ unidad: 'L/ha', equipo: 'dji-agras-t100' }))).toBe(false);
    // sin equipo elegido no hay unidad de destino que pueda pedirlo
    expect(haceFaltaElSurco(await estado({ unidad: 'Ksem/ha', equipo: null }))).toBe(false);
  });
});

/* ==================== lo que se pierde al redondear ==================== */

describe('lo que se pierde al redondear se dice, no se esconde', () => {
  const perdidaDe = async (e: Estado) => {
    const r = aplicar('convertir-unidad', mapaDe1(e.lectura!), entornoDe(e));
    const antes = productosDe(e)[0];
    const despues = productosDe({ ...e, conversion: r.cambiaUnidad! })[0];
    return perdidaAlRedondear(
      r,
      factorDelTotal(antes.unidad, antes.distanciaSurco),
      factorDelTotal(despues.unidad, despues.distanciaSurco),
    );
  };

  it('con dosis de siembra de verdad, el total no se mueve', async () => {
    // 300.000 sem/ha con 52 cm son 15,6 sem/m: entran justos
    const p = await perdidaDe(await estado({ unidad: 'sem/ha' }));
    expect(Math.abs(p!.relativo)).toBeLessThan(CONFIG.toleranciaTecnica);
  });

  it('una dosis chica se escribe con más decimales en vez de perderse', async () => {
    // 6 sem/ha con 52 cm son 0,000312 sem/m: con dos decimales fijos eran cero (D-264)
    const e = await estado({ unidad: 'sem/ha', lectura: await archivo([6, 9, 12]) });
    expect(Math.abs((await perdidaDe(e))!.relativo)).toBeLessThan(0.005);
  });

  it('si no entra ni con seis decimales, se puede ver cuánto se perdió', async () => {
    const e = await estado({ unidad: 'sem/ha', lectura: await archivo([0.01, 0.02, 0.03]) });
    expect(Math.abs((await perdidaDe(e))!.relativo)).toBeGreaterThan(0.05);
  });

  it('sin conversión no hay pérdida que medir', async () => {
    const e = await estado();
    const r = aplicar('agrupar-multiparte', mapaDe1(e.lectura!), entornoDe(e));
    expect(perdidaAlRedondear(r, 1, 1)).toBe(null);
  });
});
