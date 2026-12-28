/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Reparaciones con costo del límite (docs/06 §6).

   Criterio del anexo: F-R12 (recortar, con antes y después y deshacer), F-R16
   (fragmentos mínimos) y F-R17 (una reparación que hace saltar otra regla se
   avisa ANTES de confirmar).

   Como siempre, los rectángulos son de medidas conocidas: las hectáreas que
   tienen que salir se saben de antemano. */

import { describe, expect, it } from 'vitest';
import {
  contarFragmentos,
  absorberFragmentos,
  hayHuecosEnElContorno,
  intercambiarEjesDelLimite,
  lineaAPoligono,
  quitarSobreExclusiones,
  recortarAlLimite,
  sinHuecosEnElContorno,
  unirSolapadosDeIgualDosis,
} from '../src/engine/limite/recortar';
import { estadoDe, limiteCon } from '../src/app/limite-app';
import { aplicar, fragmentosQueDeja, opcionesPara, type Entorno } from '../src/engine/reparaciones';
import { cambiaAlgo, esTecnica, medir, type Mapa } from '../src/engine/mapa';
import { reglasQueEmpeoran } from '../src/engine/motor';
import { buscarSolapes, prepararMedicion } from '../src/engine/limite/medir';
import { CONFIG } from '../src/config/app';
import { perfilPorId } from '../src/profiles/cargar';
import { alReves, B0, P0, rect } from './fixtures/limites';
import type { Anillo, Registro } from '../src/io/shp';
import type { LimiteLeido, PoligonoLimite } from '../src/io/limite/modelo';

/** Un límite «leído» armado a mano: estas pruebas no leen archivos, prueban qué
    pasa con los polígonos ya normalizados. */
const leido = (poligonos: PoligonoLimite[]): LimiteLeido => ({
  formato: 'shapefile',
  nombre: 'limite',
  poligonos,
  crs: { clase: 'wgs84', nombre: 'WGS 84', wkt: '' },
  huella: 'x'.repeat(64),
  ignorados: { puntos: 0, lineas: 0, remotos: 0, conAltura: 0, vacias: 0 },
  avisos: [],
  lineasConvertibles: [],
});

const lote = (a: Anillo, huecos: Anillo[] = [], n = 1): PoligonoLimite => ({
  n,
  exterior: a,
  huecos,
  nombre: null,
});

const reg = (a: Anillo, n = 1): Registro => ({ numero: n, tipo: 5, anillos: [a] });

/** P0 son cuatro cuadrantes de 25 ha que cubren exactamente B0 (100 ha). */
const mapaP0 = (): Mapa => ({
  registros: P0().map((p, i) => reg(p.anillo, i + 1)),
  dosis: P0().map((p) => [p.dosis]),
});

const ENTORNO: Entorno = {
  perfil: null,
  toleranciaTecnica: CONFIG.toleranciaTecnica,
  toleranciaSimplificacion: CONFIG.toleranciaSimplificacion,
  fragmentoMinimoHa: CONFIG.fragmentoMinimoHa,
};

const ha = (m: Mapa): number => medir(m).hectareas;

/* ==================== F-R12: recortar al límite ==================== */

