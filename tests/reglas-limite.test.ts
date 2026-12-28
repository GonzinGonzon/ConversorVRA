/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Reglas del límite: G07, L01 a L08 y L10 (docs/06 §5.2).

   Criterio del anexo: cada regla con un caso que dispara y otro que pasa.
   Casos F-R01 a F-R09 y F-R18. Las mediciones ya están probadas en medir.test.ts;
   acá se prueba qué severidad sale y qué queda no evaluado. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { interpolar } from '../src/i18n/index';
import { medidasLegibles } from '../src/i18n/formato';
import { auditar, bloqueos } from '../src/engine/motor';
import { REGLAS_LIMITE } from '../src/engine/reglas-limite';
import { buscarSolapes, medirRelacion, prepararMedicion } from '../src/engine/limite/medir';
import { mapaDe, medir } from '../src/engine/mapa';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { CONFIG } from '../src/config/app';
import { alReves, B0, P0, rect } from './fixtures/limites';
import type { Contexto, EstadoLimite } from '../src/engine/contexto';
import type { PoligonoLimite, LimiteLeido } from '../src/io/limite/modelo';
import type { Perfil } from '../src/profiles/esquema';
import type { Anillo } from '../src/io/shp';
import type { Campo } from '../src/io/dbf';
import type { Mensaje } from '../src/i18n/index';

/* Una medida trae la cifra cruda y cuantos decimales pedir; el separador lo pone
   la pantalla (D-249). Las pruebas miran el numero, no como se ve. */
const medidaN = (v: unknown): number => (v as { n: number }).n;

const CAMPOS: Campo[] = [{ nombre: 'dosis', tipo: 'N', largo: 9, decimales: 2 }];

