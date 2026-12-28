/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Criterio de aceptación de M3: cada regla tiene prueba con un caso que bloquea y
   otro que pasa, y el caso de ejemplo (312 polígonos contra un límite de 50) da el
   hallazgo P04.

   Las reglas se prueban armando un contexto a mano, sin montar la app: si una regla
   necesitara la pantalla para decidir, no se podría escribir esta prueba. */

import { describe, expect, it } from 'vitest';
import { auditar, bloqueos, resumenParaElInforme } from '../src/engine/motor';
import { CON_ESTRELLA, REGLAS, totalDeProducto } from '../src/engine/reglas';
import type { Contexto } from '../src/engine/contexto';
import { leerEntradas, resumirColumna, type Lectura } from '../src/io/leer';
import { delProducto, mapaDe, medir } from '../src/engine/mapa';
import { entornoDe } from '../src/app/auditoria';
import { ESTADO_INICIAL } from '../src/app/flujo';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { CONFIG } from '../src/config/app';
import { PERFILES, PERFILES_RECHAZADOS, perfilPorId } from '../src/profiles/cargar';
import { validarPerfil, type Perfil } from '../src/profiles/esquema';
import type { Campo } from '../src/io/dbf';
import type { Anillo } from '../src/io/shp';
import { cargar, IDIOMAS, type Clave } from '../src/i18n/index';

const AREA = CONFIG.areaDeTrabajo;

const CAMPOS: Campo[] = [
  { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
  { nombre: 'dosis', tipo: 'N', largo: 9, decimales: 2 },
];

const cuadrado = (x: number, y: number, lado: number): Anillo => [
  [x, y],
  [x, y + lado],
  [x + lado, y + lado],
  [x + lado, y],
  [x, y],
];

/** Un archivo mínimo y sano, para que cada prueba cambie solo lo que quiere probar. */
async function lecturaSana(
  op: { dosis?: (number | string | undefined)[]; campos?: Campo[]; prj?: string | null; base?: string } = {},
): Promise<Lectura> {
  const dosis = op.dosis ?? [6, 9, 12];
  const campos = op.campos ?? CAMPOS;
  const e = escribirShapefile(
    dosis.map((d, i) => ({
      anillos: [cuadrado(-66 + i * 0.02, -33.5, 0.01)],
      atributos: d === undefined ? { ID: i + 1 } : { ID: i + 1, dosis: d },
    })),
    campos,
    { prj: op.prj === undefined ? WKT_WGS84 : op.prj },
  );
  const base = op.base ?? 'lote';
  const entradas = [
    { nombre: `${base}.shp`, datos: e.shp },
    { nombre: `${base}.shx`, datos: e.shx },
    { nombre: `${base}.dbf`, datos: e.dbf },
  ];
  if (e.prj) entradas.push({ nombre: `${base}.prj`, datos: e.prj });
  return leerEntradas(entradas, { area: AREA });
}

function contexto(l: Lectura, extra: Partial<Contexto> = {}): Contexto {
  const columna = extra.columna ?? 'dosis';
  const tieneColumna = l.dbf.campos.some((c) => c.nombre === columna);
  const resumen = tieneColumna ? resumirColumna(l, columna) : null;
  const mapa = extra.mapa ?? mapaDe(l, [resumen]);
  const base: Contexto = {
    lectura: l,
    mapa,
    cifras: medir(mapa),
    productos: [],
    resumenes: [],
    indiceProducto: 0,
    distanciaSurco: null,
    perfil: null,
    columna,
    resumen,
    unidad: 'L/ha',
    clase: 'mezcla',
    fueraDeZona: 0,
    totalEsperado: null,
    marbeteMinimo: null,
    marbeteMaximo: null,
    umbralBalance: CONFIG.umbralBalance,
    areaDeTrabajo: AREA,
    limite: { clase: 'no-cargado' },
    solapesSinComparar: [],
    solapes: [],
    midiendoLimite: false,
    anchoDeTrabajo: null,
    fechaDelDato: null,
    hoy: '2026-12-23',
    excedenteTolerado: CONFIG.excedenteTolerado,
    superposicionMinima: CONFIG.superposicionMinima,
    salteados: new Set(),
    modoExperto: false,
    tarea: 'pulverizacion' as const,
    ...extra,
  };

  /* Los productos salen de los campos YA mezclados con `extra`: si no, una prueba
     que pisa `unidad` se la encontraría otra vez al correr una regla por producto,
     porque el motor lee el producto y no los campos sueltos. */
  return {
    ...base,
    productos: extra.productos ?? [
      {
        columna: base.columna,
        unidad: base.unidad,
        distanciaSurco: base.distanciaSurco,
        incremento: null,
        clase: base.clase,
        fueraDeZona: base.fueraDeZona,
        totalEsperado: base.totalEsperado,
        marbeteMinimo: base.marbeteMinimo,
        marbeteMaximo: base.marbeteMaximo,
      },
    ],
    resumenes: extra.resumenes ?? [base.resumen],
  };
}

/* Estas pruebas miran solo las reglas de la prescripcion: las del limite tienen
   su propio archivo. Por eso se le pasa REGLAS y no el catalogo completo. */
const sevDe = (c: Contexto, id: string) =>
  auditar(c, REGLAS).hallazgos.find((h) => h.id === id)?.sev;

/** Un perfil de prueba: declara todo, para poder probar las reglas de perfil. */
const PERFIL_COMPLETO: Perfil = {
  id: 'prueba-completo',
  version: '0.1.0',
  marca: 'Prueba',
  modelos: ['Completo'],
  tipo: 'monitor',
  salida: { formatos: ['shapefile'], carpeta: 'PRUEBA/Rx', largoNombre: 8 },
  geometria: { crs: 4326, multiparte: true, limite: { unidad: 'objetos', valor: 50 } },
  atributos: { columnaDosis: 'dosis', unidad: 'L/ha', minimo: 5, maximo: 15 },
  ceroYFueraDeZona: { aceptaCero: false, cortaFueraDeZona: true },
  requisitosExternos: ['desbloqueo de dosis variable'],
  fuentes: [{ tipo: 'prueba-propia', nombre: 'perfil inventado solo para las pruebas' }],
  verificacion: { estado: 'documentado' },
};

/* ==================== el catálogo ==================== */

describe('catálogo de reglas', () => {
  it('están las 15 con ★ de docs/01 §5', () => {
    const ids = REGLAS.map((r) => r.id);
    for (const id of CON_ESTRELLA) expect(ids, `falta la regla ${id}`).toContain(id);
    expect(CON_ESTRELLA).toHaveLength(15);
  });

  it('ninguna regla se repite y todas dicen qué miran', () => {
    const ids = REGLAS.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of REGLAS) expect(r.que.length, `${r.id} no dice qué mira`).toBeGreaterThan(10);
  });
});

