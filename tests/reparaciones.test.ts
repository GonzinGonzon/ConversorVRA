/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Criterio de aceptación de M4 (docs/01 §13):
   - nada con costo se aplica sin confirmación;
   - toda confirmación queda en la bitácora;
   - apagar el modo experto restablece el bloqueo;
   - el informe declara el modo aunque no se use.

   Más el presupuesto de error, que es lo que hace posible mostrar el costo antes
   de aplicar nada. */

import { describe, expect, it } from 'vitest';
import {
  aplicar,
  opcionesPara,
  simplificarAnillo,
  type Entorno,
  type IdReparacion,
} from '../src/engine/reparaciones';
import {
  cambiaAlgo,
  delProducto,
  esTecnica,
  mapaDe,
  medir,
  presupuesto,
  type Cifras,
  type Mapa,
} from '../src/engine/mapa';
import {
  cuantasDecisiones,
  huboBloqueosSalteados,
  registrar,
  revisarCadena,
  seUsoModoExperto,
  type Entrada,
} from '../src/engine/bitacora';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { CONFIG } from '../src/config/app';
import { perfilPorId } from '../src/profiles/cargar';
import type { Campo } from '../src/io/dbf';
import type { Anillo } from '../src/io/shp';

const AREA = CONFIG.areaDeTrabajo;

const ENTORNO: Entorno = {
  perfil: perfilPorId('cuffia-ag9500'),
  toleranciaTecnica: CONFIG.toleranciaTecnica,
  toleranciaSimplificacion: 2,
  fragmentoMinimoHa: CONFIG.fragmentoMinimoHa,
};

async function mapaDeEjemplo(cuantos = 312): Promise<Mapa> {
  const l = await leerEntradas(loteDeEjemplo({ cuantos }), { area: AREA });
  return mapaDe(l, [resumirColumna(l, 'dosis')]);
}

/* ==================== presupuesto de error ==================== */

describe('presupuesto de error', () => {
  it('mide las seis cifras de docs/01 §6', async () => {
    const c = medir(await mapaDeEjemplo(30));
    for (const k of ['objetos', 'partes', 'vertices', 'hectareas'] as const) {
      expect(typeof c[k], `falta ${k}`).toBe('number');
    }
    for (const k of ['producto', 'dosisMedia'] as const) {
      expect(typeof delProducto(c)[k], `falta ${k}`).toBe('number');
    }
    expect(c.objetos).toBe(30);
    expect(c.hectareas).toBeGreaterThan(0);
    expect(delProducto(c).dosisMedia).toBeGreaterThan(0);
  });

  it('la dosis media está ponderada por superficie, no es el promedio de los valores', async () => {
    const campos: Campo[] = [{ nombre: 'dosis', tipo: 'N', largo: 8, decimales: 2 }];
    // un manchón grande con dosis 10 y uno chico con dosis 100
    const e = escribirShapefile(
      [
        { anillos: [cuadrado(-66, -33.5, 0.02)], atributos: { dosis: 10 } },
        { anillos: [cuadrado(-65.9, -33.5, 0.002)], atributos: { dosis: 100 } },
      ],
      campos,
    );
    const l = await leerEntradas(
      [
        { nombre: 'x.shp', datos: e.shp },
        { nombre: 'x.shx', datos: e.shx },
        { nombre: 'x.dbf', datos: e.dbf },
        { nombre: 'x.prj', datos: e.prj as Uint8Array },
      ],
      { area: AREA },
    );
    const c = medir(mapaDe(l, [resumirColumna(l, 'dosis')]));
    // el promedio simple sería 55; ponderado tiene que estar mucho más cerca de 10
    expect(delProducto(c).dosisMedia).toBeLessThan(20);
  });
});

const cuadrado = (x: number, y: number, lado: number): Anillo => [
  [x, y],
  [x, y + lado],
  [x + lado, y + lado],
  [x + lado, y],
  [x, y],
];

/* ==================== cada reparación ==================== */

describe('agrupar en multiparte', () => {
  it('baja los objetos a una por dosis sin tocar hectáreas ni producto', async () => {
    const m = await mapaDeEjemplo();
    const r = aplicar('agrupar-multiparte', m, ENTORNO);
    expect(r.presupuesto.antes.objetos).toBe(312);
    expect(r.presupuesto.despues.objetos).toBe(3);
    expect(r.presupuesto.delta.hectareas).toBeCloseTo(0, 6);
    expect(delProducto(r.presupuesto.delta).producto).toBeCloseTo(0, 6);
    expect(r.presupuesto.delta.vertices).toBe(0);
  });

  it('es técnica de verdad, medido sobre las cifras', async () => {
    const r = aplicar('agrupar-multiparte', await mapaDeEjemplo(), ENTORNO);
    expect(r.familia).toBe('tecnica');
  });

  it('resuelve el límite de 50 del equipo del ejemplo', async () => {
    const r = aplicar('agrupar-multiparte', await mapaDeEjemplo(), ENTORNO);
    expect(r.presupuesto.despues.objetos).toBeLessThanOrEqual(50);
  });
});

