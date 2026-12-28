/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lo que salió de probar con archivos reales de un cliente (P-23 y P-36).

   Los archivos no están en el repositorio —son de un cliente— pero sí las tres
   formas que traían, reproducidas con figuras de medidas conocidas:

   - un registro con DOS PARTES separadas y sin huecos (el caso que se medía mal:
     la segunda parte se restaba como si fuera un hueco);
   - un registro con el contorno cruzado y dos anillos degenerados, que bloqueaba
     el flujo y solo se podía arreglar volviendo al SIG;
   - un .zip de límites con un shapefile por lote, del que se leía uno solo. */

import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { medirRelacion, prepararMedicion } from '../src/engine/limite/medir';
import { arreglarGeometria } from '../src/engine/limite/recortar';
import { aplicar, opcionesPara } from '../src/engine/reparaciones';
import { revisarGeometria, aHectareas, areaDelAnillo } from '../src/io/geometria';
import { leerLimite } from '../src/io/limite/leer-limite';
import { exportar } from '../src/io/exportar';
import { leerDbf } from '../src/io/dbf';
import { aGrados, limiteShapefile, rect } from './fixtures/limites';
import { queSeSuperponen } from '../src/engine/limite/medir';
import { CONFIG } from '../src/config/app';
import type { Anillo, Registro } from '../src/io/shp';
import type { Mapa } from '../src/engine/mapa';
import type { PoligonoLimite } from '../src/io/limite/modelo';

const lote = (a: Anillo, huecos: Anillo[] = [], n = 1): PoligonoLimite => ({
  n,
  exterior: a,
  huecos,
  nombre: null,
});

const mapaDe = (registros: Registro[], dosis: (number | null)[]): Mapa => ({
  registros,
  dosis: dosis.map((d) => [d]),
});

const ENTORNO = {
  perfil: null,
  toleranciaTecnica: CONFIG.toleranciaTecnica,
  toleranciaSimplificacion: CONFIG.toleranciaSimplificacion,
  fragmentoMinimoHa: CONFIG.fragmentoMinimoHa,
};

/* ==================== un registro con varias partes ==================== */

describe('las partes de un registro', () => {
  /* Dos cuadrados de 100 x 100 m en el mismo registro, uno al lado del otro: 2 ha
     en total. Tomando el primer anillo como exterior y el segundo como hueco daban
     0 ha, y con eso se medía cuánto caía fuera del límite. */
  it('un registro de dos partes mide las dos', () => {
    const r: Registro = {
      numero: 1,
      tipo: 5,
      anillos: [rect(0, 0, 100, 100), rect(300, 0, 100, 100)],
    };
    const mapa = mapaDe([r], [10]);
    const medida = medirRelacion(prepararMedicion(mapa.registros, [lote(rect(-500, -500, 2000, 2000))], []), [1]);

    expect(medida.haTratadas).toBeCloseTo(2, 3);
    expect(medida.haDentro).toBeCloseTo(2, 3);
    expect(medida.haFuera).toBeCloseTo(0, 3);
  });

  /* Y un hueco de verdad sigue restando: 1000 x 1000 menos 500 x 500 son 75 ha. */
  it('un hueco de verdad se resta', () => {
    const hueco = [...rect(250, 250, 500, 500)].reverse() as Anillo;
    const r: Registro = { numero: 1, tipo: 5, anillos: [rect(0, 0, 1000, 1000), hueco] };
    const mapa = mapaDe([r], [10]);
    const medida = medirRelacion(prepararMedicion(mapa.registros, [lote(rect(-500, -500, 3000, 3000))], []), [1]);

    expect(medida.haTratadas).toBeCloseTo(75, 2);
  });

  it('con las partes bien contadas, lo que sale del límite se mide bien', () => {
    // la segunda parte queda entera afuera del lote
    const r: Registro = {
      numero: 1,
      tipo: 5,
      anillos: [rect(0, 0, 100, 100), rect(3000, 0, 100, 100)],
    };
    const mapa = mapaDe([r], [10]);
    const medida = medirRelacion(prepararMedicion(mapa.registros, [lote(rect(-200, -200, 1000, 1000))], []), [1]);

    expect(medida.haDentro).toBeCloseTo(1, 3);
    expect(medida.haFuera).toBeCloseTo(1, 3);
    expect(medida.registrosFuera.map((x) => x.registro)).toEqual([1]);
  });
});