/* ==================== una por una ==================== */

describe('G01 · archivo completo', () => {
  it('bloquea si falta el .prj y el equipo pide un sistema de coordenadas', async () => {
    const l = await lecturaSana({ prj: null });
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'G01')).toBe('bloquea');
  });

  it('pasa con el conjunto completo', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'G01')).toBeUndefined();
  });

  it('baja a advertencia si la persona declaró el sistema a mano', async () => {
    const l = await leerEntradasDeclarando();
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'G01')).toBe('advierte');
  });
});

async function leerEntradasDeclarando(): Promise<Lectura> {
  const e = escribirShapefile(
    [{ anillos: [cuadrado(-66, -33.5, 0.01)], atributos: { ID: 1, dosis: 9 } }],
    CAMPOS,
    { prj: null },
  );
  return leerEntradas(
    [
      { nombre: 'lote.shp', datos: e.shp },
      { nombre: 'lote.shx', datos: e.shx },
      { nombre: 'lote.dbf', datos: e.dbf },
    ],
    { area: AREA, crsDeclarado: { clase: 'declarado', nombre: 'WGS 84', epsg: 4326 } },
  );
}

describe('G02 · sistema de coordenadas', () => {
  it('bloquea sin .prj', async () => {
    expect(sevDe(contexto(await lecturaSana({ prj: null })), 'G02')).toBe('bloquea');
  });

  it('bloquea si no es WGS84', async () => {
    const l = await lecturaSana({ prj: 'GEOGCS["GCS_Campo_Inchauspe",DATUM["D_Campo_Inchauspe"]]' });
    expect(sevDe(contexto(l), 'G02')).toBe('bloquea');
  });

  it('pasa con WGS84', async () => {
    expect(sevDe(contexto(await lecturaSana()), 'G02')).toBeUndefined();
  });

  /* M9, bloque 1. `proj4` cambia el datum solo si los parámetros están en el WKT
     (ADR 0003); sin ellos devuelve el punto donde estaba. Ofrecer «reproyectar»
     ahí es ofrecer algo que no funciona, y son 98 m que no avisa nadie. */
  describe('el datum decide si reproyectar sirve de algo', () => {
    const CAMPO_SIN =
      'GEOGCS["GCS_Campo_Inchauspe",DATUM["D_Campo_Inchauspe",SPHEROID["International_1924",6378388.0,297.0]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
    const CAMPO_CON =
      'GEOGCS["Campo Inchauspe",DATUM["Campo_Inchauspe",SPHEROID["International 1924",6378388,297],TOWGS84[-148,136,90,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]';
    const POSGAR_SIN =
      'GEOGCS["GCS_POSGAR_1998",DATUM["D_POSGAR_1998",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
    const RARO =
      'GEOGCS["GCS_Datum_Que_No_Medimos",DATUM["D_Datum_Que_No_Medimos",SPHEROID["International_1924",6378388.0,297.0]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

    it('Campo Inchauspe sin parámetros bloquea y manda a rehacer el archivo', async () => {
      const h = auditar(contexto(await lecturaSana({ prj: CAMPO_SIN }))).hallazgos.find(
        (x) => x.id === 'G02',
      );
      expect(h?.sev).toBe('bloquea');
      // no manda a reparaciones: la reparación no haría nada
      expect(h?.resolverEn).toBe('archivo');
      expect(h?.vars).toMatchObject({ d: 'Campo Inchauspe', m: 98 });
    });

    it('y no se ofrece la reparación de reproyectar', async () => {
      const l = await lecturaSana({ prj: CAMPO_SIN });
      expect(entornoDe({ ...ESTADO_INICIAL, lectura: l }).wktOrigen).toBeUndefined();
    });

    it('con los parámetros escritos sí se ofrece', async () => {
      const l = await lecturaSana({ prj: CAMPO_CON });
      expect(entornoDe({ ...ESTADO_INICIAL, lectura: l }).wktOrigen).toBe(CAMPO_CON);
      expect(sevDe(contexto(l), 'G02')).toBe('bloquea');
    });

    it('POSGAR sin parámetros no bloquea: está medido y coincide', async () => {
      const h = auditar(contexto(await lecturaSana({ prj: POSGAR_SIN }))).hallazgos.find(
        (x) => x.id === 'G02',
      );
      expect(h?.sev).toBe('informa');
      expect(h?.vars).toMatchObject({ d: 'POSGAR 98' });
    });

    /* Regla 5: lo que no está medido no se deduce. */
    it('un datum que no medimos bloquea y lo dice, sin suponer', async () => {
      const h = auditar(contexto(await lecturaSana({ prj: RARO }))).hallazgos.find(
        (x) => x.id === 'G02',
      );
      expect(h?.sev).toBe('bloquea');
      expect(h?.titulo).toBe('crsDatumDesconocidoT');
      expect(h?.resolverEn).toBe('archivo');
    });
  });
});