describe('F-R12: recortar la prescripción al límite', () => {
  it('quita lo que cae afuera y deja lo de adentro', () => {
    // un manchón de 3 ha pegado por fuera del lado este
    const m: Mapa = {
      registros: [...mapaP0().registros, reg(rect(1000, 0, 100, 300), 5)],
      dosis: [...mapaP0().dosis, [20]],
    };
    expect(ha(m)).toBeCloseTo(103, 1);

    const r = recortarAlLimite(m, [lote(B0())]);
    expect(ha(r)).toBeCloseTo(100, 1);
    /* El manchón de afuera arranca justo sobre el borde del lote, así que el
       recorte le deja una astilla de superficie cero. No es un polígono: se
       descarta y quedan los cuatro cuadrantes. */
    expect(r.registros.length).toBe(4);
  });

  it('puede AUMENTAR los polígonos: el borde parte un manchón en dos', () => {
    /* Un manchón que cruza el lote de lado a lado por el medio de un hueco:
       al recortar queda partido. Es lo que avisa el texto de la reparación. */
    const conHueco = lote(B0(), [rect(400, 0, 200, 1000)]);
    const m: Mapa = { registros: [reg(rect(0, 400, 1000, 200))], dosis: [[20]] };
    const r = recortarAlLimite(m, [conHueco]);
    expect(r.registros.length).toBeGreaterThan(m.registros.length);
    expect(ha(r)).toBeLessThan(ha(m));
  });

  it('conserva la dosis de cada pedazo', () => {
    const m: Mapa = { registros: [reg(rect(500, 0, 1000, 500))], dosis: [[42]] };
    const r = recortarAlLimite(m, [lote(B0())]);
    expect(new Set(r.dosis.map((d) => d[0]))).toEqual(new Set([42]));
  });

  it('sin lotes elegidos no toca nada', () => {
    const m = mapaP0();
    expect(recortarAlLimite(m, [])).toBe(m);
  });

  it('no modifica el mapa que recibe', () => {
    const m = mapaP0();
    const antes = m.registros.length;
    recortarAlLimite(m, [lote(rect(0, 0, 500, 500))]);
    expect(m.registros.length).toBe(antes);
  });

  it('cuesta hectáreas, así que nunca es técnica', () => {
    const m: Mapa = {
      registros: [...mapaP0().registros, reg(rect(1000, 0, 100, 300), 5)],
      dosis: [...mapaP0().dosis, [20]],
    };
    const r = aplicar('recortar-al-limite', m, { ...ENTORNO, lotes: [lote(B0())] });
    expect(r.presupuesto.delta.hectareas).toBeLessThan(0);
    expect(r.familia).toBe('con-costo');
    expect(cambiaAlgo(r.presupuesto)).toBe(true);
  });

  it('deshacer es volver al mapa de antes: el original nunca se tocó', () => {
    const m = mapaP0();
    const copia = { registros: [...m.registros], dosis: [...m.dosis] };
    const r = aplicar('recortar-al-limite', m, { ...ENTORNO, lotes: [lote(rect(0, 0, 500, 500))] });
    expect(r.mapa).not.toBe(m);
    expect(m.registros).toEqual(copia.registros);
    expect(m.dosis).toEqual(copia.dosis);
  });
});

/* ==================== quitar sobre exclusiones ==================== */

describe('quitar la dosis sobre las exclusiones', () => {
  it('le saca a cada manchón la parte que pisa una exclusión', () => {
    const laguna = rect(100, 100, 141.42, 141.42); // ~2 ha
    const m = mapaP0();
    const r = quitarSobreExclusiones(m, [lote(laguna, [], 2)]);
    expect(ha(r)).toBeCloseTo(98, 1);
  });

  it('un manchón que queda con un agujero sigue siendo un solo polígono', () => {
    const laguna = rect(200, 200, 100, 100);
    const m: Mapa = { registros: [reg(rect(0, 0, 500, 500))], dosis: [[20]] };
    const r = quitarSobreExclusiones(m, [lote(laguna, [], 2)]);
    expect(r.registros.length).toBe(1);
    expect(r.registros[0]!.anillos.length).toBe(2); // exterior + el agujero
  });

  it('sin exclusiones no toca nada', () => {
    const m = mapaP0();
    expect(quitarSobreExclusiones(m, [])).toBe(m);
  });

  it('cuesta, así que nunca es técnica', () => {
    const r = aplicar('quitar-sobre-exclusiones', mapaP0(), {
      ...ENTORNO,
      exclusiones: [lote(rect(100, 100, 141.42, 141.42), [], 2)],
    });
    expect(r.familia).toBe('con-costo');
    expect(r.presupuesto.delta.hectareas).toBeLessThan(0);
  });
});

/* ==================== F-R16: fragmentos mínimos ==================== */