/* ==================== arreglar el contorno cruzado ==================== */

/** Un «moño»: el contorno se cruza en el medio y deja dos lóbulos. */
const mono = (): Anillo => [
  aGrados(0, 0),
  aGrados(100, 100),
  aGrados(100, 0),
  aGrados(0, 100),
  aGrados(0, 0),
];

describe('arreglar las geometrías', () => {
  it('el moño se detecta y se dice dónde se cruza', () => {
    const p = revisarGeometria([{ numero: 1, tipo: 5, anillos: [mono()] }]);
    expect(p).toHaveLength(1);
    expect(p[0]?.clase).toBe('autointerseccion');
    expect(p[0]?.punto).toBeDefined();
    // el cruce está en el medio de la figura
    const [x, y] = p[0]?.punto as [number, number];
    const medio = aGrados(50, 50);
    expect(x).toBeCloseTo(medio[0], 5);
    expect(y).toBeCloseTo(medio[1], 5);
  });

  it('después de arreglar no queda ninguna geometría inválida', () => {
    const mapa = mapaDe([{ numero: 1, tipo: 5, anillos: [mono()] }], [10]);
    const arreglado = arreglarGeometria(mapa);
    expect(revisarGeometria(arreglado.registros)).toEqual([]);
    expect(arreglado.registros.length).toBeGreaterThanOrEqual(1);
    const ha = arreglado.registros.reduce(
      (a, r) => a + r.anillos.reduce((b, x) => b + Math.abs(aHectareas(areaDelAnillo(x))), 0),
      0,
    );
    expect(ha).toBeGreaterThan(0);
  });

  it('la dosis viaja con cada pedazo', () => {
    const mapa = mapaDe([{ numero: 1, tipo: 5, anillos: [mono()] }], [7]);
    const arreglado = arreglarGeometria(mapa);
    for (const d of arreglado.dosis) expect(d[0]).toBe(7);
  });

  /* Los registros sanos no se tocan: pasarlos por el recortador les movería
     vértices sin motivo y el presupuesto mostraría un cambio que no hizo falta. */
  it('los registros sanos quedan igual', () => {
    const sano: Registro = { numero: 1, tipo: 5, anillos: [rect(0, 0, 100, 100)] };
    const roto: Registro = { numero: 2, tipo: 5, anillos: [mono()] };
    const arreglado = arreglarGeometria(mapaDe([sano, roto], [5, 6]));
    expect(arreglado.registros[0]?.anillos[0]).toEqual(sano.anillos[0]);
  });

  it('un mapa sin problemas vuelve tal cual', () => {
    const mapa = mapaDe([{ numero: 1, tipo: 5, anillos: [rect(0, 0, 100, 100)] }], [5]);
    expect(arreglarGeometria(mapa)).toBe(mapa);
  });

  it('la reparación aparece como opción para G04 y mide su costo', () => {
    expect(opcionesPara(['G04'], ENTORNO).map((o) => o.id)).toContain('arreglar-geometria');
    const mapa = mapaDe([{ numero: 1, tipo: 5, anillos: [mono()] }], [10]);
    const r = aplicar('arreglar-geometria', mapa, ENTORNO);
    expect(r.presupuesto.antes.objetos).toBe(1);
    expect(revisarGeometria(r.mapa.registros)).toEqual([]);
  });
});

/* ==================== un .zip con un shapefile por lote ==================== */

