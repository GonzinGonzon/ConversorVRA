/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Remuestreo al ancho de trabajo (D-233).

   Lo que se fija acá es la promesa de la reparación: que la geometría NO se
   toca, que el producto total se conserva, y que después no queda variación de
   dosis por debajo del ancho de trabajo, que es justo lo que el equipo no puede
   ejecutar. */
import { describe, expect, it } from 'vitest';
import { aplicar, type Entorno } from '../src/engine/reparaciones';
import { costoDeCadaOpcionParaPruebas } from '../src/app/pantallas/Reparaciones';
import { aHectareas, areaDelRegistro } from '../src/io/geometria';
import type { Mapa } from '../src/engine/mapa';
import type { Registro } from '../src/io/shp';
import { REGLAS } from '../src/engine/reglas';

/* Celdas cuadradas de `ladoM` metros, en una grilla de `n` por `n`, arrancando
   en el ecuador para que un grado de longitud y uno de latitud midan casi lo
   mismo y las cuentas del test se lean a ojo.

   El anillo va en sentido horario a propósito: así `areaDelRegistro`, que suma
   áreas firmadas para que los huecos resten, devuelve positivo. */
function grilla(n: number, ladoM: number, dosisDe: (f: number, c: number) => number): Mapa {
  const g = ladoM / 111320;
  const registros: Registro[] = [];
  const dosis: (number | null)[][] = [];
  for (let f = 0; f < n; f++) {
    for (let c = 0; c < n; c++) {
      const x = c * g;
      const y = f * g;
      registros.push({
        anillos: [[[x, y], [x, y + g], [x + g, y + g], [x + g, y], [x, y]]],
      } as unknown as Registro);
      dosis.push([dosisDe(f, c)]);
    }
  }
  return { registros, dosis } as Mapa;
}

/* Manchones separados: uno por celda de `pasoM`, cada uno de `ladoM`. Es la forma
   del lote de ejemplo, y la que hace que el remuestreo no tenga nada que hacer. */
function sueltos(n: number, ladoM: number, pasoM: number, dosisDe: (i: number) => number): Mapa {
  const g = ladoM / 111320;
  const p = pasoM / 111320;
  const registros: Registro[] = [];
  const dosis: (number | null)[][] = [];
  for (let i = 0; i < n; i++) {
    const x = (i % 3) * p;
    const y = Math.floor(i / 3) * p;
    registros.push({
      anillos: [[[x, y], [x, y + g], [x + g, y + g], [x + g, y], [x, y]]],
    } as unknown as Registro);
    dosis.push([dosisDe(i)]);
  }
  return { registros, dosis } as Mapa;
}

/** Corre solo M01 sobre un mapa, con el ancho dado y nada más declarado. */
function M01DePrueba(m: Mapa, ancho: number) {
  const regla = REGLAS.find((r) => r.id === 'M01');
  const salida = regla?.evaluar({
    mapa: m,
    dosis: m.dosis,
    indiceProducto: 0,
    anchoDeTrabajo: ancho,
    incremento: null,
  } as never);
  return salida?.hallazgos?.[0];
}

const entorno = (ancho: number): Entorno =>
  ({
    perfil: null,
    toleranciaTecnica: 0.01,
    toleranciaSimplificacion: 1,
    fragmentoMinimoHa: 0.01,
    anchoDeTrabajo: ancho,
  }) as Entorno;

const productoTotal = (m: Mapa): number =>
  m.registros.reduce(
    (s, r, i) => s + aHectareas(Math.abs(areaDelRegistro(r))) * ((m.dosis[i] ?? [])[0] ?? 0),
    0,
  );