/** Lee una prescripción de verdad desde los anillos y dosis que se le pasen. */
async function prescripcion(partes: readonly { anillo: Anillo; dosis: number }[]) {
  const e = escribirShapefile(
    partes.map((p) => ({ anillos: [p.anillo], atributos: { dosis: p.dosis } })),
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

const poli = (a: Anillo, huecos: Anillo[] = [], n = 1): PoligonoLimite => ({
  n,
  exterior: a,
  huecos,
  nombre: null,
});

const leido = (poligonos: PoligonoLimite[], avisos: Mensaje[] = []): LimiteLeido => ({
  formato: 'shapefile',
  nombre: 'limite',
  poligonos,
  crs: { clase: 'wgs84', nombre: 'WGS 84', wkt: '' },
  huella: 'x'.repeat(64),
  ignorados: { puntos: 0, lineas: 0, remotos: 0, conAltura: 0, vacias: 0 },
  avisos,
  lineasConvertibles: [],
});

type Opciones = {
  lotes?: PoligonoLimite[];
  exclusiones?: PoligonoLimite[];
  responder?: boolean;
  avisos?: Mensaje[];
  estado?: EstadoLimite;
  /** Los huecos del contorno ya sacados, para L08 después de repararla (P-53). */
  sinHuecos?: boolean;
};

/** Arma un contexto completo con prescripción leída y límite opcional. */
async function contexto(
  partes: readonly { anillo: Anillo; dosis: number }[],
  op: Opciones = {},
): Promise<Contexto> {
  const l = await prescripcion(partes);
  const resumen = resumirColumna(l, 'dosis');
  const mapa = mapaDe(l, [resumen]);

  const lotes = op.lotes ?? [];
  const exclusiones = op.exclusiones ?? [];
  const responder = op.responder ?? true;

  let limite: EstadoLimite = { clase: 'no-cargado' };
  if (op.estado) {
    limite = op.estado;
  } else if (lotes.length > 0 || exclusiones.length > 0) {
    const todos = [...lotes, ...exclusiones];
    const medida = responder
      ? medirRelacion(
          prepararMedicion(mapa.registros, lotes, exclusiones),
          mapa.registros.map((r) => r.numero),
        )
      : null;
    limite = {
      clase: 'cargado',
      leido: leido(todos, op.avisos ?? []),
      respuesta: responder
        ? { clases: new Map(todos.map((p, i) => [p.n, i < lotes.length ? 'lote' : 'exclusion'])), elegidos: new Set(lotes.map((p) => p.n)) }
        : null,
      lotes,
      exclusiones,
      medida,
      sinHuecos: op.sinHuecos ?? false,
    };
  }

  const medicion = prepararMedicion(mapa.registros, [], []);
  const unProducto = {
    columna: 'dosis',
    unidad: 'L/ha',
    distanciaSurco: null,
    incremento: null,
    clase: 'mezcla' as const,
    fueraDeZona: 0,
    totalEsperado: null,
    marbeteMinimo: null,
    marbeteMaximo: null,
  };
  return {
    lectura: l,
    mapa,
    cifras: medir(mapa),
    productos: [unProducto],
    resumenes: [resumen],
    indiceProducto: 0,
    distanciaSurco: null,
    perfil: null,
    limite,
    midiendoLimite: false,
    anchoDeTrabajo: null,
    fechaDelDato: null,
    hoy: '2026-12-23',
    solapesSinComparar: [],
    solapes:
      mapa.registros.length > 1
        ? buscarSolapes(medicion, mapa.registros.map((r) => r.numero), mapa.dosis)
        : [],
    columna: 'dosis',
    resumen,
    unidad: 'L/ha',
    clase: 'mezcla',
    fueraDeZona: 0,
    totalEsperado: null,
    marbeteMinimo: null,
    marbeteMaximo: null,
    umbralBalance: CONFIG.umbralBalance,
    excedenteTolerado: CONFIG.excedenteTolerado,
    superposicionMinima: CONFIG.superposicionMinima,
    areaDeTrabajo: CONFIG.areaDeTrabajo,
    salteados: new Set(),
    modoExperto: false,
    tarea: 'pulverizacion' as const,
  };
}

const auditarLimite = (c: Contexto) => auditar(c, REGLAS_LIMITE);
const sevDe = (c: Contexto, id: string) =>
  auditarLimite(c).hallazgos.find((h) => h.id === id)?.sev;
const motivoDe = (c: Contexto, id: string) =>
  auditarLimite(c).noVerificables.find((x) => x.id === id)?.motivo;

const P0CONDOSIS = () => P0().map((p) => ({ anillo: p.anillo, dosis: p.dosis }));

/* ==================== sin límite ==================== */

describe('F-R09: sin límite cargado', () => {
  it('las reglas L quedan no evaluadas, con el motivo', async () => {
    const c = await contexto(P0CONDOSIS());
    const a = auditarLimite(c);
    for (const id of ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07']) {
      expect(motivoDe(c, id), `${id} tendría que quedar sin evaluar`).toBe('sin-limite');
    }
    // y no se dan por aprobadas
    for (const nv of a.noVerificables) expect(a.limpias).not.toContain(nv.id);
  });

  it('se avisa en un renglón con el texto del límite, no con el del perfil', async () => {
    const c = await contexto(P0CONDOSIS());
    const aviso = auditarLimite(c).hallazgos.find((h) => h.id === 'no-verificable-sin-limite');
    expect(aviso?.sev).toBe('informa');
    expect(aviso?.detalle).toBe('noEvalSin');
  });

  it('G07 sí corre: no necesita el límite', async () => {
    const c = await contexto([
      { anillo: rect(0, 0, 500, 500), dosis: 20 },
      { anillo: rect(400, 0, 500, 500), dosis: 40 },
    ]);
    expect(sevDe(c, 'G07')).toBe('bloquea');
  });

  it('sin límite no hay ningún bloqueo de las reglas L', async () => {
    const c = await contexto(P0CONDOSIS());
    expect(bloqueos(auditarLimite(c).hallazgos)).toEqual([]);
  });
});

describe('F-R10: límite descartado', () => {
  it('el motivo lo distingue de «no cargado»', async () => {
    const c = await contexto(P0CONDOSIS(), {
      estado: { clase: 'descartado', porque: 'el archivo venía roto' },
    });
    expect(motivoDe(c, 'L05')).toBe('limite-descartado');
    const aviso = auditarLimite(c).hallazgos.find((h) => h.id === 'no-verificable-limite-descartado');
    expect(aviso?.detalle).toBe('noEvalDesc');
  });
});

/* ==================== G07 ==================== */

describe('G07: la prescripción solapada consigo misma', () => {
  it('F-R07: con dosis distintas bloquea', async () => {
    const c = await contexto([
      { anillo: rect(0, 0, 500, 500), dosis: 20 },
      { anillo: rect(400, 0, 500, 500), dosis: 40 },
    ]);
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'G07');
    expect(h?.sev).toBe('bloquea');
    expect(h?.titulo).toBe('fG07T');
  });

  it('F-R07: con la misma dosis advierte, porque se cuenta dos veces', async () => {
    const c = await contexto([
      { anillo: rect(0, 0, 500, 500), dosis: 20 },
      { anillo: rect(400, 0, 500, 500), dosis: 20 },
    ]);
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'G07');
    expect(h?.sev).toBe('advierte');
    expect(h?.titulo).toBe('fG07wT');
    expect(h?.seConfirma).toBe(true);
  });

  it('F-R07: un solape menor a 1 m² no es hallazgo', async () => {
    const c = await contexto([
      { anillo: rect(0, 0, 500, 1), dosis: 20 },
      { anillo: rect(499.5, 0, 500, 1), dosis: 40 },
    ]);
    expect(sevDe(c, 'G07')).toBeUndefined();
  });

  it('P0 no se solapa: no dice nada', async () => {
    const c = await contexto(P0CONDOSIS());
    expect(sevDe(c, 'G07')).toBeUndefined();
  });
});