describe('F-R16: fragmentos mínimos tras recortar', () => {
  const conAstilla = (): Mapa => ({
    registros: [reg(rect(0, 0, 500, 500), 1), reg(rect(600, 0, 20, 20), 2)],
    dosis: [[20], [20]],
  });

  it('los cuenta y suma sus hectáreas', () => {
    // 20 x 20 m son 0,04 ha, por debajo del umbral de 0,05
    const c = contarFragmentos(conAstilla(), CONFIG.fragmentoMinimoHa);
    expect(c.cuantos).toBe(1);
    expect(c.hectareas).toBeCloseTo(0.04, 2);
  });

  /* La astilla de verdad es la que deja el recorte: queda PEGADA a su zona, con
     otra dosis. La suelta a 100 m es otra cosa y se prueba aparte. */
  const astillaPegada = (): Mapa => ({
    registros: [reg(rect(0, 0, 500, 500), 1), reg(rect(500, 0, 20, 20), 2)],
    dosis: [[20], [30]],
  });

  it('la funde en el vecino: toma su dosis y NO se pierde superficie', () => {
    const m = astillaPegada();
    const antes = ha(m);
    const r = absorberFragmentos(m, CONFIG.fragmentoMinimoHa);
    expect(r.registros.length).toBe(1);
    expect(r.dosis[0]?.[0]).toBe(20);
    /* Lo que más importa de toda la reparación: la superficie entra y sale igual.
       Antes esto borraba las astillas y se llevaba lote con ellas. */
    expect(ha(r)).toBeCloseTo(antes, 2);
  });

  it('una astilla suelta y de igual dosis no tiene a quién fundirse: no se borra', () => {
    const m = conAstilla();
    const r = absorberFragmentos(m, CONFIG.fragmentoMinimoHa);
    expect(ha(r)).toBeCloseTo(ha(m), 2);
    expect(r.registros.length).toBe(2);
  });

  it('se ofrece como reparación aparte, con su propia confirmación', () => {
    const r = aplicar('absorber-fragmentos', astillaPegada(), ENTORNO);
    expect(r.opcion.familiaDeclarada).toBe('con-costo');
    expect(r.presupuesto.delta.objetos).toBe(-1);
    /* La superficie no se mueve: el costo de esta reparación es de dosis, no de
       lote. */
    expect(r.presupuesto.delta.hectareas).toBeCloseTo(0, 3);
    expect(cambiaAlgo(r.presupuesto)).toBe(true);
  });

  it('sin astillas no cambia nada, así que no se ofrece', () => {
    const r = aplicar('absorber-fragmentos', mapaP0(), ENTORNO);
    expect(cambiaAlgo(r.presupuesto)).toBe(false);
  });

  it('una reparación avisa cuántas astillas deja', () => {
    const m: Mapa = {
      registros: [reg(rect(0, 0, 500, 500), 1), reg(rect(999, 0, 30, 30), 2)],
      dosis: [[20], [20]],
    };
    const r = aplicar('recortar-al-limite', m, { ...ENTORNO, lotes: [lote(B0())] });
    expect(fragmentosQueDeja(r, ENTORNO).cuantos).toBeGreaterThan(0);
  });
});

/* ==================== G07: unir solapados de igual dosis ==================== */

describe('unir los polígonos solapados con la misma dosis', () => {
  const solapados = (): Mapa => ({
    registros: [reg(rect(0, 0, 500, 500), 1), reg(rect(400, 0, 500, 500), 2)],
    dosis: [[20], [20]],
  });

  it('deja de contar dos veces la superficie compartida', () => {
    const m = solapados();
    // sumadas por separado son 50 ha, pero cubren 45
    expect(ha(m)).toBeCloseTo(50, 1);
    const r = unirSolapadosDeIgualDosis(m);
    expect(r.registros.length).toBe(1);
    expect(ha(r)).toBeCloseTo(45, 1);
  });

  it('después de unir, G07 no encuentra nada', () => {
    const r = unirSolapadosDeIgualDosis(solapados());
    const c = prepararMedicion(r.registros, [], []);
    expect(buscarSolapes(c, r.registros.map((x) => x.numero), r.dosis)).toEqual([]);
  });

  it('no junta dosis distintas', () => {
    const m: Mapa = {
      registros: [reg(rect(0, 0, 500, 500), 1), reg(rect(400, 0, 500, 500), 2)],
      dosis: [[20], [40]],
    };
    const r = unirSolapadosDeIgualDosis(m);
    expect(r.registros.length).toBe(2);
    expect(new Set(r.dosis.map((d) => d[0]))).toEqual(new Set([20, 40]));
  });

  it('se declara técnica, pero las cifras mandan: baja hectáreas, así que cuesta', () => {
    const r = aplicar('unir-solapados', solapados(), ENTORNO);
    expect(r.opcion.familiaDeclarada).toBe('tecnica');
    // el solape se contaba dos veces: al unir, la superficie medida baja
    expect(r.familia).toBe('con-costo');
  });
});

/* ==================== F-R17: una reparación que empeora otra regla ==================== */