describe('G03 · coordenadas en el área de trabajo', () => {
  it('bloquea si los ejes parecen invertidos', async () => {
    const l = await leerEntradas(loteDeEjemplo({ cuantos: 10, ejesInvertidos: true }), { area: AREA });
    expect(sevDe(contexto(l), 'G03')).toBe('bloquea');
  });

  it('advierte si cae fuera del área sin ser un problema de ejes', async () => {
    const e = escribirShapefile(
      [{ anillos: [cuadrado(2.3, 48.8, 0.01)], atributos: { ID: 1, dosis: 9 } }],
      CAMPOS,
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
    expect(sevDe(contexto(l), 'G03')).toBe('advierte');
  });

  it('pasa con un lote de San Luis', async () => {
    expect(sevDe(contexto(await lecturaSana()), 'G03')).toBeUndefined();
  });
});

describe('G04 · geometrías válidas', () => {
  it('bloquea con un anillo que se cruza', async () => {
    const mono: Anillo = [
      [-66, -33.5],
      [-65.99, -33.49],
      [-65.99, -33.5],
      [-66, -33.49],
      [-66, -33.5],
    ];
    const e = escribirShapefile([{ anillos: [mono], atributos: { ID: 1, dosis: 9 } }], CAMPOS);
    const l = await leerEntradas(
      [
        { nombre: 'x.shp', datos: e.shp },
        { nombre: 'x.shx', datos: e.shx },
        { nombre: 'x.dbf', datos: e.dbf },
        { nombre: 'x.prj', datos: e.prj as Uint8Array },
      ],
      { area: AREA },
    );
    expect(sevDe(contexto(l), 'G04')).toBe('bloquea');
  });

  it('pasa con geometrías sanas', async () => {
    expect(sevDe(contexto(await lecturaSana()), 'G04')).toBeUndefined();
  });
});

describe('G05 · columna de dosis', () => {
  it('bloquea si no se eligió ninguna columna', async () => {
    expect(sevDe(contexto(await lecturaSana(), { columna: '' }), 'G05')).toBe('bloquea');
  });

  it('bloquea si la columna no es numérica', async () => {
    const campos: Campo[] = [
      { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
      { nombre: 'dosis', tipo: 'C', largo: 10, decimales: 0 },
    ];
    const l = await lecturaSana({ campos, dosis: ['alta', 'media', 'baja'] });
    expect(sevDe(contexto(l), 'G05')).toBe('bloquea');
  });

  it('bloquea si hay vacíos', async () => {
    const l = await lecturaSana({ dosis: [6, undefined, 12] });
    expect(sevDe(contexto(l), 'G05')).toBe('bloquea');
  });

  it('bloquea si hay negativos', async () => {
    const l = await lecturaSana({ dosis: [6, -2, 12] });
    expect(sevDe(contexto(l), 'G05')).toBe('bloquea');
  });

  it('pasa con una columna numérica completa', async () => {
    expect(sevDe(contexto(await lecturaSana()), 'G05')).toBeUndefined();
  });
});

describe('G06 · solo polígonos', () => {
  it('pasa con un shapefile de polígonos', async () => {
    expect(sevDe(contexto(await lecturaSana()), 'G06')).toBeUndefined();
  });
});

describe('P01 · dónde va el archivo', () => {
  it('informa la carpeta cuando el perfil la declara', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'P01')).toBe('informa');
  });

  it('no se puede verificar si el perfil no declara carpeta', async () => {
    const l = await lecturaSana();
    // se arma sin la clave, no con la clave en undefined: el esquema distingue
    // «el perfil no lo declara» de «lo declara vacío»
    const { carpeta: _, ...salidaSinCarpeta } = PERFIL_COMPLETO.salida;
    const sinCarpeta: Perfil = { ...PERFIL_COMPLETO, salida: salidaSinCarpeta };
    const a = auditar(contexto(l, { perfil: sinCarpeta }), REGLAS);
    expect(a.noVerificables.map((x) => x.id)).toContain('P01');
  });
});