/* ==================== L01 a L03 ==================== */

describe('L01: anillos y huecos coherentes', () => {
  it('bloquea solo el límite si la superficie cambia según cómo se lea', async () => {
    const c = await contexto(P0CONDOSIS(), {
      lotes: [poli(B0())],
      avisos: [{ clave: 'leeLim.ambiguo' }],
    });
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'L01');
    expect(h?.sev).toBe('bloquea');
    expect(h?.alcance, 'un límite roto no frena la prescripción').toBe('limite');
  });

  it('F-B09: un hueco fuera de todo exterior también bloquea el límite', async () => {
    const c = await contexto(P0CONDOSIS(), {
      lotes: [poli(B0())],
      avisos: [{ clave: 'leeLim.anilloSuelto', vars: { a: '2' } }],
    });
    expect(sevDe(c, 'L01')).toBe('bloquea');
  });

  it('con un límite sano no dice nada', async () => {
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(B0())] });
    expect(sevDe(c, 'L01')).toBeUndefined();
  });
});

describe('L02: qué es cada polígono', () => {
  it('con un solo polígono sin huecos no pregunta', async () => {
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(B0())] });
    expect(sevDe(c, 'L02')).toBeUndefined();
  });

  it('F-B13: con varios polígonos pide la respuesta', async () => {
    const c = await contexto(P0CONDOSIS(), {
      lotes: [poli(B0()), poli(rect(2000, 0, 500, 500), [], 2)],
      responder: false,
    });
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'L02');
    expect(h?.sev).toBe('advierte');
    expect(h?.resolverEn).toBe('limite');
  });

  it('F-B13: sin respuesta, L04 a L07 quedan no evaluadas', async () => {
    const c = await contexto(P0CONDOSIS(), {
      lotes: [poli(B0()), poli(rect(2000, 0, 500, 500), [], 2)],
      responder: false,
    });
    for (const id of ['L04', 'L05', 'L06', 'L07']) {
      expect(motivoDe(c, id), `${id} depende de L02`).toBe('falta-L02');
    }
  });

  it('respondida, queda en orden y las demás corren', async () => {
    const c = await contexto(P0CONDOSIS(), {
      lotes: [poli(B0()), poli(rect(2000, 0, 500, 500), [], 2)],
    });
    expect(sevDe(c, 'L02')).toBe('listo');
    expect(motivoDe(c, 'L07')).toBeUndefined();
  });
});