describe('F-R17: si una reparación hace saltar otra regla, se avisa antes', () => {
  it('recortar parte manchones y puede pasarse del límite del equipo', async () => {
    const { leerEntradas, resumirColumna } = await import('../src/io/leer');
    const { escribirShapefile, WKT_WGS84 } = await import('../src/io/escribir');
    const { mapaDe } = await import('../src/engine/mapa');

    /* Un lote con tres franjas de exclusión: cada manchón que las cruza se parte
       en cuatro. Con un equipo que acepta pocos polígonos, arreglar L05 rompe P04. */
    const franjas = [rect(200, 0, 100, 1000), rect(450, 0, 100, 1000), rect(700, 0, 100, 1000)];
    const conFranjas = lote(B0(), franjas);
    const bandas = [rect(0, 100, 1000, 150), rect(0, 400, 1000, 150), rect(0, 700, 1000, 150)];

    const e = escribirShapefile(
      bandas.map((a, i) => ({ anillos: [a], atributos: { dosis: [6, 9, 12][i] as number } })),
      [{ nombre: 'dosis', tipo: 'N', largo: 9, decimales: 2 }],
      { prj: WKT_WGS84 },
    );
    const l = await leerEntradas(
      [
        { nombre: 'p.shp', datos: e.shp },
        { nombre: 'p.shx', datos: e.shx },
        { nombre: 'p.dbf', datos: e.dbf },
        { nombre: 'p.prj', datos: e.prj as Uint8Array },
      ],
      { area: CONFIG.areaDeTrabajo },
    );
    const m = mapaDe(l, [resumirColumna(l, 'dosis')]);

    const r = aplicar('recortar-al-limite', m, { ...ENTORNO, lotes: [conFranjas] });
    // de 3 bandas a 12 pedazos
    expect(r.presupuesto.despues.objetos).toBeGreaterThan(r.presupuesto.antes.objetos);

    // con un equipo que acepta 5, lo que estaba bien pasa a bloquear
    const { auditar } = await import('../src/engine/motor');
    const base = {
      lectura: l,
      perfil: {
        ...perfilPorId('cuffia-ag9500')!,
        geometria: { limite: { unidad: 'objetos' as const, valor: 5 } },
      },
      limite: { clase: 'no-cargado' as const },
      solapesSinComparar: [],
      solapes: [],
      midiendoLimite: false,
      anchoDeTrabajo: null,
      fechaDelDato: null,
      hoy: '2026-12-23',
      columna: 'dosis',
      resumen: resumirColumna(l, 'dosis'),
      unidad: 'L/ha',
      clase: 'mezcla' as const,
      fueraDeZona: 0,
      totalEsperado: null,
      marbeteMinimo: null,
      marbeteMaximo: null,
      umbralBalance: CONFIG.umbralBalance,
      excedenteTolerado: CONFIG.excedenteTolerado,
      superposicionMinima: CONFIG.superposicionMinima,
      areaDeTrabajo: CONFIG.areaDeTrabajo,
      salteados: new Set<string>(),
      modoExperto: false,
      tarea: 'pulverizacion' as const,
      distanciaSurco: null,
      incremento: null,
      productos: [
        {
          columna: 'dosis',
          unidad: 'L/ha',
          distanciaSurco: null,
          incremento: null,
          clase: 'mezcla' as const,
          fueraDeZona: 0,
          totalEsperado: null,
          marbeteMinimo: null,
          marbeteMaximo: null,
        },
      ],
      resumenes: [null],
      indiceProducto: 0,
    };
    const antes = { ...base, mapa: m, cifras: medir(m) };
    const despues = { ...base, mapa: r.mapa, cifras: medir(r.mapa) };

    expect(auditar(antes).hallazgos.find((h) => h.id === 'P04')?.sev).toBe('listo');
    const empeoran = reglasQueEmpeoran(antes, despues);
    expect(empeoran.map((h) => h.id), 'P04 tendría que empeorar').toContain('P04');
    expect(empeoran.find((h) => h.id === 'P04')?.sev).toBe('bloquea');
  });

  it('una reparación que no empeora nada no dispara el aviso', async () => {
    const { auditar } = await import('../src/engine/motor');
    void auditar;
    const m = mapaP0();
    const r = aplicar('agrupar-multiparte', m, ENTORNO);
    expect(r.familia).toBe('tecnica');
    expect(esTecnica(r.presupuesto, CONFIG.toleranciaTecnica)).toBe(true);
  });
});

/* ==================== reparaciones del límite ==================== */