describe('simplificar', () => {
  it('saca vértices', () => {
    // un cuadrado con vértices de más sobre los lados
    const conSobrantes: Anillo = [
      [0, 0],
      [0, 0.5],
      [0, 1],
      [0.5, 1],
      [1, 1],
      [1, 0.5],
      [1, 0],
      [0.5, 0],
      [0, 0],
    ];
    const simple = simplificarAnillo(conSobrantes, 0.001);
    expect(simple.length).toBeLessThan(conSobrantes.length);
    expect(simple[0]).toEqual(simple[simple.length - 1]);
  });

  it('nunca deja un anillo con menos de 3 vértices', () => {
    const triangulo: Anillo = [
      [0, 0],
      [1, 0],
      [0.5, 1],
      [0, 0],
    ];
    const simple = simplificarAnillo(triangulo, 1000);
    expect(simple.length).toBeGreaterThanOrEqual(4);
  });
});

/* Tres tarjetas y ninguna es el promedio: la dosis que queda ya estaba en el mapa, y
   cual de las tres la elige la persona viendo cuanto mueve el total (D-248). */
describe('reducir clases', () => {
  const casos: [IdReparacion, number[], -1 | 0 | 1][] = [
    ['reducir-clases-mayor', [6, 9, 12], 1],
    ['reducir-clases-menor', [4, 7, 10], -1],
    ['reducir-clases-dominante', [5, 8, 11], 0],
  ];
  for (const [id, quedan, mueve] of casos) it(`${id} deja tres dosis que ya estaban`, async () => {
    const campos: Campo[] = [{ nombre: 'dosis', tipo: 'N', largo: 8, decimales: 2 }];
    const valores = [4, 5, 6, 7, 8, 9, 10, 11, 12];
    const e = escribirShapefile(
      // la del medio de cada grupo ocupa mas
      valores.map((d, i) => ({ anillos: [cuadrado(-66 + i * 0.02, -33.5, i % 3 === 1 ? 0.012 : 0.01)], atributos: { dosis: d } })),
      campos,
    );
    const l = await leerEntradas(
      [
        { nombre: 'x.shp', datos: e.shp },
        { nombre: 'x.shx', datos: e.shx },
        { nombre: 'x.dbf', datos: e.dbf },
        { nombre: 'x.prj', datos: e.prj as Uint8Array },
      ],
      { area: AREA },
    );
    const m = mapaDe(l, [resumirColumna(l, 'dosis')]);
    const r = aplicar(id, m, ENTORNO);
    const distintas = [...new Set(r.mapa.dosis.map((d) => d[0]))].sort((a, b) => a! - b!);
    expect(distintas).toEqual(quedan);
    const producto = delProducto(r.presupuesto.delta).producto;
    if (mueve !== 0) expect(Math.sign(producto)).toBe(mueve);
    expect(r.presupuesto.delta.hectareas).toBeCloseTo(0, 6);
    // la geometría no se toca, pero la dosis sí: cuesta
    expect(r.familia).toBe('con-costo');
  });
});

describe('intercambiar ejes', () => {
  it('da vuelta las coordenadas y cuesta', async () => {
    const l = await leerEntradas(loteDeEjemplo({ cuantos: 10, ejesInvertidos: true }), { area: AREA });
    const m = mapaDe(l, [resumirColumna(l, 'dosis')]);
    const r = aplicar('intercambiar-ejes', m, ENTORNO);
    const antes = (m.registros[0]?.anillos[0]?.[0] ?? [0, 0]) as readonly [number, number];
    const despues = (r.mapa.registros[0]?.anillos[0]?.[0] ?? [0, 0]) as readonly [number, number];
    expect(despues[0]).toBe(antes[1]);
    expect(despues[1]).toBe(antes[0]);
  });
});