describe('P02 · largo del nombre', () => {
  /* Informa y no bloquea: el archivo no sale con ese nombre. Al exportar se arma uno
     nuevo y se acorta a lo que acepta el equipo (D-266). */
  it('informa si el nombre se pasa del límite del equipo', async () => {
    const l = await lecturaSana({ base: 'un_nombre_larguisimo' });
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'P02')).toBe('informa');
  });

  it('pasa con un nombre corto', async () => {
    const l = await lecturaSana({ base: 'lote' });
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'P02')).toBeUndefined();
  });
});

describe('P03 · nombres de columna', () => {
  /* Informa en los tres casos: al exportar, la columna de dosis se acorta y se escribe
     con el nombre que espera el equipo. Bloquear dejaba sin salida a quien armó su
     propio equipo: no hay ninguna reparación que renombre (D-266). */
  it('informa si una columna pasa los 10 caracteres del .dbf', async () => {
    // el escritor no deja crear esos nombres, así que se arma el caso en el lector
    const l = await lecturaSana();
    const conLargo = {
      ...l,
      dbf: { ...l.dbf, campos: [...l.dbf.campos, { nombre: 'dosis_aplicada', tipo: 'N', largo: 9, decimales: 2 }] },
    };
    expect(sevDe(contexto(conLargo), 'P03')).toBe('informa');
  });

  it('informa si la columna no se llama como espera el equipo', async () => {
    const l = await lecturaSana();
    const otroNombre: Perfil = {
      ...PERFIL_COMPLETO,
      atributos: { ...PERFIL_COMPLETO.atributos, columnaDosis: 'RATE' },
    };
    const h = auditar(contexto(l, { perfil: otroNombre })).hallazgos.find((x) => x.id === 'P03');
    expect(h).toMatchObject({ sev: 'informa', vars: { v: 'dosis', max: 'RATE' } });
    expect(h?.resolverEn).toBeUndefined();
  });

  it('pasa cuando coincide', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'P03')).toBeUndefined();
  });

  /* Hay terminales que te dejan elegir la columna al importar y se desentienden
     del resto. Ahí un nombre distinto no impide nada, y bloquear seria frenar un
     archivo que iba a andar (Gon, 01-12-2026: «que no coincida exactamente la
     estructura de tablas no quiere decir que no funcione»). */
  it('si el equipo deja elegir la columna, informa en vez de bloquear', async () => {
    const l = await lecturaSana();
    const elige: Perfil = {
      ...PERFIL_COMPLETO,
      atributos: { ...PERFIL_COMPLETO.atributos, columnaDosis: 'RATE', eligeColumna: true },
    };
    const h = auditar(contexto(l, { perfil: elige })).hallazgos.find((x) => x.id === 'P03');
    expect(h?.sev).toBe('informa');
    // dice cual trae el archivo y cual elegir en la pantalla del equipo
    expect(h?.vars).toMatchObject({ v: 'dosis', max: 'RATE' });
    // y no manda a reparaciones: no hay nada que reparar
    expect(h?.resolverEn).toBeUndefined();
  });

  it('el largo de 10 caracteres se informa aunque el equipo deje elegir', async () => {
    const l = await lecturaSana();
    const conLargo = {
      ...l,
      dbf: { ...l.dbf, campos: [...l.dbf.campos, { nombre: 'dosis_aplicada', tipo: 'N', largo: 9, decimales: 2 }] },
    };
    const elige: Perfil = {
      ...PERFIL_COMPLETO,
      atributos: { ...PERFIL_COMPLETO.atributos, eligeColumna: true },
    };
    // el limite de 10 es del formato .dbf, no del equipo
    const h = auditar(contexto(conLargo, { perfil: elige })).hallazgos.find((x) => x.id === 'P03');
    expect(h).toMatchObject({ sev: 'informa', titulo: 'rP03largoT' });
  });
});