describe('reparaciones del propio límite', () => {
  it('una línea casi cerrada se convierte en polígono', () => {
    const abierta = B0().slice(0, -1) as Anillo;
    const p = lineaAPoligono(abierta);
    const primero = p.exterior[0] as readonly [number, number];
    const ultimo = p.exterior[p.exterior.length - 1] as readonly [number, number];
    expect(primero).toEqual(ultimo);
  });

  it('una línea ya cerrada no se duplica el vértice', () => {
    const p = lineaAPoligono(B0());
    expect(p.exterior.length).toBe(B0().length);
  });

  it('intercambiar ejes da vuelta todos los anillos, huecos incluidos', () => {
    const original = lote(B0(), [rect(100, 100, 100, 100)]);
    const dado = intercambiarEjesDelLimite(original);
    const a = original.exterior[0] as readonly [number, number];
    const b = dado.exterior[0] as readonly [number, number];
    expect(b[0]).toBe(a[1]);
    expect(b[1]).toBe(a[0]);
    expect(dado.huecos).toHaveLength(1);
  });
});

/* ========== P-53: quitar los huecos del contorno del lote (L08, D-140) ========== */

/* Lo que esta reparación tiene de distinto a todas las demás: NO toca la
   prescripción. El presupuesto de error se mide sobre las cifras del mapa, así que
   medida ahí da cero y saldría técnica, o sea aplicable sola, que es justo lo que
   docs/01 §6 no deja para algo que mueve hectáreas. El costo está en la superficie
   del lote —de ahí salen las cifras de L04 y L07— y es ahí donde se mide.

   B0 son 100 ha. Con un hueco de 100 × 100 m el lote mide 99: sacarlo lo lleva a
   100, que es un 1 % y queda muy por encima de la tolerancia técnica. */
describe('P-53: quitar los huecos del contorno del lote', () => {
  const HUECO = () => alReves(rect(100, 100, 100, 100));
  const conHueco = (): PoligonoLimite => lote(B0(), [HUECO()]);
  const entornoConHuecos = () => ({ ...ENTORNO, lotes: [conHueco()] });

  it('deja el contorno exterior y saca los anillos interiores', () => {
    const [dado] = sinHuecosEnElContorno([conHueco()]);
    expect(dado?.huecos).toEqual([]);
    expect(dado?.exterior).toEqual(B0());
  });

  it('un lote sin huecos vuelve como estaba', () => {
    const sin = lote(B0());
    expect(sinHuecosEnElContorno([sin])).toEqual([sin]);
    expect(hayHuecosEnElContorno([sin])).toBe(false);
    expect(hayHuecosEnElContorno([conHueco()])).toBe(true);
  });

  it('no cambia ni una cifra de la prescripción', () => {
    const r = aplicar('quitar-huecos-del-limite', mapaP0(), entornoConHuecos());
    expect(cambiaAlgo(r.presupuesto)).toBe(false);
    expect(ha(r.mapa)).toBeCloseTo(ha(mapaP0()), 6);
    expect(r.mapa.registros.length).toBe(mapaP0().registros.length);
  });

  it('mide cuánto crece el lote y por eso queda con costo', () => {
    const r = aplicar('quitar-huecos-del-limite', mapaP0(), entornoConHuecos());
    expect(r.cambiaLimite?.haAntes).toBeCloseTo(99, 1);
    expect(r.cambiaLimite?.haDespues).toBeCloseTo(100, 1);
    expect(r.familia).toBe('con-costo');
    /* Y el presupuesto por sí solo la daría técnica: esto es lo que demuestra que
       la familia sale de la medición del lote y no de lo que la opción declara. */
    expect(esTecnica(r.presupuesto, CONFIG.toleranciaTecnica)).toBe(true);
  });

  it('la familia se mide, no se cree: con tolerancia de sobra sale técnica', () => {
    const r = aplicar('quitar-huecos-del-limite', mapaP0(), {
      ...entornoConHuecos(),
      toleranciaTecnica: 1,
    });
    expect(r.familia).toBe('tecnica');
  });

  it('devuelve el límite reparado, no el mapa', () => {
    const r = aplicar('quitar-huecos-del-limite', mapaP0(), entornoConHuecos());
    expect(r.cambiaLimite?.lotes).toHaveLength(1);
    expect(r.cambiaLimite?.lotes[0]?.huecos).toEqual([]);
  });

  it('se ofrece para L08 solo si hay huecos que sacar', () => {
    expect(opcionesPara(['L08'], entornoConHuecos()).map((o) => o.id)).toEqual([
      'quitar-huecos-del-limite',
    ]);
    expect(opcionesPara(['L08'], { ...ENTORNO, lotes: [lote(B0())] })).toEqual([]);
    expect(opcionesPara(['L08'], ENTORNO)).toEqual([]);
  });

  it('sin límite cargado, aplicarla es un error y no un mapa a medias', () => {
    expect(() => aplicar('quitar-huecos-del-limite', mapaP0(), ENTORNO)).toThrow(/límite/i);
  });

  /* La mitad que importa: el hueco sale del contorno pero sigue siendo exclusión.
     `resolver` ya lo había puesto ahí, así que L06 lo sigue viendo y la salida lo
     sigue escribiendo. Si se perdiera, la reparación estaría escondiendo un
     obstáculo real, que es lo contrario de lo que pide P-50. */
  it('el hueco se sigue informando como exclusión', () => {
    const l = leido([conHueco()]);
    const respuesta = { clases: new Map([[1, 'lote' as const]]), elegidos: new Set([1]) };
    const antes = estadoDe(l, respuesta, mapaP0());
    const despues = estadoDe(l, respuesta, mapaP0(), true);

    expect(antes.clase === 'cargado' && antes.lotes[0]?.huecos).toHaveLength(1);
    expect(despues.clase === 'cargado' && despues.lotes[0]?.huecos).toEqual([]);
    // la exclusión está en las dos, y es el hueco
    for (const estado of [antes, despues]) {
      expect(estado.clase === 'cargado' && estado.exclusiones).toHaveLength(1);
      expect(estado.clase === 'cargado' && estado.exclusiones[0]?.exterior).toEqual(HUECO());
    }
  });

  it('el estado recuerda que se sacaron, así volver a responder L02 no las devuelve', () => {
    const l = leido([conHueco()]);
    const respuesta = { clases: new Map([[1, 'lote' as const]]), elegidos: new Set([1]) };
    const puesta = estadoDe(l, respuesta, mapaP0(), true);
    expect(puesta.clase === 'cargado' && puesta.sinHuecos).toBe(true);

    // rehacer el límite con la marca puesta vuelve a dejarlo sin huecos
    const rehecho = limiteCon(puesta, mapaP0(), true);
    expect(rehecho.clase === 'cargado' && rehecho.lotes[0]?.huecos).toEqual([]);
    // y deshacerla los devuelve, con la marca en false
    const deshecho = limiteCon(puesta, mapaP0(), false);
    expect(deshecho.clase === 'cargado' && deshecho.lotes[0]?.huecos).toHaveLength(1);
    expect(deshecho.clase === 'cargado' && deshecho.sinHuecos).toBe(false);
  });

  it('el lote que mide la auditoría crece, que es lo que mueve L04 y L07', () => {
    const l = leido([conHueco()]);
    const respuesta = { clases: new Map([[1, 'lote' as const]]), elegidos: new Set([1]) };
    const antes = estadoDe(l, respuesta, mapaP0());
    const despues = estadoDe(l, respuesta, mapaP0(), true);
    const haLote = (e: typeof antes) => (e.clase === 'cargado' ? (e.medida?.haLote ?? 0) : 0);
    expect(haLote(antes)).toBeCloseTo(99, 1);
    expect(haLote(despues)).toBeCloseTo(100, 1);
  });
});