describe('límite con varios shapefiles en un .zip', () => {
  const zipDeLotes = (): Uint8Array => {
    const archivos: Record<string, Uint8Array> = {};
    const lotes: [string, Anillo, string][] = [
      ['lote_1', rect(0, 0, 1000, 1000), '1'],
      ['lote_2', rect(2000, 0, 1000, 1000), '2'],
      ['lote_3', rect(4000, 0, 1000, 1000), '3'],
    ];
    for (const [base, anillo, nombre] of lotes) {
      for (const e of limiteShapefile([{ anillos: [anillo], nombre }], { base })) {
        archivos[`boundaries/${e.nombre}`] = e.datos;
      }
    }
    return zipSync(archivos);
  };

  const leer = () =>
    leerLimite([{ nombre: 'lotes.zip', datos: zipDeLotes() }], {
      crearDocumento: () => {
        throw new Error('no hace falta');
      },
    });

  it('lee todos los lotes, no solo uno', async () => {
    const l = await leer();
    expect(l.poligonos).toHaveLength(3);
    expect(l.poligonos.map((p) => p.n)).toEqual([1, 2, 3]);
  });

  it('avisa que había varios shapefiles', async () => {
    const l = await leer();
    expect(l.avisos).toContainEqual({ clave: 'leeLim.varios', vars: { n: 3 } });
  });

  it('cada lote se rotula con el nombre que trae su .dbf', async () => {
    const l = await leer();
    expect(l.poligonos.map((p) => p.nombre)).toEqual(['1', '2', '3']);
  });

  /* Clasificar juntos los anillos de archivos distintos hacía que el contorno de un
     lote quedara tomado como hueco de otro, y ese lote desaparecía de la lista. */
  it('un lote adentro de otro, en archivos distintos, sigue siendo un lote', async () => {
    const archivos: Record<string, Uint8Array> = {};
    for (const e of limiteShapefile([{ anillos: [rect(0, 0, 1000, 1000)], nombre: 'grande' }], { base: 'a' })) {
      archivos[e.nombre] = e.datos;
    }
    for (const e of limiteShapefile([{ anillos: [rect(200, 200, 200, 200)], nombre: 'chico' }], { base: 'b' })) {
      archivos[e.nombre] = e.datos;
    }
    const l = await leerLimite([{ nombre: 'dos.zip', datos: zipSync(archivos) }], {
      crearDocumento: () => {
        throw new Error('no hace falta');
      },
    });
    expect(l.poligonos).toHaveLength(2);
    expect(l.poligonos.every((p) => p.huecos.length === 0)).toBe(true);
  });
});

/* ==================== el límite como archivo aparte (P-31) ==================== */