describe('P04 · límite de polígonos (el caso de docs/01 §13)', () => {
  /* El Cuffia traía 50 objetos, pero esa cifra la sostenía una sola fuente que
     Gon pidió sacar el 01-12-2026, así que el dato se fue con ella (regla 6, D-143).
     El caso de aceptación sigue siendo el mismo —312 polígonos contra un límite de
     50— y por eso el límite se arma acá, que es donde se está probando la REGLA y
     no el perfil. */
  const CON_LIMITE_50: Perfil = {
    ...(perfilPorId('cuffia-ag9500') as Perfil),
    geometria: { limite: { unidad: 'objetos', valor: 50 } },
  };

  it('312 polígonos contra un límite de 50 da el hallazgo P04 y bloquea', async () => {
    const l = await leerEntradas(loteDeEjemplo(), { area: AREA });
    const c = contexto(l, { perfil: CON_LIMITE_50 });
    const h = auditar(c).hallazgos.find((x) => x.id === 'P04');
    expect(h?.sev).toBe('bloquea');
    expect(h?.vars).toMatchObject({ n: 312, max: 50 });
  });

  it('pasa si el mapa entra en el límite', async () => {
    const l = await leerEntradas(loteDeEjemplo({ cuantos: 20 }), { area: AREA });
    expect(sevDe(contexto(l, { perfil: CON_LIMITE_50 }), 'P04')).toBe('listo');
  });

  it('un equipo sin límite relevado no se da por bueno: queda sin verificar', async () => {
    const l = await leerEntradas(loteDeEjemplo(), { area: AREA });
    const a = auditar(contexto(l, { perfil: perfilPorId('trimble-fmx-tmx2050') }), REGLAS);
    expect(a.noVerificables.map((x) => x.id)).toContain('P04');
    expect(a.hallazgos.find((h) => h.id === 'P04')).toBeUndefined();
  });

  it('dice la palabra de lo que contó, no siempre «polígonos»', async () => {
    /* P04 cuenta objetos, partes o vértices según lo que mire el equipo, pero hasta
       el 09-12-2026 el texto decía «polígonos» en los tres casos: contaba bien y
       nombraba mal (D-188, cierra P-70). No se veía porque el único perfil con
       límite mide en objetos, así que el error esperaba al primer equipo que midiera
       distinto.

       Se comprueba contra el diccionario y no contra la clave: una clave nueva que
       apuntara al texto viejo pasaría una prueba de claves y seguiría diciendo la
       palabra equivocada en pantalla. */
    const l = await lecturaSana();
    const esperado = {
      objetos: /polígonos|polygons/i,
      partes: /partes|parts/i,
      vertices: /vértices|vertices/i,
    } as const;

    for (const unidad of ['objetos', 'partes', 'vertices'] as const) {
      const perfil: Perfil = {
        ...PERFIL_COMPLETO,
        geometria: { ...PERFIL_COMPLETO.geometria, limite: { unidad, valor: 1 } },
      };
      const h = auditar(contexto(l, { perfil }), REGLAS).hallazgos.find((x) => x.id === 'P04');
      expect(h?.sev, unidad).toBe('bloquea');

      for (const idioma of IDIOMAS) {
        const d = await cargar(idioma);
        const donde = `${unidad} / ${idioma}`;
        const titulo = d[h?.titulo as Clave];
        const detalle = d[h?.detalle as Clave];
        expect(titulo, donde).toMatch(esperado[unidad]);
        expect(detalle, donde).toMatch(esperado[unidad]);
        for (const otra of ['objetos', 'partes', 'vertices'] as const) {
          if (otra === unidad) continue;
          expect(titulo, `${donde} nombra ${otra}`).not.toMatch(esperado[otra]);
        }
        /* El detalle pasa {n} y {max}: ningún otro marcador puede quedar crudo. */
        expect(detalle.replace('{n}', '1').replace('{max}', '1'), donde).not.toMatch(/\{\w+\}/);
      }
    }
  });

  it('cuenta vértices si el equipo mide por vértices', async () => {
    const l = await lecturaSana();
    const porVertices: Perfil = {
      ...PERFIL_COMPLETO,
      geometria: { ...PERFIL_COMPLETO.geometria, limite: { unidad: 'vertices', valor: 10 } },
    };
    // 3 polígonos de 5 vértices = 15, por encima de 10
    expect(sevDe(contexto(l, { perfil: porVertices }), 'P04')).toBe('bloquea');
  });

  it('saltear el bloqueo en modo experto lo baja a advertencia', async () => {
    const l = await leerEntradas(loteDeEjemplo(), { area: AREA });
    const c = contexto(l, {
      perfil: CON_LIMITE_50,
      salteados: new Set(['P04']),
      modoExperto: true,
      tarea: 'pulverizacion' as const,
    });
    expect(sevDe(c, 'P04')).toBe('advierte');
  });
});

describe('P05 · cero y fuera de zona', () => {
  it('advierte si hay dosis cero y el equipo no la acepta', async () => {
    const l = await lecturaSana({ dosis: [0, 9, 12] });
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'P05')).toBe('advierte');
  });

  it('pasa si no hay dosis cero', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'P05')).toBeUndefined();
  });

  it('no se puede verificar si el perfil no declara la política', async () => {
    const l = await lecturaSana({ dosis: [0, 9, 12] });
    const a = auditar(contexto(l, { perfil: perfilPorId('cuffia-ag9500') }), REGLAS);
    expect(a.noVerificables.map((x) => x.id)).toContain('P05');
  });
});

describe('P06 · requisitos previos', () => {
  it('advierte con la lista cuando el perfil la trae', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'P06')).toBe('advierte');
  });

  it('no dice nada si el perfil no declara requisitos', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: perfilPorId('cuffia-ag9500') }), 'P06')).toBeUndefined();
  });
});

describe('P09 · unidad de la dosis', () => {
  it('bloquea si falta la unidad', async () => {
    expect(sevDe(contexto(await lecturaSana(), { unidad: '' }), 'P09')).toBe('bloquea');
  });

  it('bloquea si no es la que pide el equipo', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO, unidad: 'kg/ha' }), 'P09')).toBe('bloquea');
  });

  it('pasa si coincide', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO, unidad: 'L/ha' }), 'P09')).toBeUndefined();
  });
});