describe('reproyectar', () => {
  it('lleva coordenadas proyectadas a WGS84', async () => {
    // UTM 20S, una zona que cubre San Luis
    const wkt =
      'PROJCS["WGS 84 / UTM zone 20S",GEOGCS["WGS 84",DATUM["WGS_1984",' +
      'SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],' +
      'UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],' +
      'PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-63],' +
      'PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],' +
      'PARAMETER["false_northing",10000000],UNIT["metre",1]]';
    const m: Mapa = {
      registros: [{ numero: 1, tipo: 5, anillos: [cuadrado(400000, 6280000, 1000)] }],
      dosis: [[9]],
    };
    const r = aplicar('reproyectar', m, { ...ENTORNO, wktOrigen: wkt });
    const p = r.mapa.registros[0]?.anillos[0]?.[0] as readonly [number, number];
    // tiene que caer en grados, y en el área de trabajo
    expect(p[0]).toBeGreaterThan(AREA.oesteLon);
    expect(p[0]).toBeLessThan(AREA.esteLon);
    expect(p[1]).toBeGreaterThan(AREA.surLat);
    expect(p[1]).toBeLessThan(AREA.norteLat);
  });
});

describe('nada con costo se aplica sin confirmación', () => {
  it('aplicar() calcula el resultado pero no cambia el mapa que recibe', async () => {
    const m = await mapaDeEjemplo(30);
    const objetosAntes = m.registros.length;
    const copiaDosis = [...m.dosis];
    aplicar('simplificar', m, ENTORNO);
    aplicar('reducir-clases-mayor', m, ENTORNO);
    aplicar('intercambiar-ejes', m, ENTORNO);
    expect(m.registros.length, 'el mapa original se modificó').toBe(objetosAntes);
    expect(m.dosis).toEqual(copiaDosis);
  });

  it('toda reparación que mueve las cifras queda marcada como con costo', async () => {
    const m = await mapaDeEjemplo(60);
    for (const id of ['simplificar', 'reducir-clases-mayor', 'reducir-clases-menor', 'reducir-clases-dominante'] as const) {
      const r = aplicar(id, m, ENTORNO);
      const mueve =
        Math.abs(r.presupuesto.delta.hectareas) > 0 ||
        Math.abs(delProducto(r.presupuesto.delta).producto) > 0;
      if (mueve) expect(r.familia, `${id} mueve cifras y no está marcada`).toBe('con-costo');
    }
  });

  it('una reparación que se declara técnica pero mueve cifras se trata como con costo', async () => {
    const m = await mapaDeEjemplo(60);
    /* Se fuerza el caso: «agrupar en multiparte» se declara técnica, y con
       tolerancia cero cualquier diferencia la deja como con costo. */
    const r = aplicar('agrupar-multiparte', m, { ...ENTORNO, toleranciaTecnica: 0 });
    expect(r.opcion.familiaDeclarada).toBe('tecnica');
    expect(cambiaAlgo(r.presupuesto) ? r.familia : 'tecnica').toBe(
      cambiaAlgo(r.presupuesto) ? 'con-costo' : 'tecnica',
    );
  });

  it('esTecnica mira las cifras, no lo que diga la reparación', () => {
    const reparto = new Map([[9, 100]]);
    const antes: Cifras = {
      objetos: 10, partes: 10, vertices: 50, hectareas: 100,
      porProducto: [{ producto: 900, dosisMedia: 9, repartoDosis: reparto }],
    };
    const igual = { ...antes, objetos: 3 };
    const conCosto = { ...antes, hectareas: 104 };
    expect(esTecnica(presupuesto(antes, igual), 0.0001)).toBe(true);
    expect(esTecnica(presupuesto(antes, conCosto), 0.0001)).toBe(false);
  });

  it('una reparación que cambia la dosis de cada zona no es técnica, aunque el total no se mueva', () => {
    // mismo producto total (900) y misma superficie, pero el reparto cambió
    const base = { objetos: 2, partes: 2, vertices: 10, hectareas: 100 };
    const uno = (m: Map<number, number>): Cifras => ({
      ...base,
      porProducto: [{ producto: 900, dosisMedia: 9, repartoDosis: m }],
    });
    const antes = uno(new Map([[6, 50], [12, 50]]));
    const despues = uno(new Map([[9, 100]]));
    const p = presupuesto(antes, despues);
    expect(delProducto(p.delta).producto).toBeCloseTo(0, 6);
    expect(p.delta.hectareas).toBeCloseTo(0, 6);
    expect(esTecnica(p, 0.0001), 'cambiarle la dosis a cada zona no puede ser técnico').toBe(false);
  });
});