describe('remuestrear al ancho de trabajo', () => {
  it('no toca la geometría: los mismos anillos, punto por punto', () => {
    const m = grilla(4, 4, (f, c) => 10 + f + c);
    const r = aplicar('remuestrear-promedio', m, entorno(16));
    expect(r.mapa.registros.length).toBe(m.registros.length);
    for (let i = 0; i < m.registros.length; i++) {
      expect(r.mapa.registros[i]?.anillos).toEqual(m.registros[i]?.anillos);
    }
  });

  it('conserva la superficie tratada', () => {
    const m = grilla(4, 4, (f, c) => 10 + f + c);
    const r = aplicar('remuestrear-promedio', m, entorno(16));
    const ha = (x: Mapa) => x.registros.reduce((s, g) => s + Math.abs(areaDelRegistro(g)), 0);
    expect(ha(r.mapa)).toBeCloseTo(ha(m), 6);
  });

  it('conserva el producto total, que es para lo que se pondera por superficie', () => {
    const m = grilla(4, 4, (f, c) => 10 + 3 * f + c);
    const r = aplicar('remuestrear-promedio', m, entorno(16));
    expect(productoTotal(r.mapa)).toBeCloseTo(productoTotal(m), 2);
  });

  it('con celdas iguales, la dosis nueva es el promedio simple de las viejas', () => {
    /* Cuatro celdas de 10 m en una de 20: 10, 20, 30 y 40 dan 25. */
    const m = grilla(2, 10, (f, c) => 10 + (f * 2 + c) * 10);
    const r = aplicar('remuestrear-promedio', m, entorno(20));
    for (const t of r.mapa.dosis) expect(t[0]).toBeCloseTo(25, 2);
  });

  it('deja de haber variación por debajo del ancho de trabajo', () => {
    const m = grilla(6, 5, (f, c) => 1 + ((f * 6 + c) % 7));
    const r = aplicar('remuestrear-promedio', m, entorno(30));
    /* Una sola celda de 30 m cubre los 6 por 6 de 5 m: una sola dosis. */
    const distintas = new Set(r.mapa.dosis.map((t) => t[0]));
    expect(distintas.size).toBe(1);
  });

  it('un ancho más chico que la celda no cambia nada', () => {
    const m = grilla(3, 20, (f, c) => 10 + f + c);
    const r = aplicar('remuestrear-promedio', m, entorno(5));
    expect(r.mapa.dosis).toEqual(m.dosis);
  });

  it('sin ancho declarado devuelve el mapa igual y no rompe', () => {
    const m = grilla(3, 10, () => 12);
    const r = aplicar('remuestrear-promedio', m, { ...entorno(0) });
    expect(r.mapa.dosis).toEqual(m.dosis);
    expect(r.mapa.registros.length).toBe(m.registros.length);
  });

  it('respeta los nulos: una zona sin dosis sigue sin dosis', () => {
    const m = grilla(2, 10, (f, c) => 10 + f + c);
    (m.dosis[0] as (number | null)[])[0] = null;
    const r = aplicar('remuestrear-promedio', m, entorno(20));
    expect(r.mapa.dosis[0]?.[0]).toBeNull();
    expect(r.mapa.dosis[1]?.[0]).not.toBeNull();
  });

  it('M01 la ofrece: la pantalla de correcciones la tiene que encontrar', () => {
    /* El enganche real: M01 pide resolverse en Correcciones, y la opción dice que
       resuelve M01. Si alguien rompe cualquiera de las dos puntas, la reparación
       existe pero no hay forma de llegar a ella desde la interfaz. */
    const m = grilla(4, 4, (f, c) => 10 + f + c);
    const r = costoDeCadaOpcionParaPruebas(m, ['M01'], entorno(16), {} as never);
    const ids = r.map((x) => (x.ok ? x.r.opcion.id : x.id));
    expect(ids).toContain('remuestrear-mayor');
    expect(ids).toContain('remuestrear-menor');
    expect(ids).toContain('remuestrear-promedio');
    expect(ids).toContain('remuestrear-dominante');
  });

  it('sin ancho no se ofrece: un botón que no hace nada es peor que ninguno', () => {
    const m = grilla(4, 4, (f, c) => 10 + f + c);
    const r = costoDeCadaOpcionParaPruebas(m, ['M01'], entorno(0), {} as never);
    expect(r.map((x) => (x.ok ? x.r.opcion.id : x.id)).filter((i) => i.startsWith('remuestrear'))).toEqual([]);
  });

  it('con zonas sueltas no manda a una pantalla vacía', () => {
    /* El lote de ejemplo son manchones separados: con celda de 60 m cada uno cae
       solo, el remuestreo no cambia nada y Correcciones quedaría vacía. M01 tiene
       que avisar igual, pero sin el botón que no lleva a ningún lado. */
    const m = sueltos(9, 20, 200, (i) => 10 + i);
    const h = M01DePrueba(m, 60);
    expect(h?.id).toBe('M01');
    expect(h?.resolverEn).toBeUndefined();
  });

  it('con zonas pegadas sí manda a Correcciones', () => {
    const m = grilla(6, 5, (f, c) => 10 + ((f + c) % 3));
    const h = M01DePrueba(m, 30);
    expect(h?.id).toBe('M01');
    expect(h?.resolverEn).toBe('reparaciones');
  });

  it('los cuatro criterios dan lo que prometen', () => {
    /* Una celda de 20 m con cuatro zonas iguales de 10 m: 10, 20, 30 y 40.
       Mismas superficies, así que la dominante desempata por la menor. */
    const m = grilla(2, 10, (f, c) => 10 + (f * 2 + c) * 10);
    const de = (id: Parameters<typeof aplicar>[0]) =>
      aplicar(id, m, entorno(20)).mapa.dosis.map((t) => t[0]);
    expect(de('remuestrear-mayor')).toEqual([40, 40, 40, 40]);
    expect(de('remuestrear-menor')).toEqual([10, 10, 10, 10]);
    expect(de('remuestrear-promedio')).toEqual([25, 25, 25, 25]);
    expect(de('remuestrear-dominante')).toEqual([10, 10, 10, 10]);
  });

  it('la dominante es la que más superficie cubre, no la más repetida', () => {
    /* Tres zonas de 10 m con dosis 7 y una sola con 9, pero la de 9 es la única
       en su celda... no: acá las cuatro caen en la misma celda de 20 m, así que
       gana 7, que cubre tres cuartos. */
    const m = grilla(2, 10, (f, c) => (f === 1 && c === 1 ? 9 : 7));
    const d = aplicar('remuestrear-dominante', m, entorno(20)).mapa.dosis.map((t) => t[0]);
    expect(d).toEqual([7, 7, 7, 7]);
  });

  it('solo el promedio inventa valores: los otros tres salen del mapa original', () => {
    const m = grilla(4, 4, (f, c) => 10 + 3 * f + c);
    const originales = new Set(m.dosis.map((t) => t[0]));
    for (const id of ['remuestrear-mayor', 'remuestrear-menor', 'remuestrear-dominante'] as const) {
      for (const t of aplicar(id, m, entorno(16)).mapa.dosis) {
        expect(originales.has(t[0])).toBe(true);
      }
    }
  });

  it('el escalón solo toca el promedio, que es el único que lo necesita', () => {
    const m = grilla(2, 10, (f, c) => 10 + (f * 2 + c) * 7);
    const con = { ...entorno(20), incrementos: [5] } as Entorno;
    // 10, 17, 24, 31 -> promedio 20,5 -> con escalón 5 queda 20
    expect(aplicar('remuestrear-promedio', m, con).mapa.dosis[0]?.[0]).toBe(20);
    // los otros devuelven un valor original, sin redondear
    expect(aplicar('remuestrear-mayor', m, con).mapa.dosis[0]?.[0]).toBe(31);
    expect(aplicar('remuestrear-menor', m, con).mapa.dosis[0]?.[0]).toBe(10);
  });

  it('es con presupuesto de error: cambia dosis, así que nunca es técnica', () => {
    const m = grilla(4, 4, (f, c) => 10 + 5 * f + c);
    const r = aplicar('remuestrear-promedio', m, entorno(16));
    /* La familia no se declara, se mide: si movió dosis, sale «con-costo» sola. */
    expect(r.familia).toBe('con-costo');
    expect(r.opcion.familiaDeclarada).toBe('con-costo');
  });
});
