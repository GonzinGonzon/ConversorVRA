/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Una cuenta que falla no es una cuenta que dio bien (D-262), y hay que confirmarla
   antes de exportar (D-263).

   El recortador tira error con bordes que coinciden salvo por el redondeo: dos
   vecinos que comparten un lado, o un polígono repetido, con diferencias de una
   diezmillonésima de metro. Alcanzaba con un par para perder la búsqueda entera, y
   lo que quedaba anotado era «no hay superposiciones»: un mapa con un polígono
   repetido y otra dosis encima figuraba como revisado y limpio. */

import * as polyclip from 'polyclip-ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { auditoriaDe, contextoDe, porConfirmar } from '../src/app/auditoria';
import { auditar, reglasQueEmpeoran, resumenParaElInforme } from '../src/engine/motor';
import { estadoDe, respuestaInicial } from '../src/app/limite-app';
import { CONFIG } from '../src/config/app';
import { prepararMedicion, solapesGeometricos } from '../src/engine/limite/medir';
import { lineaAPoligono, recortarAlLimite } from '../src/engine/limite/recortar';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerEntradas } from '../src/io/leer';
import { leerLimite } from '../src/io/limite/leer-limite';
import type { Mapa } from '../src/engine/mapa';
import type { Anillo, Registro } from '../src/io/shp';

/* Las fallas a propósito: `romper` dice con qué par de polígonos no se puede. */
const romper = vi.hoisted(() => ({ si: null as null | ((a: unknown, b: unknown) => boolean) }));
vi.mock('polyclip-ts', async (original) => {
  const real = await original<typeof polyclip>();
  const con = <F extends (...a: never[]) => unknown>(f: F) =>
    ((...a: never[]) => {
      if (romper.si?.(a[0], a[1])) throw new Error('Unable to complete output ring');
      return f(...a);
    }) as F;
  return { ...real, intersection: con(real.intersection), union: con(real.union), difference: con(real.difference) };
});
afterEach(() => {
  romper.si = null;
});

/* Números al azar pero siempre los mismos: las coordenadas que fallan tienen que ser
   las de ayer y las de mañana. */