describe('toda confirmación queda en la bitácora', () => {
  it('registra con huella encadenada', async () => {
    let b: Entrada[] = [];
    b = await registrar(b, {
      modo: 'normal',
      tipo: 'confirmacion',
      sobre: 'M05',
      detalle: 'dosis fuera de zona confirmada',
    });
    b = await registrar(b, {
      modo: 'normal',
      tipo: 'reparacion-aplicada',
      sobre: 'agrupar-multiparte',
      detalle: 'agrupada por dosis',
    });
    expect(b).toHaveLength(2);
    expect(b[0]!.huellaAnterior).toBe('');
    expect(b[1]!.huellaAnterior).toBe(b[0]!.huellaPropia);
    expect(await revisarCadena(b)).toEqual([]);
  });

  it('editar una entrada del medio rompe la cadena y se nota', async () => {
    let b: Entrada[] = [];
    for (const t of ['confirmacion', 'reparacion-aplicada', 'confirmacion'] as const) {
      b = await registrar(b, { modo: 'normal', tipo: t, sobre: 'X', detalle: 'algo' });
    }
    expect(await revisarCadena(b)).toEqual([]);

    const adulterada = [...b];
    adulterada[1] = { ...(b[1] as Entrada), detalle: 'otra cosa' };
    const roturas = await revisarCadena(adulterada);
    expect(roturas.length).toBeGreaterThan(0);
    expect(roturas.map((r) => r.problema)).toContain('huella-no-coincide');
  });

  it('quitar una entrada también se nota', async () => {
    let b: Entrada[] = [];
    for (let i = 0; i < 3; i++) {
      b = await registrar(b, { modo: 'normal', tipo: 'confirmacion', sobre: `R${i}`, detalle: 'x' });
    }
    const sinLaDelMedio = [b[0] as Entrada, b[2] as Entrada];
    const roturas = await revisarCadena(sinLaDelMedio);
    expect(roturas.length).toBeGreaterThan(0);
  });

  it('en modo normal registra igual, sin justificación obligatoria', async () => {
    const b = await registrar([], {
      modo: 'normal',
      tipo: 'confirmacion',
      sobre: 'P06',
      detalle: 'requisitos confirmados',
    });
    expect(b[0]!.modo).toBe('normal');
    expect(b[0]!.justificacion).toBeUndefined();
    expect(cuantasDecisiones(b)).toBe(1);
  });

  it('la misma decisión da la misma huella si la fecha es la misma', async () => {
    const cuando = new Date('2026-11-18T12:00:00.000Z');
    const a = await registrar([], { modo: 'normal', tipo: 'confirmacion', sobre: 'X', detalle: 'y' }, cuando);
    const c = await registrar([], { modo: 'normal', tipo: 'confirmacion', sobre: 'X', detalle: 'y' }, cuando);
    expect(a[0]!.huellaPropia).toBe(c[0]!.huellaPropia);
  });
});

describe('apagar el modo experto restablece el bloqueo', () => {
  it('el salteo queda anulado cuando se registra el restablecimiento', async () => {
    let b: Entrada[] = [];
    b = await registrar(b, {
      modo: 'experto',
      tipo: 'bloqueo-salteado',
      sobre: 'P04',
      detalle: 'se siguió con 312 polígonos',
      justificacion: 'el monitor de este cliente acepta más',
      responsable: 'Gon',
    });
    expect(huboBloqueosSalteados(b)).toBe(true);

    b = await registrar(b, {
      modo: 'normal',
      tipo: 'bloqueo-restablecido',
      sobre: 'P04',
      detalle: 'se apagó el modo experto',
    });
    expect(huboBloqueosSalteados(b)).toBe(false);
    expect(await revisarCadena(b)).toEqual([]);
  });

  it('restablecer otra regla no anula el salteo de la primera', async () => {
    let b: Entrada[] = [];
    b = await registrar(b, { modo: 'experto', tipo: 'bloqueo-salteado', sobre: 'P04', detalle: 'x' });
    b = await registrar(b, { modo: 'normal', tipo: 'bloqueo-restablecido', sobre: 'G02', detalle: 'y' });
    expect(huboBloqueosSalteados(b)).toBe(true);
  });
});