describe('L03: vértices repetidos y astillas', () => {
  it('F-B12: informa cuántos encontró', async () => {
    const conRepetido: Anillo = [...B0().slice(0, 2), B0()[1] as [number, number], ...B0().slice(2)];
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(conRepetido)] });
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'L03');
    expect(h?.sev).toBe('informa');
    expect(h?.vars?.['n']).toBeGreaterThan(0);
  });

  it('un límite limpio no dispara nada', async () => {
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(B0())] });
    expect(sevDe(c, 'L03')).toBeUndefined();
  });
});

/* ==================== L04 a L07 ==================== */

describe('L04: ubicación', () => {
  it('F-R01: sin superposición bloquea el límite', async () => {
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(rect(5000, 5000, 1000, 1000))] });
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'L04');
    expect(h?.sev).toBe('bloquea');
    expect(h?.alcance).toBe('limite');
  });

  it('F-R02: superposición parcial por debajo del mínimo advierte', async () => {
    // el lote corrido 750 m: solo el 25 % de lo tratado queda adentro
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(rect(750, 0, 1000, 1000))] });
    expect(sevDe(c, 'L04')).toBe('advierte');
  });

  /* Gon subió el mínimo de 0,5 a 0,9 (P-29): con el 88 % adentro, que antes pasaba,
     ahora advierte. El lote corrido 120 m deja afuera el 12 % de lo tratado. */
  it('por debajo del 90 % advierte', async () => {
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(rect(120, 0, 1000, 1000))] });
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'L04');
    expect(h?.sev).toBe('advierte');
  });

  it('F-R08: con el lote correcto queda en orden', async () => {
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(B0())] });
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'L04');
    expect(h?.sev).toBe('listo');
    expect(h?.titulo).toBe('fL04oT');
  });
});

describe('L05: dosis fuera del límite', () => {
  it('F-R03: por encima de la tolerancia advierte, con hectáreas y distancia', async () => {
    const c = await contexto([...P0CONDOSIS(), { anillo: rect(1000, 0, 100, 300), dosis: 20 }], {
      lotes: [poli(B0())],
    });
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'L05');
    expect(h?.sev).toBe('advierte');
    expect(medidaN(h?.vars?.['ha'])).toBeCloseTo(3, 2);
    expect(Number(h?.vars?.['m'])).toBeGreaterThan(90);
  });

  it('F-R04: dentro de la tolerancia solo informa', async () => {
    // 0,2 ha sobre 100: 0,2 %, por debajo del 0,5 % tolerado
    const c = await contexto([...P0CONDOSIS(), { anillo: rect(1000, 0, 20, 100), dosis: 20 }], {
      lotes: [poli(B0())],
    });
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'L05');
    expect(h?.sev).toBe('informa');
    expect(h?.titulo).toBe('fL05iT');
  });

  it('F-R00: con todo adentro queda en orden', async () => {
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(B0())] });
    expect(sevDe(c, 'L05')).toBe('listo');
  });
});

describe('L06: dosis sobre exclusiones', () => {
  it('F-R05: advierte, sin tolerancia más allá del ruido', async () => {
    const laguna = rect(100, 100, 141.42, 141.42); // ~2 ha
    const c = await contexto(P0CONDOSIS(), {
      lotes: [poli(B0())],
      exclusiones: [poli(laguna, [], 2)],
    });
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'L06');
    expect(h?.sev).toBe('advierte');
    expect(medidaN(h?.vars?.['ha'])).toBeCloseTo(2, 2);
  });

  it('sin dosis encima queda en orden', async () => {
    const lejos = rect(3000, 3000, 100, 100);
    const c = await contexto(P0CONDOSIS(), {
      lotes: [poli(B0())],
      exclusiones: [poli(lejos, [], 2)],
    });
    expect(sevDe(c, 'L06')).toBe('listo');
  });

  it('sin exclusiones declaradas no dice nada', async () => {
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(B0())] });
    expect(sevDe(c, 'L06')).toBeUndefined();
  });
});