describe('el límite viaja con la prescripción', () => {
  const mapa = mapaDe([{ numero: 1, tipo: 5, anillos: [rect(100, 100, 300, 300)] }], [10]);
  const conLimite = {
    lotes: [lote(rect(0, 0, 1000, 1000))],
    exclusiones: [lote(rect(600, 600, 100, 100), [], 2)],
  };

  it('se escribe un shapefile aparte, al lado de la prescripción', async () => {
    const x = await exportar({
      mapa,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
      nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
      limite: conLimite,
    });
    expect(x.baseLimite).toBe('lote_limite');
    const rutas = x.archivos.map((a) => a.ruta);
    for (const ext of ['shp', 'shx', 'dbf', 'prj']) {
      expect(rutas, `falta el .${ext} del límite`).toContain(`lote_limite.${ext}`);
    }
  });

  it('cada polígono dice si es lote o exclusión', async () => {
    const x = await exportar({
      mapa,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
      nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
      limite: conLimite,
    });
    const dbf = x.archivos.find((a) => a.ruta === 'lote_limite.dbf');
    const leido = leerDbf(dbf?.datos.buffer as ArrayBuffer);
    expect(leido.campos.map((c) => c.nombre)).toEqual(['tipo', 'nombre']);
    expect(leido.filas.map((r) => r.tipo)).toEqual(['lote', 'exclusion']);
  });

  it('el límite escrito se vuelve a leer con el lector de límites', async () => {
    const x = await exportar({
      mapa,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
      nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
      limite: conLimite,
    });
    const partes = x.archivos
      .filter((a) => a.ruta.startsWith('lote_limite.'))
      .map((a) => ({ nombre: a.ruta, datos: a.datos }));
    const vuelta = await leerLimite(partes, {
      crearDocumento: () => {
        throw new Error('no hace falta');
      },
    });
    /* Vuelve como UN polígono con un hueco: la exclusión está dentro del lote, y
       el lector clasifica por contención. Es la misma información, escrita como la
       lee cualquier SIG, y es lo que la app vuelve a separar en L02. */
    expect(vuelta.poligonos).toHaveLength(1);
    expect(vuelta.poligonos[0]?.huecos).toHaveLength(1);
    expect(vuelta.poligonos[0]?.nombre).toBe(null);
  });

  it('sin límite cargado no se escribe nada de más', async () => {
    const x = await exportar({
      mapa,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
      nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    expect(x.baseLimite).toBeUndefined();
    expect(x.archivos.every((a) => !a.ruta.includes('_limite'))).toBe(true);
  });
});

/* ========== el lote vecino no es de este trabajo (L02) ==========

   Segunda tanda de archivos reales: cuatro prescripciones, una por lote, y un
   .zip con los cuatro límites. Los lotes comparten el alambrado, así que la
   prescripción del lote 1 pisaba el lote 2 por unos metros cuadrados y la
   preselección se llevaba los dos. Con eso «hectáreas del lote» salía al doble
   (116,04 en vez de 58,65) y aparecían 57 ha «sin polígono» que no son del
   trabajo. Es lo que Gon vio: «sin polígono me aparecen muchas hectáreas pero
   eso sería falso». */

describe('qué lotes son de este trabajo', () => {
  /* Dos lotes de 1000 × 1000 m pegados: A de 0 a 1000, B de 1000 a 2000. */
  const loteA = lote(rect(0, 0, 1000, 1000), [], 1);
  const loteB = lote(rect(1000, 0, 1000, 1000), [], 2);

  it('pisar el alambrado por un metro no elige al vecino', () => {
    /* Cubre A entero y se mete 1 m en B: 0,1 ha sobre 100,1 ha tratadas, el 0,1 %. */
    const r: Registro = { numero: 1, tipo: 5, anillos: [rect(0, 0, 1001, 1000)] };
    expect(queSeSuperponen([r], [loteA, loteB], CONFIG.superposicionParaElegir)).toEqual([
      true,
      false,
    ]);
  });

  it('una prescripción repartida entre dos lotes elige los dos', () => {
    const r: Registro = { numero: 1, tipo: 5, anillos: [rect(500, 0, 1000, 1000)] };
    expect(queSeSuperponen([r], [loteA, loteB], CONFIG.superposicionParaElegir)).toEqual([
      true,
      true,
    ]);
  });

  it('sin el corte, el vecino entraba igual', () => {
    const r: Registro = { numero: 1, tipo: 5, anillos: [rect(0, 0, 1001, 1000)] };
    // fracción 0 = el criterio viejo, cualquier cruce por encima del ruido
    expect(queSeSuperponen([r], [loteA, loteB], 0)).toEqual([
      true,
      true,
    ]);
  });

  it('muchos manchones chicos suman y eligen el lote', () => {
    /* Diez manchones de 100 × 100 m (1 ha cada uno) en B, y uno grande en A.
       Ninguno llega solo al 1 % de lo tratado, pero juntos sí. */
    const registros: Registro[] = [
      { numero: 1, tipo: 5, anillos: [rect(0, 0, 1000, 1000)] },
      ...Array.from({ length: 10 }, (_, i) => ({
        numero: i + 2,
        tipo: 5,
        anillos: [rect(1100 + i * 20, 100, 100, 100)],
      })),
    ];
    expect(queSeSuperponen(registros, [loteA, loteB], CONFIG.superposicionParaElegir)).toEqual(
      [true, true],
    );
  });
});

/* ========== un punto no es una geometría rota (G04 contra G06) ==========

   Los mismos archivos traían mapas de rinde: 28.384 PUNTOS. Como un punto no
   tiene anillos, se contaba como geometría inválida y G04 bloqueaba con
   «28.384 de 28.384», además de mandar los 28.384 números de registro a la
   pantalla para marcarlos en el mapa. De los puntos habla G06. */

describe('puntos y líneas no son geometría rota', () => {
  it('un registro de puntos no deja problemas de geometría', () => {
    const puntos: Registro[] = [
      { numero: 1, tipo: 1, anillos: [] },
      { numero: 2, tipo: 1, anillos: [] },
    ];
    expect(revisarGeometria(puntos)).toEqual([]);
  });

  it('un polígono sin anillos sí es un problema', () => {
    expect(revisarGeometria([{ numero: 1, tipo: 5, anillos: [] }])).toEqual([
      { registro: 1, clase: 'sin-anillos', detalle: { clave: 'geo.sinAnillos' } },
    ]);
  });

  it('en un archivo mezclado solo se miran los polígonos', () => {
    const mezcla: Registro[] = [
      { numero: 1, tipo: 1, anillos: [] },
      { numero: 2, tipo: 5, anillos: [rect(0, 0, 100, 100)] },
    ];
    expect(revisarGeometria(mezcla)).toEqual([]);
  });
});