const azar = (semilla: number) => () =>
  (semilla = (semilla * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const LADO = 0.0015;
const cuadro = (x: number, y: number, az: () => number, ruido = 1e-13): Anillo => {
  const r = () => (az() - 0.5) * ruido;
  const p: [number, number][] = [
    [x + r(), y + r()],
    [x + r(), y + LADO + r()],
    [x + LADO + r(), y + LADO + r()],
    [x + LADO + r(), y + r()],
  ];
  return [...p, p[0]!];
};
const reg = (numero: number, a: Anillo) => ({ numero, anillos: [a] }) as unknown as Registro;
const medir = (anillos: Anillo[]) => prepararMedicion(anillos.map((a, i) => reg(i + 1, a)), [], []);
const [X, Y] = [-65.9, -33.6];

/** ¿El recortador, usado solo, tira error con este par? */
function falla(par: Anillo[], tolerancia?: number): boolean {
  const [a, b] = medir(par).prescripcion;
  polyclip.setPrecision(tolerancia);
  try {
    polyclip.intersection(a as polyclip.Geom, b as polyclip.Geom);
    return false;
  } catch {
    return true;
  } finally {
    polyclip.setPrecision();
  }
}

/** Pares de cuadros con los que el recortador, usado solo, no puede. */
function paresQueFallan(dx: number, cuantos: number): Anillo[][] {
  const az = azar(11);
  const malos: Anillo[][] = [];
  for (let i = 0; i < 400 && malos.length < cuantos; i++) {
    const par = [cuadro(X, Y, az), cuadro(X + dx, Y, az)];
    if (falla(par)) malos.push(par);
  }
  expect(malos).toHaveLength(cuantos); // si esto cambia, la prueba no prueba nada
  return malos;
}

const estado = async (anillos: Anillo[], dosis: number[]): Promise<Estado> => {
  const s = escribirShapefile(
    anillos.map((a, i) => ({ anillos: [a], atributos: { ID: i + 1, dosis: dosis[i]! } })),
    [
      { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
      { nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 },
    ],
    { prj: WKT_WGS84 },
  );
  const lectura = await leerEntradas(
    (['shp', 'shx', 'dbf', 'prj'] as const).map((k) => ({ nombre: `l.${k}`, datos: s[k] as Uint8Array })),
    { area: CONFIG.areaDeTrabajo },
  );
  return { ...ESTADO_INICIAL, lectura, tipo: 'maquina', equipo: 'case-ih-pro700', fueraDeZona: 0 };
};
const deG07 = (e: Estado) => {
  const a = auditoriaDe(e);
  return {
    sev: a.hallazgos.find((h) => h.id === 'G07')?.sev ?? null,
    aviso: a.hallazgos.find((h) => h.id === 'G07b') ?? null,
    motivo: a.noVerificables.find((x) => x.id === 'G07')?.motivo ?? null,
    limpia: a.limpias.includes('G07'),
  };
};

describe('los bordes que coinciden salvo por el redondeo', () => {
  it('vecinos que solo se tocan: la cuenta termina, y no se superponen', () => {
    for (const par of paresQueFallan(LADO, 10)) {
      expect(solapesGeometricos(medir(par))).toEqual({ pares: [], sinComparar: [] });
    }
  });

  it('un polígono encima de otro igual: la cuenta termina, y se superponen enteros', () => {
    for (const par of paresQueFallan(0, 10)) {
      const { pares, sinComparar } = solapesGeometricos(medir(par));
      expect(sinComparar).toEqual([]);
      expect(pares).toHaveLength(1);
      expect(pares[0]!.ha).toBeCloseTo(2.317, 2);
    }
  });

  it('cuando el redondeo es de tamaños mezclados hace falta la segunda tolerancia', () => {
    // uno de cada trescientos pares: se buscó una vez y quedó escrito
    const par: Anillo[] = [
      [
        [-65.9, -33.6],
        [-65.90000000000691, -33.59850000000322],
        [-65.8985000030259, -33.59849999932022],
        [-65.89850000000001, -33.60000000000007],
        [-65.9, -33.6],
      ],
      [
        [-65.9, -33.60000000189602],
        [-65.89999999499682, -33.59849999986474],
        [-65.89849999999105, -33.59850000000031],
        [-65.89850000000001, -33.60000000605974],
        [-65.9, -33.60000000189602],
      ],
    ];
    expect([falla(par), falla(par, 1e-6), falla(par, 1e-4)]).toEqual([true, true, false]);
    const { pares, sinComparar } = solapesGeometricos(medir(par));
    expect([pares.length, sinComparar]).toEqual([1, []]);
    expect(pares[0]!.ha).toBeCloseTo(2.317, 2);
  });

  it('un mapa con un polígono repetido y otra dosis se frena', async () => {
    const [par] = paresQueFallan(0, 1);
    expect(deG07(await estado(par!, [6, 9]))).toEqual({
      sev: 'bloquea',
      aviso: null,
      motivo: null,
      limpia: false,
    });
  });

  it('la tolerancia del reintento no queda puesta para la cuenta siguiente', () => {
    const [par] = paresQueFallan(0, 1);
    solapesGeometricos(medir(par!));
    const [a, b] = medir(par!).prescripcion;
    // con la tolerancia puesta, esto andaría
    expect(() => polyclip.intersection(a as polyclip.Geom, b as polyclip.Geom)).toThrow();
  });

  it('recortar al límite tampoco se cae con esos bordes', () => {
    const [par] = paresQueFallan(0, 1);
    const [a, lote] = par!;
    const mapa = { registros: [reg(1, a!)], dosis: [[6]] } as unknown as Mapa;
    const r = recortarAlLimite(mapa, [lineaAPoligono(lote!)]);
    expect(r.registros).toHaveLength(1);
  });
});

describe('cuando la cuenta no se puede hacer', () => {
  const az = azar(3);
  const tres = [cuadro(X, Y, az, 0), cuadro(X + LADO / 2, Y, az, 0), cuadro(X + LADO * 1.2, Y, az, 0)];

  /** El primer par que se compara falla siempre; los demás andan. */
  const romperElPrimerPar = () => {
    let vez = 0;
    const primero = new Set<unknown>();
    romper.si = (a, b) => {
      if (vez++ === 0) primero.add(a).add(b);
      return primero.has(a) && primero.has(b);
    };
  };

  it('si no se pudo con ninguno, queda sin evaluar y no limpia', async () => {
    romper.si = () => true;
    expect(deG07(await estado(tres, [6, 9, 6]))).toMatchObject({
      sev: null,
      motivo: 'solapes-sin-comparar',
      limpia: false,
    });
  });

  it('es una advertencia que hay que confirmar, y muestra con cuáles no se pudo', async () => {
    romperElPrimerPar();
    expect(deG07(await estado(tres, [6, 6, 6])).aviso).toMatchObject({
      sev: 'advierte',
      seConfirma: true,
      registros: [1, 2],
      vars: { n: 2 },
    });
  });

  it('si la cuenta se cayó entera, no señala polígonos que no sabe cuáles son', async () => {
    const e = await estado(tres, [6, 9, 6]);
    // el recortador no llega a correr: lo que se cae es la preparación
    (e.lectura!.shp.registros[0]!.anillos[0]![1] as unknown as number[])[0] = NaN;
    const { aviso, limpia } = deG07(e);
    expect(aviso).toMatchObject({ sev: 'advierte', seConfirma: true });
    expect(aviso!.registros).toBeUndefined();
    expect(limpia).toBe(false);
  });

  it('confirmar que se pisan con la misma dosis no confirma lo que no se pudo mirar', async () => {
    romperElPrimerPar();
    const { hallazgos } = auditoriaDe(await estado(tres, [6, 6, 6]));
    expect(hallazgos.find((h) => h.id === 'G07')).toMatchObject({ sev: 'advierte', seConfirma: true });
    expect(porConfirmar(hallazgos, new Set(['G07'])).map((h) => h.id)).toContain('G07b');
  });

  it('no se dice dos veces en la misma pantalla', async () => {
    romper.si = () => true;
    const ids = auditoriaDe(await estado(tres, [6, 9, 6])).hallazgos.map((h) => h.id);
    expect(ids).toContain('G07b');
    expect(ids).not.toContain('no-verificable-solapes-sin-comparar');
  });

  it('en el informe cada regla se cuenta una sola vez', async () => {
    romperElPrimerPar();
    const a = auditoriaDe(await estado(tres, [6, 9, 6]));
    expect(a.hallazgos.map((h) => h.id)).toEqual(expect.arrayContaining(['G07', 'G07b']));
    const r = resumenParaElInforme(a);
    expect(r.conHallazgo + r.limpias + r.noVerificables).toBe(r.revisadas);
    expect(r.noVerificables).toBe(a.noVerificables.length);
  });

  it('pasar el mapa a grados no figura como que lo empeora', async () => {
    romper.si = () => true;
    const e = await estado(tres, [6, 9, 6]);
    const despues = contextoDe(e)!;
    const antes = { ...despues, mapa: { ...despues.mapa, crs: { clase: 'proyectado' } } };
    expect(auditar(despues).hallazgos.map((h) => h.id)).toContain('G07b');
    const peor = reglasQueEmpeoran(antes as never, despues).map((h) => h.id);
    expect(peor).not.toContain('G07b');
  });

  it('si no se pudo con un par, los demás se informan igual, y se dice que falta', async () => {
    romperElPrimerPar();
    expect(deG07(await estado(tres, [6, 9, 6]))).toMatchObject({
      sev: 'bloquea',
      motivo: 'solapes-sin-comparar',
      limpia: false,
    });
  });

  it('si la medición contra el límite falla, dice eso y no que falta contestar', async () => {
    const gj = { type: 'Polygon', coordinates: [[...cuadro(X, Y, az, 0)].reverse()] };
    const leido = await leerLimite(
      [{ nombre: 'l.geojson', datos: new TextEncoder().encode(JSON.stringify(gj)) }],
      { crearDocumento: () => null as never },
    );
    const base = await estado(tres, [6, 9, 6]);
    const e: Estado = { ...base, limite: estadoDe(leido, respuestaInicial(leido), null) };
    romper.si = () => true;
    const motivos = auditoriaDe(e).noVerificables.filter((x) => /^L0[4-7]$/.test(x.id));
    expect(motivos.map((x) => `${x.id} ${x.motivo}`)).toEqual([
      'L04 limite-sin-medir',
      'L05 limite-sin-medir',
      'L06 limite-sin-medir',
      'L07 limite-sin-medir',
    ]);
    // con su aviso para confirmar, y sin repetirlo en el grupo de las no evaluadas
    const ids = auditoriaDe(e).hallazgos.map((h) => h.id);
    expect(ids).toContain('L04b');
    expect(ids).not.toContain('no-verificable-limite-sin-medir');
  });
});