describe('L07: superficie tratada frente al lote', () => {
  it('F-R06: con manchones informa el vacío y NO advierte', async () => {
    const c = await contexto(
      [
        { anillo: rect(0, 0, 500, 500), dosis: 20 },
        { anillo: rect(500, 500, 500, 500), dosis: 40 },
      ],
      { lotes: [poli(B0())] },
    );
    const h = auditarLimite(c).hallazgos.find((x) => x.id === 'L07');
    expect(h?.sev, 'el vacío es lo esperado en una aplicación por manchones').toBe('informa');
    expect(medidaN(h?.vars?.['vac'])).toBeCloseTo(50, 2);
    expect(medidaN(h?.vars?.['lot'])).toBeCloseTo(100, 2);
  });

  it('nunca advierte, aunque quede casi todo sin tratar', async () => {
    const c = await contexto([{ anillo: rect(0, 0, 100, 100), dosis: 20 }], {
      lotes: [poli(B0())],
    });
    expect(sevDe(c, 'L07')).toBe('informa');
  });

  it('reemplaza a A02: no existe más esa regla', async () => {
    const c = await contexto(P0CONDOSIS(), { lotes: [poli(B0())] });
    expect(auditarLimite(c).hallazgos.find((h) => h.id === 'A02')).toBeUndefined();
  });
});

/* ==================== F-R18: varios lotes ==================== */

describe('F-R18: se usan solo los lotes elegidos', () => {
  it('L07 mide contra los elegidos, no contra todos los polígonos', async () => {
    const soloUno = await contexto([{ anillo: rect(0, 0, 500, 500), dosis: 20 }], {
      lotes: [poli(rect(0, 0, 500, 500))],
    });
    const losDos = await contexto([{ anillo: rect(0, 0, 500, 500), dosis: 20 }], {
      lotes: [poli(rect(0, 0, 500, 500)), poli(rect(2000, 0, 500, 500), [], 2)],
    });
    const a = auditarLimite(soloUno).hallazgos.find((h) => h.id === 'L07');
    const b = auditarLimite(losDos).hallazgos.find((h) => h.id === 'L07');
    expect(medidaN(a?.vars?.['lot'])).toBeCloseTo(25, 2);
    expect(medidaN(b?.vars?.['lot'])).toBeCloseTo(50, 2);
  });
});

/* ==================== el alcance ==================== */

describe('un límite roto no frena la prescripción (D-47)', () => {
  it('todos los bloqueos de reglas de límite llevan alcance «limite»', async () => {
    const c = await contexto(P0CONDOSIS(), {
      lotes: [poli(rect(5000, 5000, 1000, 1000))],
      avisos: [{ clave: 'leeLim.ambiguo' }],
    });
    const bs = bloqueos(auditarLimite(c).hallazgos);
    expect(bs.length).toBeGreaterThan(0);
    for (const b of bs) {
      expect(b.alcance, `${b.id} no puede frenar la prescripción`).toBe('limite');
    }
  });

  it('G07 sí frena todo: es de la prescripción, no del límite', async () => {
    const c = await contexto([
      { anillo: rect(0, 0, 500, 500), dosis: 20 },
      { anillo: rect(400, 0, 500, 500), dosis: 40 },
    ]);
    const g07 = auditarLimite(c).hallazgos.find((h) => h.id === 'G07');
    expect(g07?.sev).toBe('bloquea');
    expect(g07?.alcance).toBeUndefined();
  });
});

/* ========== sin superficie tratada no hay nada que aprobar ==========

   Un mapa de rinde de 28.384 puntos (archivo real) mide 0 ha. L05 contestaba
   «toda la dosis está dentro del límite · revisamos 28.384 polígonos», que es un
   verde sobre nada. Y L04 podía pasar del 100 %: recortar y unir no dan
   exactamente lo mismo cuando el contorno se cruza, y salía «100,1 %». */