/* P11 es la única regla que mira si el equipo puede leer lo que la app escribe.
   Las otras revisan el contenido del archivo; esta revisa el formato del archivo
   entero, que es lo que no se puede arreglar desde acá (P-52, D-192). */
describe('P11 · el equipo acepta el formato que la app escribe', () => {
  const conFormatos = (formatos: Perfil['salida']['formatos']): Perfil => ({
    ...PERFIL_COMPLETO,
    salida: { ...PERFIL_COMPLETO.salida, ...(formatos ? { formatos } : {}) },
  });

  const sinFormatos = (): Perfil => {
    const { formatos: _, ...resto } = PERFIL_COMPLETO.salida;
    return { ...PERFIL_COMPLETO, salida: resto };
  };

  it('bloquea si el perfil declara un formato que la app no escribe', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: conFormatos(['geotiff']) }), 'P11')).toBe('bloquea');
  });

  it('pasa si declara shapefile', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: conFormatos(['shapefile']) }), 'P11')).toBeUndefined();
  });

  it('pasa si declara varios y shapefile es uno de ellos', async () => {
    const l = await lecturaSana();
    const p = conFormatos(['iso-xml', 'shapefile']);
    expect(sevDe(contexto(l, { perfil: p }), 'P11')).toBeUndefined();
  });

  it('sin formatos en el perfil queda SIN EVALUAR, no aprobada', async () => {
    /* La diferencia importa: «no se pudo comprobar» y «está bien» no son lo mismo,
       y hoy la mayoría de los perfiles no declara formatos. */
    const l = await lecturaSana();
    const a = auditar(contexto(l, { perfil: sinFormatos() }), REGLAS);
    expect(a.hallazgos.some((h) => h.id === 'P11')).toBe(false);
    expect(a.noVerificables.filter((x) => x.id === 'P11').map((x) => x.campo)).toEqual([
      'salida.formatos',
    ]);
  });

  it('el texto dice los dos formatos, en los tres idiomas', async () => {
    const l = await lecturaSana();
    const h = auditar(contexto(l, { perfil: conFormatos(['geotiff']) }), REGLAS).hallazgos.find(
      (x) => x.id === 'P11',
    );
    expect(h).toBeDefined();
    for (const idioma of IDIOMAS) {
      const d = await cargar(idioma);
      let texto = d[h!.detalle as Clave];
      for (const [clave, valor] of Object.entries(h!.vars ?? {})) {
        texto = texto.replace(new RegExp(`\{${clave}\}`, 'g'), String(valor));
      }
      expect(texto, idioma).toContain('iso-xml');
      expect(texto, idioma).toContain('shapefile');
      /* Que no quede ningún marcador sin reemplazar. */
      expect(texto, idioma).not.toMatch(/\{\w+\}/);
    }
  });
});

describe('M04 · rango del equipo', () => {
  it('advierte si una dosis se pasa del máximo', async () => {
    const l = await lecturaSana({ dosis: [6, 9, 40] });
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'M04')).toBe('advierte');
  });

  it('advierte si una dosis queda por debajo del mínimo', async () => {
    const l = await lecturaSana({ dosis: [1, 9, 12] });
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'M04')).toBe('advierte');
  });

  it('pasa si todas entran en el rango', async () => {
    const l = await lecturaSana({ dosis: [6, 9, 12] });
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'M04')).toBeUndefined();
  });
});

