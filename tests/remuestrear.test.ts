/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Remuestreo al ancho de trabajo (D-233).

   Lo que se fija acá es la promesa de la reparación: que REHACE el mapa sobre
   una grilla del ancho de trabajo, que después no queda variación de dosis por
   debajo de ese ancho —que es justo lo que el equipo no puede ejecutar— y que la
   superficie no se achica nunca.

   Hasta D-245 la promesa era la contraria: no tocar la geometría. Se cayó con un
   archivo real de 956 manchones que seguían siendo 956 después de remuestrear
   (ver el comentario de la reparación). */
import { describe, expect, it } from 'vitest';
import { aplicar, type Entorno } from '../src/engine/reparaciones';
import { costoDeCadaOpcionParaPruebas } from '../src/app/pantallas/Reparaciones';
import { areaDelRegistro } from '../src/io/partes';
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

describe('remuestrear al ancho de trabajo', () => {
  it('rehace la geometría: baja la cantidad de objetos', () => {
    /* Dieciséis celdas de 4 m entran en una sola de 16: tienen que salir unidas
       en un objeto, no seguir siendo dieciséis con otra etiqueta. */
    const m = grilla(4, 4, (f, c) => 10 + f + c);
    const r = aplicar('remuestrear-dominante', m, entorno(16));
    expect(r.mapa.registros.length).toBeLessThan(m.registros.length);
    expect(r.mapa.registros.length).toBe(1);
  });

  it('la superficie no se achica: la celda se cubre entera', () => {
    const m = grilla(4, 4, (f, c) => 10 + f + c);
    const r = aplicar('remuestrear-dominante', m, entorno(16));
    const ha = (x: Mapa) => x.registros.reduce((s, g) => s + Math.abs(areaDelRegistro(g)), 0);
    expect(ha(r.mapa)).toBeGreaterThanOrEqual(ha(m) - 1);
  });

  it('deja de haber variación por debajo del ancho de trabajo', () => {
    const m = grilla(6, 5, (f, c) => 1 + ((f * 6 + c) % 7));
    const r = aplicar('remuestrear-dominante', m, entorno(30));
    /* Una sola celda de 30 m cubre los 6 por 6 de 5 m: una sola dosis. */
    const distintas = new Set(r.mapa.dosis.map((t) => t[0]));
    expect(distintas.size).toBe(1);
  });

  it('un ancho más chico que la celda no cambia nada', () => {
    const m = grilla(3, 20, (f, c) => 10 + f + c);
    const r = aplicar('remuestrear-dominante', m, entorno(5));
    expect(r.mapa.dosis).toEqual(m.dosis);
  });

  it('sin ancho declarado devuelve el mapa igual y no rompe', () => {
    const m = grilla(3, 10, () => 12);
    const r = aplicar('remuestrear-dominante', m, { ...entorno(0) });
    expect(r.mapa.dosis).toEqual(m.dosis);
    expect(r.mapa.registros.length).toBe(m.registros.length);
  });

  it('sin dosis gana su celda y esa superficie no sale con dosis', () => {
    /* «Sin dosis» es una zona donde el equipo no aplica, no un dato que falta. Si
       manda en la celda, esa celda no sale: aplicar ahí sería poner producto
       donde la prescripción decía que no va.

       Cuatro celdas de 20 m sobre una grilla de 4x4 de 10 m. La de abajo a la
       izquierda queda entera sin dosis, así que tienen que sobrevivir tres. */
    const m = grilla(4, 10, () => 10);
    for (const i of [0, 1, 4, 5]) (m.dosis[i] as (number | null)[])[0] = null;
    const r = aplicar('remuestrear-dominante', m, entorno(20));
    const ha = (x: Mapa) => x.registros.reduce((s, g) => s + Math.abs(areaDelRegistro(g)), 0);
    expect(r.mapa.dosis.some((t) => t[0] === null)).toBe(false);
    /* Proporción y no valor absoluto: la entrada se mide en grados sobre el
       elipsoide y la salida en metros proyectados, así que los dos números no
       son comparables al milímetro. Lo que importa es que falte un cuarto. */
    expect(ha(r.mapa) / ha(m)).toBeCloseTo(0.75, 1);
  });

  it('con dosis en la mayor parte, la celda sale con dosis', () => {
    /* Al revés del anterior: un cuarto sin dosis no alcanza. El barral aplica en
       todo su ancho igual, así que el mapa dice lo que de verdad va a pasar. */
    const m = grilla(2, 10, () => 10);
    (m.dosis[0] as (number | null)[])[0] = null;
    const r = aplicar('remuestrear-dominante', m, entorno(20));
    expect(r.mapa.dosis.every((t) => t[0] === 10)).toBe(true);
  });

  it('M01 la ofrece: la pantalla de correcciones la tiene que encontrar', () => {
    /* El enganche real: M01 pide resolverse en Correcciones, y la opción dice que
       resuelve M01. Si alguien rompe cualquiera de las dos puntas, la reparación
       existe pero no hay forma de llegar a ella desde la interfaz. */
    const m = grilla(4, 4, (f, c) => 10 + f + c);
    const r = costoDeCadaOpcionParaPruebas(m, ['M01'], entorno(16));
    const ids = r.map((x) => (x.ok ? x.r.opcion.id : x.id));
    expect(ids).toContain('remuestrear-mayor');
    expect(ids).toContain('remuestrear-menor');
    expect(ids).toContain('remuestrear-dominante');
    expect(ids).toContain('remuestrear-dominante');
  });

  it('sin ancho no se ofrece: un botón que no hace nada es peor que ninguno', () => {
    const m = grilla(4, 4, (f, c) => 10 + f + c);
    const r = costoDeCadaOpcionParaPruebas(m, ['M01'], entorno(0));
    expect(r.map((x) => (x.ok ? x.r.opcion.id : x.id)).filter((i) => i.startsWith('remuestrear'))).toEqual([]);
  });

  /* Con manchones sueltos el remuestreo no tiene nada que hacer, pero agrandar sí: es
     la reparación que se hizo para ese caso (D-237) y no se ofrecía nunca, porque M01
     miraba solo el remuestreo (D-267). */
  it('con manchones sueltos manda a Reparaciones, y ahí está agrandar', () => {
    const m = sueltos(9, 20, 200, (i) => 10 + i);
    const h = M01DePrueba(m, 60);
    expect(h?.resolverEn).toBe('reparaciones');
    const r = costoDeCadaOpcionParaPruebas(m, ['M01'], entorno(60));
    expect(r.map((x) => (x.ok ? x.r.opcion.id : x.id))).toContain('agrandar-al-ancho');
  });

  it('si no hay nada para hacer no manda a una pantalla vacía', () => {
    /* Cuadrados de 100 m sueltos: avisa, porque el ancho se estima por lo bajo, pero
       ya son más anchos que la franja y no hay nada que agrandar ni remuestrear. */
    const m = sueltos(9, 100, 400, (i) => 10 + i);
    const h = M01DePrueba(m, 60);
    expect(h?.id).toBe('M01');
    expect(h?.resolverEn).toBeUndefined();
    expect(costoDeCadaOpcionParaPruebas(m, ['M01'], entorno(60))).toEqual([]);
  });

  it('con zonas pegadas sí manda a Correcciones', () => {
    const m = grilla(6, 5, (f, c) => 10 + ((f + c) % 3));
    const h = M01DePrueba(m, 30);
    expect(h?.id).toBe('M01');
    expect(h?.resolverEn).toBe('reparaciones');
  });

  it('los tres criterios dan lo que prometen', () => {
    /* Una celda de 20 m con cuatro zonas iguales de 10 m: 10, 20, 30 y 40.
       Mismas superficies, así que la dominante desempata por la menor. */
    const m = grilla(2, 10, (f, c) => 10 + (f * 2 + c) * 10);
    const de = (id: Parameters<typeof aplicar>[0]) =>
      aplicar(id, m, entorno(20)).mapa.dosis.map((t) => t[0]);
    /* Sale UN objeto, porque las cuatro celdas se unen al tener la misma dosis. */
    expect(de('remuestrear-mayor')).toEqual([40]);
    expect(de('remuestrear-menor')).toEqual([10]);
    expect(de('remuestrear-dominante')).toEqual([10]);
  });

  it('la dominante es la que más superficie cubre, no la más repetida', () => {
    /* Tres zonas de 10 m con dosis 7 y una sola con 9, pero la de 9 es la única
       en su celda... no: acá las cuatro caen en la misma celda de 20 m, así que
       gana 7, que cubre tres cuartos. */
    const m = grilla(2, 10, (f, c) => (f === 1 && c === 1 ? 9 : 7));
    const d = aplicar('remuestrear-dominante', m, entorno(20)).mapa.dosis.map((t) => t[0]);
    expect(d).toEqual([7]);
  });

  it('NINGÚN criterio inventa valores: todos salen del mapa original', () => {
    /* La propiedad que define a los tres desde que se sacó el promedio (D-248).
       Era el único que devolvía una dosis que no estaba, y con un mapa de clases
       dejaba cientos de valores donde había tres. */
    const m = grilla(4, 4, (f, c) => 10 + 3 * f + c);
    const originales = new Set(m.dosis.map((t) => t[0]));
    for (const id of ['remuestrear-mayor', 'remuestrear-menor', 'remuestrear-dominante'] as const) {
      for (const t of aplicar(id, m, entorno(16)).mapa.dosis) {
        expect(originales.has(t[0])).toBe(true);
      }
    }
  });

  it('es con presupuesto de error: cambia dosis, así que nunca es técnica', () => {
    const m = grilla(4, 4, (f, c) => 10 + 5 * f + c);
    const r = aplicar('remuestrear-dominante', m, entorno(16));
    /* La familia no se declara, se mide: si movió dosis, sale «con-costo» sola. */
    expect(r.familia).toBe('con-costo');
    expect(r.opcion.familiaDeclarada).toBe('con-costo');
  });
});