describe('medidas sin superficie', () => {
  const medidaVacia = {
    haDentro: 0,
    haFuera: 0,
    haSobreExclusiones: 0,
    haTratadas: 0,
    haLote: 100,
    haSinPoligono: 100,
    registrosFuera: [],
    registrosSobreExclusion: [],
    distanciaMaximaM: 0,
  };

  const conMedida = async (medida: typeof medidaVacia) =>
    contexto([{ anillo: B0(), dosis: 10 }], {
      estado: {
        clase: 'cargado',
        leido: leido([poli(B0())]),
        respuesta: { clases: new Map([[1, 'lote' as const]]), elegidos: new Set([1]) },
        lotes: [poli(B0())],
        exclusiones: [],
        medida,
        sinHuecos: false,
      },
    });

  it('L04 y L05 quedan sin evaluar, no aprobadas', async () => {
    const a = auditar(await conMedida(medidaVacia), REGLAS_LIMITE);
    expect(a.hallazgos.some((h) => h.id === 'L04')).toBe(false);
    expect(a.hallazgos.some((h) => h.id === 'L05')).toBe(false);
    expect(a.noVerificables.map((x) => `${x.id}:${x.motivo}`)).toEqual(
      expect.arrayContaining(['L04:sin-superficie', 'L05:sin-superficie']),
    );
  });

  it('L04 nunca pasa del 100 %', async () => {
    const a = auditar(
      await conMedida({ ...medidaVacia, haTratadas: 100, haDentro: 100.1 }),
      REGLAS_LIMITE,
    );
    const l04 = a.hallazgos.find((h) => h.id === 'L04');
    expect(l04?.sev).toBe('listo');
    expect(l04?.vars?.pct).toMatchObject({ n: 100, u: '%', d: 1 });
  });
});

/* ========== L08: el equipo no admite huecos en el límite ==========

   Del T100: los anillos interiores daban «las líneas de perímetro del campo se
   entrecruzan» y el control no podía planificar la ruta (P-50, D-140). */

describe('L08 · huecos en el límite', () => {
  const conHueco = () => poli(B0(), [alReves(rect(250, 250, 200, 200))]);

  const perfilCon = (limiteSinHuecos?: boolean): Perfil => ({
    id: 'x',
    version: '1.0.0',
    marca: 'X',
    modelos: ['X'],
    tipo: 'dron',
    salida: {},
    geometria: limiteSinHuecos === undefined ? {} : { limiteSinHuecos },
    atributos: {},
    ceroYFueraDeZona: {},
    fuentes: [],
    verificacion: { estado: 'documentado' },
  });

  it('bloquea el límite, no la prescripción', async () => {
    const c = await contexto(P0(), { lotes: [conHueco()] });
    const a = auditarLimite({ ...c, perfil: perfilCon(true) });
    const h = a.hallazgos.find((x) => x.id === 'L08');

    expect(h?.sev).toBe('bloquea');
    expect(h?.alcance).toBe('limite');
    expect(h?.vars).toMatchObject({ n: 1, lot: 1 });
  });

  it('el texto que se ve habla de huecos y no deja ningún marcador suelto', async () => {
    /* El texto de L08 estuvo definido dos veces en los tres idiomas y ganaba el
       segundo, que era de vértices y pedía un «{max}» que esta regla no manda:
       un hallazgo que bloquea mostraba el título equivocado y un marcador crudo.
       Lo que lo evita de ahora en más es la prueba de claves repetidas en
       tests/i18n.test.ts; esto fija lo que la persona tiene que leer. */
    const c = await contexto(P0(), { lotes: [conHueco()] });
    const h = auditarLimite({ ...c, perfil: perfilCon(true) }).hallazgos.find(
      (x) => x.id === 'L08',
    );
    const dic: Record<string, string> = JSON.parse(
      readFileSync(new URL('../i18n/es-AR.json', import.meta.url), 'utf8'),
    );

    const titulo = dic[h?.titulo ?? ''] ?? '';
    const detalle = interpolar(dic[h?.detalle ?? ''] ?? '', h?.vars);
    expect(titulo).toContain('huecos');
    expect(detalle).toContain('1 huecos');
    expect(detalle, 'quedó un marcador sin valor').not.toMatch(/\{\w+\}/);
  });

  it('no dice nada si el límite no tiene huecos', async () => {
    const c = await contexto(P0(), { lotes: [poli(B0())] });
    const a = auditarLimite({ ...c, perfil: perfilCon(true) });
    expect(a.hallazgos.some((x) => x.id === 'L08')).toBe(false);
  });

  it('no dice nada si el equipo sí los admite', async () => {
    const c = await contexto(P0(), { lotes: [conHueco()] });
    const a = auditarLimite({ ...c, perfil: perfilCon(false) });
    expect(a.hallazgos.some((x) => x.id === 'L08')).toBe(false);
  });

  /* Regla 6: sin el dato no se supone nada, queda sin evaluar y el informe lo dice. */
  it('sin el dato en el perfil queda sin evaluar', async () => {
    const c = await contexto(P0(), { lotes: [conHueco()] });
    const a = auditarLimite({ ...c, perfil: perfilCon(undefined) });
    expect(a.hallazgos.some((x) => x.id === 'L08')).toBe(false);
    expect(a.noVerificables.map((x) => `${x.id}:${x.campo}`)).toContain(
      'L08:geometria.limiteSinHuecos',
    );
  });

  it('sin equipo elegido tampoco se evalúa', async () => {
    const c = await contexto(P0(), { lotes: [conHueco()] });
    expect(auditarLimite(c).hallazgos.some((x) => x.id === 'L08')).toBe(false);
  });
});