/* ==================== lo que vale para todas ==================== */

describe('ninguna reparación del límite se aplica sola', () => {
  it('todas las que tocan el límite se declaran con costo, menos unir solapados', () => {
    const conLimite = {
      ...ENTORNO,
      // con hueco, para que la de L08 también entre en la cuenta
      lotes: [lote(B0(), [alReves(rect(100, 100, 100, 100))])],
      exclusiones: [lote(rect(0, 0, 10, 10))],
    };
    for (const id of ['L05', 'L06', 'L08'] as const) {
      const ofrecidas = opcionesPara([id], conLimite);
      expect(ofrecidas.length, `${id} no ofrece ninguna`).toBeGreaterThan(0);
      for (const o of ofrecidas) {
        expect(o.familiaDeclarada, `${o.id} no puede aplicarse sola`).toBe('con-costo');
      }
    }
  });

  it('aplicar() calcula sin tocar el mapa recibido, también las del límite', () => {
    const m = mapaP0();
    const objetos = m.registros.length;
    const conLimite = {
      ...ENTORNO,
      lotes: [lote(rect(0, 0, 500, 500), [alReves(rect(100, 100, 100, 100))])],
      exclusiones: [lote(rect(0, 0, 100, 100))],
    };
    aplicar('recortar-al-limite', m, conLimite);
    aplicar('quitar-sobre-exclusiones', m, conLimite);
    aplicar('absorber-fragmentos', m, conLimite);
    aplicar('unir-solapados', m, conLimite);
    aplicar('quitar-huecos-del-limite', m, conLimite);
    expect(m.registros.length).toBe(objetos);
  });
});