describe('el informe declara el modo aunque no se use', () => {
  it('sin modo experto, la bitácora igual tiene entradas y lo dice', async () => {
    let b: Entrada[] = [];
    b = await registrar(b, { modo: 'normal', tipo: 'confirmacion', sobre: 'M05', detalle: 'x' });
    b = await registrar(b, { modo: 'normal', tipo: 'valor-declarado', sobre: 'CRS', detalle: 'WGS 84' });
    expect(seUsoModoExperto(b)).toBe(false);
    expect(cuantasDecisiones(b)).toBe(2);
  });

  it('apagar el modo experto NO borra que se usó: el informe lo sigue diciendo', async () => {
    let b: Entrada[] = [];
    b = await registrar(b, {
      modo: 'experto',
      tipo: 'bloqueo-salteado',
      sobre: 'P04',
      detalle: 'x',
      justificacion: 'una justificación larga',
    });
    b = await registrar(b, { modo: 'normal', tipo: 'bloqueo-restablecido', sobre: 'P04', detalle: 'y' });
    b = await registrar(b, { modo: 'normal', tipo: 'confirmacion', sobre: 'M05', detalle: 'z' });
    // el bloqueo volvió, pero el modo experto se usó y eso no se borra
    expect(huboBloqueosSalteados(b)).toBe(false);
    expect(seUsoModoExperto(b), 'el informe tiene que seguir declarando el modo').toBe(true);
    expect(b.filter((x) => x.modo === 'experto')).toHaveLength(1);
  });

  it('con una sola entrada en modo experto, lo declara', async () => {
    let b: Entrada[] = [];
    b = await registrar(b, { modo: 'normal', tipo: 'confirmacion', sobre: 'M05', detalle: 'x' });
    b = await registrar(b, {
      modo: 'experto',
      tipo: 'umbral-cambiado',
      sobre: 'balance',
      detalle: 'de 10% a 15%',
      justificacion: 'el productor pesó el tanque',
    });
    expect(seUsoModoExperto(b)).toBe(true);
  });

  it('una bitácora vacía también es una respuesta válida', async () => {
    expect(seUsoModoExperto([])).toBe(false);
    expect(cuantasDecisiones([])).toBe(0);
    expect(await revisarCadena([])).toEqual([]);
  });
});

describe('una reparación que no cambia nada no se ofrece', () => {
  it('cambiaAlgo distingue un cambio real de uno vacío', async () => {
    const m = await mapaDeEjemplo(30);
    // el lote de ejemplo son rectángulos de 4 vértices: no hay nada que simplificar
    expect(cambiaAlgo(aplicar('simplificar', m, ENTORNO).presupuesto)).toBe(false);
    // y ya tiene exactamente tres dosis: reducir a tres no hace nada
    expect(cambiaAlgo(aplicar('reducir-clases-dominante', m, ENTORNO).presupuesto)).toBe(false);
    // agrupar sí cambia: 30 objetos pasan a 3
    expect(cambiaAlgo(aplicar('agrupar-multiparte', m, ENTORNO).presupuesto)).toBe(true);
  });

  it('detecta un cambio que solo mueve el reparto de dosis', () => {
    const base = { objetos: 2, partes: 2, vertices: 10, hectareas: 100 };
    const uno = (m: Map<number, number>): Cifras => ({
      ...base,
      porProducto: [{ producto: 900, dosisMedia: 9, repartoDosis: m }],
    });
    expect(
      cambiaAlgo(presupuesto(uno(new Map([[6, 50], [12, 50]])), uno(new Map([[9, 100]])))),
    ).toBe(true);
  });
});

/* ==================== el catálogo de opciones ==================== */

describe('qué reparaciones se ofrecen', () => {
  it('para el límite de polígonos, en el orden de las palancas de docs/01 §6', async () => {
    const o = opcionesPara(['P04'], ENTORNO);
    expect(o.map((x) => x.id)).toEqual([
      'agrupar-multiparte',
      'simplificar',
      'reducir-clases-mayor',
      'reducir-clases-menor',
      'reducir-clases-dominante',
    ]);
  });

  it('no ofrece reproyectar si el archivo no trae un .prj con WKT', () => {
    expect(opcionesPara(['G02'], ENTORNO).map((x) => x.id)).toEqual([]);
    expect(opcionesPara(['G02'], { ...ENTORNO, wktOrigen: WKT_WGS84 }).map((x) => x.id)).toEqual([
      'reproyectar',
    ]);
  });

  it('no ofrece recortar al rango si el perfil no declara mínimo ni máximo', () => {
    expect(opcionesPara(['M04'], ENTORNO).map((x) => x.id)).toEqual([]);
  });

  it('las palancas de P04 son las cuatro de docs/01 §6, ni una más', () => {
    const conLimite = { ...ENTORNO, lotes: [], exclusiones: [] };
    expect(opcionesPara(['P04'], conLimite).map((x) => x.id)).not.toContain('absorber-fragmentos');
  });

  it('las del límite solo aparecen si hay límite cargado', () => {
    expect(opcionesPara(['L05'], ENTORNO).map((x) => x.id)).toEqual(['absorber-fragmentos']);
    expect(opcionesPara(['L06'], ENTORNO).map((x) => x.id)).toEqual([]);
  });

  it('sin ningún bloqueo no ofrece nada', () => {
    expect(opcionesPara([], ENTORNO)).toEqual([]);
  });
});