/* ==================== L10 ==================== */

/* L10 es la red de seguridad de L09 y escribe dos superficies grandes. Escribía
   los miles con el separador argentino fijo adentro de la regla, que es
   exactamente lo que D-249 sacó del motor: en inglés «250.000 ha» se lee como
   doscientos cincuenta con tres decimales, y el aviso que avisa de un desastre
   pasa a contar otro número (24-12-2026). */
describe('L10: la superficie imposible se lee en el idioma de la pantalla', () => {
  /** Un contexto medido de verdad, con la superficie del lote forzada. */
  async function conSuperficie(haLote: number): Promise<Contexto> {
    const base = await contexto(P0CONDOSIS(), { lotes: [poli(B0())] });
    const l = base.limite;
    if (l.clase !== 'cargado' || !l.medida) throw new Error('el fixture no midió el límite');
    return { ...base, limite: { ...l, medida: { ...l.medida, haLote } } };
  }

  it('una superficie creíble no dice nada', async () => {
    expect(sevDe(await conSuperficie(CONFIG.loteMaximoHa), 'L10')).toBeUndefined();
  });

  it('pasado el máximo bloquea', async () => {
    expect(sevDe(await conSuperficie(CONFIG.loteMaximoHa + 1), 'L10')).toBe('bloquea');
  });

  it('manda la cifra cruda, no el número ya escrito', async () => {
    const h = auditarLimite(await conSuperficie(250_000.4)).hallazgos.find((x) => x.id === 'L10');
    expect(h, 'L10 tendría que haber salido').toBeDefined();
    expect(medidaN(h?.vars?.['ha']), 'la superficie no llega como cifra cruda').toBe(250_000);
    expect(medidaN(h?.vars?.['max']), 'el máximo no llega como cifra cruda').toBe(
      CONFIG.loteMaximoHa,
    );
  });

  it('en inglés los miles van con coma y en castellano con punto', async () => {
    const h = auditarLimite(await conSuperficie(250_000.4)).hallazgos.find((x) => x.id === 'L10');
    expect(medidasLegibles(h?.vars, 'es-AR')?.['ha']).toBe('250.000');
    expect(medidasLegibles(h?.vars, 'en')?.['ha']).toBe('250,000');
    expect(medidasLegibles(h?.vars, 'pt-BR')?.['ha']).toBe('250.000');
  });

  it('el texto que se lee en inglés no trae el separador argentino', async () => {
    const h = auditarLimite(await conSuperficie(250_000.4)).hallazgos.find((x) => x.id === 'L10');
    const dic: Record<string, string> = JSON.parse(
      readFileSync(new URL('../i18n/en.json', import.meta.url), 'utf8'),
    );
    const detalle = interpolar(dic[h?.detalle ?? ''] ?? '', medidasLegibles(h?.vars, 'en'));
    expect(detalle).toContain('250,000 ha');
    expect(detalle).toContain('100,000 ha');
    expect(detalle, 'quedó un marcador sin valor').not.toMatch(/\{\w+\}/);
  });
});