describe('A03 · las dosis entran en el rango del marbete', () => {
  const marbete = (min: number | null, max: number | null) => ({
    marbeteMinimo: min,
    marbeteMaximo: max,
  });

  it('advierte si una dosis se pasa del máximo', async () => {
    const l = await lecturaSana({ dosis: [6, 9, 40] });
    expect(sevDe(contexto(l, marbete(5, 15)), 'A03')).toBe('advierte');
  });

  it('advierte si una dosis queda por debajo del mínimo', async () => {
    const l = await lecturaSana({ dosis: [1, 9, 12] });
    expect(sevDe(contexto(l, marbete(5, 15)), 'A03')).toBe('advierte');
  });

  it('pasa si todas entran en el rango', async () => {
    const l = await lecturaSana({ dosis: [6, 9, 12] });
    expect(sevDe(contexto(l, marbete(5, 15)), 'A03')).toBeUndefined();
  });

  it('con solo el mínimo, juzga solo por abajo', async () => {
    const l = await lecturaSana({ dosis: [1, 9, 400] });
    expect(sevDe(contexto(l, marbete(5, null)), 'A03')).toBe('advierte');
    const alto = await lecturaSana({ dosis: [9, 12, 400] });
    expect(sevDe(contexto(alto, marbete(5, null)), 'A03')).toBeUndefined();
  });

  it('con solo el máximo, juzga solo por arriba', async () => {
    const l = await lecturaSana({ dosis: [1, 9, 40] });
    expect(sevDe(contexto(l, marbete(null, 15)), 'A03')).toBe('advierte');
    const bajo = await lecturaSana({ dosis: [1, 2, 3] });
    expect(sevDe(contexto(bajo, marbete(null, 15)), 'A03')).toBeUndefined();
  });

  it('SIN rango cargado no evalúa y no reclama nada', async () => {
    /* La diferencia con M04 es el punto de la regla: el rango del equipo que falta
       es un dato de perfil que hay que conseguir y se muestra en el paso 1; el
       marbete que falta no le falta a nadie, porque la app no necesita saber qué
       producto se aplica. Si esto empezara a devolver `noSePuede`, aparecería en
       «datos que faltan» un dato que no es del equipo. */
    const l = await lecturaSana({ dosis: [1, 9, 400] });
    const salida = auditar(contexto(l, marbete(null, null)), REGLAS);
    expect(salida.hallazgos.find((h) => h.id === 'A03')).toBeUndefined();
    expect(salida.noVerificables.filter((x) => x.id === 'A03')).toEqual([]);
  });

  it('es independiente de M04: el equipo puede aceptar lo que el marbete no', async () => {
    /* El caso real: 12 L/ha entra holgado en el rango del monitor y se pasa del
       máximo del marbete. Una regla no tapa a la otra porque no dicen lo mismo. */
    const l = await lecturaSana({ dosis: [6, 9, 12] });
    const c = contexto(l, { perfil: PERFIL_COMPLETO, ...marbete(2, 10) });
    expect(sevDe(c, 'M04')).toBeUndefined();
    expect(sevDe(c, 'A03')).toBe('advierte');
  });

  it('marca los polígonos que se salen, para poder verlos en el mapa', async () => {
    const l = await lecturaSana({ dosis: [6, 9, 40] });
    const h = auditar(contexto(l, marbete(5, 15)), REGLAS).hallazgos.find((x) => x.id === 'A03');
    expect(h?.registros).toEqual([3]);
  });

  it('el texto dice el rango que cargaron y las dosis que se salen', async () => {
    const l = await lecturaSana({ dosis: [6, 9, 40] });
    const h = auditar(contexto(l, marbete(5, 15)), REGLAS).hallazgos.find((x) => x.id === 'A03');
    const d = await cargar('es-AR');
    let detalle = d[h?.detalle as Clave] ?? '';
    for (const [k, v] of Object.entries(h?.vars ?? {})) {
      detalle = detalle.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
    expect(detalle).toContain('5 \u2013 15');
    expect(detalle).toContain('40');
    expect(detalle).not.toContain('{');
  });
});

describe('M05 · dosis fuera de zona', () => {
  it('advierte si no está declarada', async () => {
    expect(sevDe(contexto(await lecturaSana(), { fueraDeZona: null }), 'M05')).toBe('advierte');
  });

  it('queda en orden si está declarada', async () => {
    expect(sevDe(contexto(await lecturaSana(), { fueraDeZona: 0 }), 'M05')).toBe('listo');
  });
});

describe('A01 · balance de producto', () => {
  it('sin total esperado solo informa, no juzga', async () => {
    const c = contexto(await lecturaSana(), { totalEsperado: null });
    expect(sevDe(c, 'A01')).toBe('informa');
  });

  it('advierte si la diferencia supera el umbral', async () => {
    const l = await lecturaSana();
    const c = contexto(l, { totalEsperado: 1 });
    expect(sevDe(c, 'A01')).toBe('advierte');
  });

  it('queda en orden si la diferencia está dentro del umbral', async () => {
    const l = await lecturaSana();
    const calculado = totalDeProducto(contexto(l)) ?? 0;
    const c = contexto(l, { totalEsperado: Math.round(calculado * 0.98) });
    expect(sevDe(c, 'A01')).toBe('listo');
  });
});

describe('estado de verificación del equipo', () => {
  it('advierte mientras el equipo no esté probado parado', async () => {
    const l = await lecturaSana();
    expect(sevDe(contexto(l, { perfil: PERFIL_COMPLETO }), 'verificacion')).toBe('advierte');
  });

  it('el aviso aparece para todos los perfiles publicados, porque ninguno está verificado', async () => {
    const l = await lecturaSana();
    for (const p of PERFILES) {
      expect(sevDe(contexto(l, { perfil: p }), 'verificacion'), `falta en ${p.id}`).toBe('advierte');
    }
  });

  it('no aparece si el equipo está verificado con evidencia', async () => {
    const l = await lecturaSana();
    const probado: Perfil = {
      ...PERFIL_COMPLETO,
      verificacion: {
        estado: 'verificado',
        versionProbada: '1.0',
        fecha: '2026-11-18',
        evidencia: 'captura de la pantalla del monitor',
        pruebas: [1, 2, 3, 4, 5],
      },
    };
    expect(validarPerfil(probado)).toEqual([]);
    expect(sevDe(contexto(l, { perfil: probado }), 'verificacion')).toBeUndefined();
  });
});

/* ==================== el motor ==================== */

describe('el motor', () => {
  it('pone los bloqueos primero', async () => {
    const l = await lecturaSana({ prj: null });
    const h = auditar(contexto(l, { perfil: PERFIL_COMPLETO, fueraDeZona: null }), REGLAS).hallazgos;
    const severidades = h.map((x) => x.sev);
    const ultimoBloqueo = severidades.lastIndexOf('bloquea');
    const primerNoBloqueo = severidades.findIndex((s) => s !== 'bloquea');
    expect(ultimoBloqueo).toBeLessThan(primerNoBloqueo === -1 ? Infinity : primerNoBloqueo);
  });

  it('una regla que no pudo correr no cuenta como aprobada', async () => {
    const l = await leerEntradas(loteDeEjemplo({ cuantos: 10 }), { area: AREA });
    const a = auditar(contexto(l, { perfil: perfilPorId('trimble-fmx-tmx2050') }), REGLAS);
    expect(a.noVerificables.length).toBeGreaterThan(0);
    // y se avisa en pantalla, en un renglón por motivo
    const aviso = a.hallazgos.find((h) => h.id.startsWith('no-verificable'));
    expect(aviso?.sev).toBe('informa');
    expect(aviso?.id).toBe('no-verificable-sin-dato-de-perfil');
    for (const nv of a.noVerificables) expect(a.limpias).not.toContain(nv.id);
  });

  it('con un archivo sano y un perfil completo no queda ningún bloqueo', async () => {
    const l = await lecturaSana();
    const a = auditar(contexto(l, { perfil: PERFIL_COMPLETO, fueraDeZona: 0 }), REGLAS);
    expect(bloqueos(a.hallazgos)).toEqual([]);
  });

  it('el resumen para el informe cuadra', async () => {
    const l = await lecturaSana();
    const a = auditar(contexto(l, { perfil: PERFIL_COMPLETO }), REGLAS);
    const r = resumenParaElInforme(a);
    expect(r.revisadas).toBe(REGLAS.length);
    expect(r.limpias + r.conHallazgo + r.noVerificables).toBe(REGLAS.length);
  });
});

/* ==================== los perfiles ==================== */

describe('perfiles de data/perfiles', () => {
  it('todos pasan la validación del esquema', () => {
    expect(PERFILES_RECHAZADOS).toEqual([]);
    expect(PERFILES.length).toBeGreaterThan(0);
  });

  it('ninguno arranca como Verificado ni Confirmado (regla 6)', () => {
    const malos = PERFILES.filter(
      (p) => p.verificacion.estado === 'verificado' || p.verificacion.estado === 'confirmado',
    );
    expect(malos.map((p) => p.id)).toEqual([]);
  });

  it('todos citan al menos una fuente', () => {
    for (const p of PERFILES) expect(p.fuentes.length, `${p.id} no cita fuente`).toBeGreaterThan(0);
  });

  it('los discrepantes explican en qué se contradicen las fuentes', () => {
    for (const p of PERFILES.filter((x) => x.verificacion.estado === 'discrepante')) {
      expect(p.verificacion.discrepancia, `${p.id} no explica la discrepancia`).toBeTruthy();
    }
  });

  it('el validador rechaza un perfil que se declara verificado sin evidencia', () => {
    const mentiroso: Perfil = {
      ...PERFIL_COMPLETO,
      verificacion: { estado: 'verificado' },
    };
    const problemas = validarPerfil(mentiroso);
    expect(problemas.map((x) => x.campo)).toContain('verificacion.evidencia');
  });

  it('el validador rechaza un nombre de columna de más de 10 caracteres', () => {
    const malo: Perfil = {
      ...PERFIL_COMPLETO,
      atributos: { ...PERFIL_COMPLETO.atributos, columnaDosis: 'dosis_aplicada' },
    };
    expect(validarPerfil(malo).map((x) => x.campo)).toContain('atributos.columnaDosis');
  });

  it('el validador rechaza un perfil sin fuentes', () => {
    const malo: Perfil = { ...PERFIL_COMPLETO, fuentes: [] };
    expect(validarPerfil(malo).map((x) => x.campo)).toContain('fuentes');
  });
});

/* ==================== A01 con dosis por metro de surco ==================== */

describe('A01 · dosis por metro de surco', () => {
  it('sin el distanciamiento no calcula ningún total', async () => {
    const l = await lecturaSana();
    const c = contexto(l, { unidad: 'sem/m' });
    expect(totalDeProducto(c)).toBe(null);
    const h = auditar(c, REGLAS).hallazgos.find((x) => x.id === 'A01');
    expect(h?.sev).toBe('informa');
    expect(h?.titulo).toBe('rA01sinSurcoT');
  });

  it('con el distanciamiento el total sale en semillas', async () => {
    const l = await lecturaSana();
    const c = contexto(l, { unidad: 'sem/m', distanciaSurco: 52 });
    const crudo = delProducto(contexto(l).cifras).producto;
    const total = totalDeProducto(c) as number;
    expect(total).toBeCloseTo(crudo * (10000 / 0.52), 2);
    const h = auditar(c, REGLAS).hallazgos.find((x) => x.id === 'A01');
    expect(h?.titulo).toBe('rA01infoT');
  });

  it('en sem/ha el total no cambia con el distanciamiento', async () => {
    const l = await lecturaSana();
    const sin = totalDeProducto(contexto(l, { unidad: 'sem/ha' }));
    const con = totalDeProducto(contexto(l, { unidad: 'sem/ha', distanciaSurco: 52 }));
    expect(sin).toBe(con);
  });
});
