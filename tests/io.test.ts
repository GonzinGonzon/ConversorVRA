/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Criterio de aceptación de M2: casos de prueba con archivos válidos, sin .prj,
   con coordenadas invertidas y con geometrías inválidas.

   Los archivos se generan acá con el escritor y se leen con el lector: si uno de
   los dos se rompe, la prueba lo marca. Son shapefiles de verdad, byte por byte. */

import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { ErrorDeFormato, leerShp, ES_POLIGONO, TIPO } from '../src/io/shp';
import { leerDbf } from '../src/io/dbf';
import { describir, esWgs84, leerPrj } from '../src/io/prj';
import { aHectareas, areaDelAnillo, revisarGeometria } from '../src/io/geometria';
import { areaDelRegistro } from '../src/io/partes';
import { abrirZip, armar, queFalta } from '../src/io/conjunto';
import { hectareasPorDosis, leerEntradas, resumirColumna } from '../src/io/leer';
import { buscarSolapes, prepararMedicion } from '../src/engine/limite/medir';
import { huella } from '../src/io/huella';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { CONFIG } from '../src/config/app';
import { decirDato } from '../src/i18n/formato';
import type { Campo } from '../src/io/dbf';
import type { Anillo } from '../src/io/shp';

const AREA = CONFIG.areaDeTrabajo;

const CAMPOS: Campo[] = [
  { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
  { nombre: 'dosis', tipo: 'N', largo: 9, decimales: 2 },
  { nombre: 'zona', tipo: 'C', largo: 10, decimales: 0 },
];

const cuadrado = (x: number, y: number, lado: number): Anillo => [
  [x, y],
  [x, y + lado],
  [x + lado, y + lado],
  [x + lado, y],
  [x, y],
];

function conjuntoSimple(op: { prj?: string | null; invertido?: boolean } = {}) {
  const base = cuadrado(-66, -33.5, 0.01);
  const anillo = op.invertido ? (base.map(([x, y]) => [y, x] as const) as Anillo) : base;
  const e = escribirShapefile(
    [{ anillos: [anillo], atributos: { ID: 1, dosis: 9, zona: 'a' } }],
    CAMPOS,
    { prj: op.prj === undefined ? WKT_WGS84 : op.prj },
  );
  const entradas = [
    { nombre: 'lote.shp', datos: e.shp },
    { nombre: 'lote.shx', datos: e.shx },
    { nombre: 'lote.dbf', datos: e.dbf },
  ];
  if (e.prj) entradas.push({ nombre: 'lote.prj', datos: e.prj });
  return entradas;
}

describe('caso 1: archivo válido', () => {
  it('se lee el .shp y el .dbf, y coinciden las cantidades', async () => {
    const l = await leerEntradas(conjuntoSimple(), { area: AREA });
    expect(l.shp.registros).toHaveLength(1);
    expect(l.dbf.filas).toHaveLength(1);
    expect(l.shp.tipoDeclarado).toBe(TIPO.poligono);
    expect(ES_POLIGONO(l.shp.registros[0]!.tipo)).toBe(true);
    expect(l.avisos).toEqual([]);
  });

  it('reconoce WGS84 desde el .prj', async () => {
    const l = await leerEntradas(conjuntoSimple(), { area: AREA });
    expect(l.esWgs84).toBe(true);
    expect(decirDato(l.crsTexto)).toContain('EPSG:4326');
  });

  it('conserva los nombres y tipos crudos de las columnas (regla P03)', async () => {
    const l = await leerEntradas(conjuntoSimple(), { area: AREA });
    expect(l.dbf.campos.map((c) => c.nombre)).toEqual(['ID', 'dosis', 'zona']);
    expect(l.dbf.campos.map((c) => c.tipo)).toEqual(['N', 'N', 'C']);
    expect(l.columnasNumericas.map((c) => c.nombre)).toEqual(['ID', 'dosis']);
  });

  it('no encuentra problemas de geometría', async () => {
    const l = await leerEntradas(conjuntoSimple(), { area: AREA });
    expect(l.problemas).toEqual([]);
  });

  it('calcula una huella SHA-256 de cada archivo', async () => {
    const l = await leerEntradas(conjuntoSimple(), { area: AREA });
    for (const ext of ['shp', 'shx', 'dbf', 'prj']) {
      expect(l.huellas[ext], `falta la huella de .${ext}`).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('la huella es reproducible: misma entrada, misma huella', async () => {
    const a = await huella(new Uint8Array([1, 2, 3]));
    const b = await huella(new Uint8Array([1, 2, 3]));
    const c = await huella(new Uint8Array([1, 2, 4]));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    // SHA-256 de los bytes 01 02 03, contrastado aparte con python hashlib y node crypto
    expect(a).toBe('039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81');
  });
});

describe('caso 2: falta el .prj', () => {
  it('se lee igual, pero el CRS queda sin declarar', async () => {
    const l = await leerEntradas(conjuntoSimple({ prj: null }), { area: AREA });
    expect(l.shp.registros).toHaveLength(1);
    expect(l.crs.clase).toBe('sin-prj');
    expect(l.esWgs84).toBe(false);
  });

  it('la app NO adivina el sistema de coordenadas (regla G02)', async () => {
    const l = await leerEntradas(conjuntoSimple({ prj: null }), { area: AREA });
    // aunque las coordenadas parezcan grados, no se concluye que sea WGS84
    expect(l.pareceGeografica).toBe(true);
    expect(l.esWgs84).toBe(false);
    expect(decirDato(l.crsTexto)).toBe('sin declarar');
  });

  it('si la persona lo declara, queda marcado como declarado a mano', async () => {
    const l = await leerEntradas(conjuntoSimple({ prj: null }), {
      area: AREA,
      crsDeclarado: { clase: 'declarado', nombre: 'WGS 84', epsg: 4326 },
    });
    expect(l.esWgs84).toBe(true);
    expect(decirDato(l.crsTexto)).toContain('declarado a mano');
  });

  it('un .prj proyectado no pasa por WGS84', () => {
    const crs = leerPrj('PROJCS["WGS_1984_UTM_Zone_20S",UNIT["Metre",1.0]]');
    expect(crs.clase).toBe('proyectado');
    expect(esWgs84(crs)).toBe(false);
    expect(decirDato(describir(crs))).toContain('proyectado');
  });

  it('un geográfico que no es WGS84 tampoco', () => {
    const crs = leerPrj('GEOGCS["GCS_Campo_Inchauspe",DATUM["D_Campo_Inchauspe"]]');
    expect(crs.clase).toBe('geografico');
    expect(esWgs84(crs)).toBe(false);
  });
});

describe('caso 3: coordenadas invertidas', () => {
  it('detecta que entrarían al área si se intercambian los ejes (regla G03)', async () => {
    const l = await leerEntradas(conjuntoSimple({ invertido: true }), { area: AREA });
    expect(l.area.dentro).toBe(false);
    expect(l.area.entraSiSeIntercambian).toBe(true);
  });

  it('un archivo bien orientado cae dentro del área', async () => {
    const l = await leerEntradas(conjuntoSimple(), { area: AREA });
    expect(l.area.dentro).toBe(true);
    expect(l.area.entraSiSeIntercambian).toBe(false);
  });

  it('no propone intercambiar cuando el archivo simplemente está en otro país', async () => {
    // Francia: ni entra en Argentina, ni entraría al intercambiar
    const e = escribirShapefile(
      [{ anillos: [cuadrado(2.3, 48.8, 0.01)], atributos: { ID: 1, dosis: 9, zona: 'a' } }],
      CAMPOS,
    );
    const l = await leerEntradas(
      [
        { nombre: 'x.shp', datos: e.shp },
        { nombre: 'x.shx', datos: e.shx },
        { nombre: 'x.dbf', datos: e.dbf },
      ],
      { area: AREA },
    );
    expect(l.area.dentro).toBe(false);
    expect(l.area.entraSiSeIntercambian).toBe(false);
  });
});

describe('caso 4: geometrías inválidas', () => {
  it('detecta un anillo que se cruza a sí mismo (regla G04)', () => {
    // un "moño": los dos tramos del medio se cruzan
    const mono: Anillo = [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
      [0, 0],
    ];
    const p = revisarGeometria([{ numero: 1, tipo: TIPO.poligono, anillos: [mono] }]);
    expect(p.map((x) => x.clase)).toContain('autointerseccion');
    expect(p[0]!.registro).toBe(1);
  });

  it('detecta un anillo que no cierra', () => {
    const abierto: Anillo = [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ];
    const p = revisarGeometria([{ numero: 3, tipo: TIPO.poligono, anillos: [abierto] }]);
    expect(p.map((x) => x.clase)).toContain('anillo-abierto');
    expect(p[0]!.registro).toBe(3);
  });

  it('detecta un anillo con muy pocos vértices', () => {
    const corto: Anillo = [
      [0, 0],
      [1, 1],
      [0, 0],
    ];
    const p = revisarGeometria([{ numero: 1, tipo: TIPO.poligono, anillos: [corto] }]);
    expect(p.map((x) => x.clase)).toContain('anillo-corto');
  });

  it('un cuadrado bien formado no da ningún problema', () => {
    expect(revisarGeometria([{ numero: 1, tipo: TIPO.poligono, anillos: [cuadrado(0, 0, 1)] }])).toEqual([]);
  });

  it('un .shp cortado dice en qué registro se cortó', () => {
    const e = escribirShapefile(
      [
        { anillos: [cuadrado(-66, -33.5, 0.01)], atributos: { ID: 1, dosis: 9, zona: 'a' } },
        { anillos: [cuadrado(-66, -33.4, 0.01)], atributos: { ID: 2, dosis: 6, zona: 'b' } },
      ],
      CAMPOS,
    );
    const cortado = e.shp.slice(0, e.shp.byteLength - 40);
    expect(() => leerShp(cortado.buffer as ArrayBuffer)).toThrowError('lee.shpCortado');
  });

  it('un archivo que no es un .shp se rechaza sin interpretarlo', () => {
    const basura = new Uint8Array(200);
    basura.fill(65);
    expect(() => leerShp(basura.buffer)).toThrowError('lee.noEsShp');
  });
});

describe('conjunto de archivos', () => {
  it('dice cuál falta y cómo pedirlo (regla G01)', () => {
    const e = escribirShapefile(
      [{ anillos: [cuadrado(-66, -33.5, 0.01)], atributos: { ID: 1, dosis: 9, zona: 'a' } }],
      CAMPOS,
    );
    const c = armar([
      { nombre: 'lote.shp', datos: e.shp },
      { nombre: 'lote.prj', datos: e.prj as Uint8Array },
    ]);
    expect(c.faltan).toEqual(['shx', 'dbf']);
    const dicho = decirDato(queFalta(c)!);
    expect(dicho).toContain('.shx');
    expect(dicho).toContain('.dbf');
  });

  it('un conjunto completo no reporta faltantes', () => {
    const c = armar(conjuntoSimple());
    expect(c.faltan).toEqual([]);
    expect(queFalta(c)).toBeNull();
  });

  it('lee un .zip y avisa si adentro hay más de un shapefile', () => {
    const uno = conjuntoSimple();
    const otro = escribirShapefile(
      [{ anillos: [cuadrado(-65, -33, 0.01)], atributos: { ID: 1, dosis: 1, zona: 'z' } }],
      CAMPOS,
    );
    const zip = zipSync({
      'lote.shp': uno[0]!.datos,
      'lote.shx': uno[1]!.datos,
      'lote.dbf': uno[2]!.datos,
      'lote.prj': uno[3]!.datos,
      'otro.shp': otro.shp,
      'otro.shx': otro.shx,
      'otro.dbf': otro.dbf,
    });
    const c = armar(abrirZip(zip));
    expect(c.faltan).toEqual([]);
    expect(c.otrosBase).toContain('otro');
  });

  it('ignora los metadatos de macOS dentro del .zip', () => {
    const uno = conjuntoSimple();
    const zip = zipSync({
      '__MACOSX/._lote.shp': new Uint8Array([1, 2, 3]),
      'lote.shp': uno[0]!.datos,
      'lote.shx': uno[1]!.datos,
      'lote.dbf': uno[2]!.datos,
    });
    const c = armar(abrirZip(zip));
    expect(c.base).toBe('lote');
    expect(c.faltan).toEqual([]);
  });

  it('un .zip sin ningún shapefile lo dice claro', () => {
    const zip = zipSync({ 'notas.txt': new Uint8Array([65, 66]) });
    expect(() => armar(abrirZip(zip))).toThrowError('lee.sinShapefile');
  });
});

describe('superficie', () => {
  /* El signo importa: un anillo horario (el exterior de un shapefile) tiene que dar
     área positiva. Esto se escribió porque una vez dio negativa y los demás tests no
     lo vieron: usaban valor absoluto. */
  it('un anillo exterior horario da superficie positiva', () => {
    expect(areaDelAnillo(cuadrado(-66, -33.5, 0.01))).toBeGreaterThan(0);
  });

  it('un anillo antihorario da superficie negativa, y por eso una isla resta', () => {
    const alReves = [...cuadrado(-66, -33.5, 0.01)].reverse() as Anillo;
    expect(areaDelAnillo(alReves)).toBeLessThan(0);
  });

  it('las hectáreas de un lote real son positivas', async () => {
    const l = await leerEntradas(loteDeEjemplo({ cuantos: 20 }), { area: AREA });
    expect(l.hectareasTotales).toBeGreaterThan(0);
    for (const ha of l.hectareasPorRegistro) expect(ha).toBeGreaterThan(0);
  });

  /* Contrastado contra la fórmula exacta del elipsoide WGS84, calculada aparte con
     Python. La versión anterior usaba una esfera de radio 6 378 137 m y daba 0,26 %
     de más en San Luis, 26 veces la tolerancia técnica de P-03. Lo encontró
     `docs/06` §5.5, que mide lo mismo para el área esférica de turf. */
  it('coincide con el área elipsoidal exacta, dentro de 1 en un millón', () => {
    const casos: [string, number, number][] = [
      ['San Luis', -33.5, 1030693.8259],
      ['Mendoza', -32.9, 1037646.2422],
      ['ecuador', 0, 1230907.2018],
    ];
    for (const [lugar, lat, esperado] of casos) {
      const medido = Math.abs(areaDelAnillo(cuadrado(-66, lat, 0.01)));
      const error = Math.abs(medido - esperado) / esperado;
      expect(error, `${lugar}: ${medido.toFixed(2)} contra ${esperado}`).toBeLessThan(1e-6);
    }
  });

  it('el error queda muy por debajo de la tolerancia técnica de P-03', () => {
    const exacto = 1030693.8259;
    const medido = Math.abs(areaDelAnillo(cuadrado(-66, -33.5, 0.01)));
    expect(Math.abs(medido - exacto) / exacto).toBeLessThan(CONFIG.toleranciaTecnica / 100);
  });

  it('un cuadrado de 0,01° en el ecuador mide lo esperado', () => {
    // 0,01° de arco son unos 1.113,2 m: el cuadrado ronda las 123,9 ha
    const ha = aHectareas(Math.abs(areaDelAnillo(cuadrado(0, 0, 0.01))));
    expect(ha).toBeGreaterThan(120);
    expect(ha).toBeLessThan(128);
  });

  it('la superficie se achica con la latitud', () => {
    const ecuador = Math.abs(areaDelAnillo(cuadrado(0, 0, 0.01)));
    const sanLuis = Math.abs(areaDelAnillo(cuadrado(-66, -33.5, 0.01)));
    expect(sanLuis).toBeLessThan(ecuador);
    // cos(33,5°) ≈ 0,834
    expect(sanLuis / ecuador).toBeCloseTo(0.834, 2);
  });

  it('una isla resta superficie al sumar los anillos', () => {
    const exterior = cuadrado(0, 0, 0.02);
    const isla = [...cuadrado(0.005, 0.005, 0.005)].reverse() as Anillo;
    const soloExterior = areaDelRegistro({ numero: 1, tipo: TIPO.poligono, anillos: [exterior] });
    const conIsla = areaDelRegistro({ numero: 1, tipo: TIPO.poligono, anillos: [exterior, isla] });
    expect(conIsla).toBeGreaterThan(0);
    expect(conIsla).toBeLessThan(soloExterior);
  });
});

describe('columna de dosis', () => {
  it('resume valores, vacíos y distintos', async () => {
    const l = await leerEntradas(loteDeEjemplo({ cuantos: 9 }), { area: AREA });
    const r = resumirColumna(l, 'dosis');
    expect(r.distintos).toEqual([6, 9, 12]);
    expect(r.vacios).toBe(0);
    expect(r.negativos).toBe(0);
    expect(r.minimo).toBe(6);
    expect(r.maximo).toBe(12);
  });

  it('reparte las hectáreas por dosis', async () => {
    const l = await leerEntradas(loteDeEjemplo({ cuantos: 9 }), { area: AREA });
    const porDosis = hectareasPorDosis(l, resumirColumna(l, 'dosis'));
    expect(porDosis.map((x) => x.dosis)).toEqual([6, 9, 12]);
    const suma = porDosis.reduce((a, b) => a + b.hectareas, 0);
    expect(suma).toBeCloseTo(l.hectareasTotales, 6);
  });
});

describe('lote de ejemplo', () => {
  it('es un shapefile real que pasa por el lector', async () => {
    const l = await leerEntradas(loteDeEjemplo(), { area: AREA });
    expect(l.shp.registros).toHaveLength(312);
    expect(l.dbf.filas).toHaveLength(312);
    expect(l.esWgs84).toBe(true);
    expect(l.problemas).toEqual([]);
    expect(l.area.dentro).toBe(true);
    expect(l.avisos).toEqual([]);
  });

  /* Lo encontro la regla G07 al correr la app: el lote de ejemplo tiraba los
     manchones al azar y varios se pisaban, asi que bloqueaba el paso. Un lote
     para aprender el flujo no puede frenarlo. */
  it('ningun manchon se pisa con otro', async () => {
    const l = await leerEntradas(loteDeEjemplo(), { area: AREA });
    const c = prepararMedicion(l.shp.registros, [], []);
    const solapes = buscarSolapes(
      c,
      l.shp.registros.map((r) => r.numero),
      resumirColumna(l, 'dosis').valores.map((d) => [d]),
    );
    expect(solapes.map((s) => `${s.a}-${s.b}`), 'hay manchones superpuestos').toEqual([]);
    /* Es la prueba más cara de todo el conjunto: compara 312 polígonos contra sí
       mismos, que son unas 48.000 intersecciones. Sola tarda ~2 s; con todos los
       archivos corriendo en paralelo pasa de los 5 s por defecto y el conjunto
       fallaba por tiempo, no por resultado. */
  }, 20000);

  it('es el mismo en cada corrida: la huella no cambia', async () => {
    const a = await huella(loteDeEjemplo()[0]!.datos);
    const b = await huella(loteDeEjemplo()[0]!.datos);
    expect(a).toBe(b);
  });

  it('la variante sin .prj y la de ejes invertidos sirven para probar los avisos', async () => {
    const sinPrj = await leerEntradas(loteDeEjemplo({ cuantos: 5, sinPrj: true }), { area: AREA });
    expect(sinPrj.crs.clase).toBe('sin-prj');

    const invertido = await leerEntradas(loteDeEjemplo({ cuantos: 5, ejesInvertidos: true }), {
      area: AREA,
    });
    expect(invertido.area.entraSiSeIntercambian).toBe(true);
  });
});

describe('dbf', () => {
  it('un campo vacío es vacío, no cero (regla G05)', () => {
    const campos: Campo[] = [{ nombre: 'dosis', tipo: 'N', largo: 8, decimales: 2 }];
    const e = escribirShapefile(
      [
        { anillos: [cuadrado(-66, -33.5, 0.01)], atributos: { dosis: 0 } },
        { anillos: [cuadrado(-66, -33.4, 0.01)], atributos: {} },
      ],
      campos,
    );
    const d = leerDbf(e.dbf.buffer as ArrayBuffer);
    expect(d.filas[0]!['dosis']).toBe(0);
    expect(d.filas[1]!['dosis']).toBeNull();
  });

  it('no deja escribir un nombre de columna de más de 10 caracteres', () => {
    const campos: Campo[] = [{ nombre: 'dosis_aplicada', tipo: 'N', largo: 8, decimales: 2 }];
    let error: unknown = null;
    try {
      escribirShapefile([{ anillos: [cuadrado(0, 0, 1)], atributos: { dosis_aplicada: 1 } }], campos);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorDeFormato);
    const { mensaje, detalle } = error as ErrorDeFormato;
    expect(decirDato(mensaje)).toContain('dosis_aplicada');
    // el límite concreto va en el detalle, que es lo que se le muestra a la persona
    expect(decirDato(detalle!)).toContain('10 caracteres');
  });
});
