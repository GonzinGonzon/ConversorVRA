/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Mediciones entre la prescripción y el límite (casos F-R de docs/06 §8).

   Esto también es la evaluación de `polyclip-ts` que pide el anexo §10: el criterio
   es que no lance error y que el área total no se mueva fuera de la tolerancia.
   Las figuras son rectángulos de medidas conocidas, así que las hectáreas que tienen
   que salir se saben de antemano y no hay que creerle a la biblioteca. */

import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config/app';
import {
  buscarSolapes,
  medirRelacion,
  prepararMedicion,
  queSeSuperponen,
  superficieDeLotes,
  superficieProyectada,
} from '../src/engine/limite/medir';
import { respuestaInicial, respuestaSugerida, sugerenciaL02 } from '../src/app/limite-app';
import type { LimiteLeido } from '../src/io/limite/modelo';
import { proyeccionLocal } from '../src/engine/limite/proyeccion';
import { aHectareas, areaDelAnillo } from '../src/io/geometria';
import { B0, P0, rect } from './fixtures/limites';
import type { Registro } from '../src/io/shp';
import type { PoligonoLimite } from '../src/io/limite/modelo';
import type { Anillo } from '../src/io/shp';

const lote = (a: Anillo, huecos: Anillo[] = []): PoligonoLimite => ({
  n: 1,
  exterior: a,
  huecos,
  nombre: null,
});

const registro = (a: Anillo, n = 1): Registro => ({ numero: n, tipo: 5, anillos: [a] });

const prescripcionP0 = (): Registro[] => P0().map((p, i) => registro(p.anillo, i + 1));
const dosisP0 = (): number[] => P0().map((p) => p.dosis);

/* ==================== la base ==================== */

describe('la proyección local', () => {
  it('ida y vuelta devuelve la misma coordenada', () => {
    const p = proyeccionLocal({ minX: -66, minY: -33.7, maxX: -65.8, maxY: -33.5 });
    const original: [number, number] = [-65.9, -33.6];
    const vuelta = p.aGrados(p.aMetros(original));
    expect(vuelta[0]).toBeCloseTo(original[0], 9);
    expect(vuelta[1]).toBeCloseTo(original[1], 9);
  });

  it('el centro se redondea, así que dos corridas dan la misma proyección', () => {
    const a = proyeccionLocal({ minX: -66, minY: -33.7, maxX: -65.8, maxY: -33.5 });
    const b = proyeccionLocal({ minX: -66, minY: -33.7, maxX: -65.8, maxY: -33.5 });
    expect(a.definicion).toBe(b.definicion);
  });

  it('F-N01: la superficie en la proyección coincide con la del elipsoide', () => {
    const c = prepararMedicion([registro(B0())], [lote(B0())], []);
    const proyectada = superficieProyectada(c);
    const elipsoidal = aHectareas(Math.abs(areaDelAnillo(B0())));
    const diferencia = Math.abs(proyectada - elipsoidal) / elipsoidal;
    // las dos conservan área: tienen que coincidir muy de cerca
    expect(diferencia, `proyectada ${proyectada} vs elipsoidal ${elipsoidal}`).toBeLessThan(1e-4);
    expect(proyectada).toBeCloseTo(100, 1);
  });
});

/* ==================== F-R: relación ==================== */

describe('F-R00: P0 cubre exactamente B0', () => {
  it('todo adentro, nada afuera, nada sin cubrir', () => {
    const c = prepararMedicion(prescripcionP0(), [lote(B0())], []);
    const m = medirRelacion(c, [1, 2, 3, 4]);
    expect(m.haLote).toBeCloseTo(100, 1);
    expect(m.haTratadas).toBeCloseTo(100, 1);
    expect(m.haDentro).toBeCloseTo(100, 1);
    // exactamente cero: lo que queda por debajo de 1 m2 es ruido del recorte
    expect(m.haFuera).toBe(0);
    expect(m.haSinPoligono).toBe(0);
    expect(m.registrosFuera).toEqual([]);
  });
});

describe('F-R01: límite de otro lote', () => {
  it('sin superposición, no cae nada adentro', () => {
    const otro = rect(5000, 5000, 1000, 1000);
    const c = prepararMedicion(prescripcionP0(), [lote(otro)], []);
    const m = medirRelacion(c, [1, 2, 3, 4]);
    expect(m.haDentro).toBeCloseTo(0, 3);
    expect(m.haFuera).toBeCloseTo(100, 1);
    // todo el lote queda sin polígono encima
    expect(m.haSinPoligono).toBeCloseTo(100, 1);
  });
});

describe('F-R02: superposición parcial', () => {
  it('un límite corrido deja la mitad adentro', () => {
    // el lote corrido 500 m al este: cubre la mitad de P0
    const corrido = rect(500, 0, 1000, 1000);
    const c = prepararMedicion(prescripcionP0(), [lote(corrido)], []);
    const m = medirRelacion(c, [1, 2, 3, 4]);
    expect(m.haDentro).toBeCloseTo(50, 1);
    expect(m.haFuera).toBeCloseTo(50, 1);
    expect(m.haDentro / m.haTratadas).toBeCloseTo(0.5, 2);
  });
});

describe('F-R03: dosis fuera del límite', () => {
  it('da hectáreas, polígonos afectados y distancia máxima al borde', () => {
    // un manchón de 100 x 300 m (3 ha) pegado al lado este del lote
    const afuera = rect(1000, 0, 100, 300);
    const c = prepararMedicion(
      [...prescripcionP0(), registro(afuera, 5)],
      [lote(B0())],
      [],
    );
    const m = medirRelacion(c, [1, 2, 3, 4, 5]);
    expect(m.haFuera).toBeCloseTo(3, 1);
    expect(m.registrosFuera).toHaveLength(1);
    expect(m.registrosFuera[0]!.registro).toBe(5);
    expect(m.registrosFuera[0]!.ha).toBeCloseTo(3, 1);
    // el vértice más lejano está a 100 m del borde
    expect(m.distanciaMaximaM).toBeGreaterThan(90);
    expect(m.distanciaMaximaM).toBeLessThan(110);
  });

  it('distingue un error de GPS de uno grueso por la distancia', () => {
    const rozando = rect(1000, 0, 3, 300); // 3 m afuera
    const c = prepararMedicion([registro(rozando)], [lote(B0())], []);
    expect(medirRelacion(c, [1]).distanciaMaximaM).toBeLessThan(5);
  });
});

describe('F-R04: excedente chico', () => {
  it('0,2 % de la superficie tratada se mide igual', () => {
    // 0,2 ha sobre 100 ha tratadas
    const poco = rect(1000, 0, 20, 100);
    const c = prepararMedicion([...prescripcionP0(), registro(poco, 5)], [lote(B0())], []);
    const m = medirRelacion(c, [1, 2, 3, 4, 5]);
    expect(m.haFuera / m.haTratadas).toBeLessThan(0.005);
    expect(m.haFuera).toBeGreaterThan(0);
  });
});

describe('F-R05: dosis sobre una exclusión', () => {
  it('una laguna de 2 ha con dosis encima se mide', () => {
    // 141,42 x 141,42 m ~ 2 ha, adentro del primer cuadrante
    const laguna = rect(100, 100, 141.42, 141.42);
    const c = prepararMedicion(prescripcionP0(), [lote(B0())], [lote(laguna)]);
    const m = medirRelacion(c, [1, 2, 3, 4]);
    expect(m.haSobreExclusiones).toBeCloseTo(2, 1);
    expect(m.registrosSobreExclusion).toHaveLength(1);
    expect(m.registrosSobreExclusion[0]!.registro).toBe(1);
  });

  it('un hueco del límite también cuenta como exclusión', () => {
    const hueco = rect(100, 100, 141.42, 141.42);
    const c = prepararMedicion(prescripcionP0(), [lote(B0(), [hueco])], [lote(hueco)]);
    const m = medirRelacion(c, [1, 2, 3, 4]);
    // el hueco sale del lote y además se cuenta como exclusión pisada
    expect(m.haLote).toBeCloseTo(98, 1);
    expect(m.haSobreExclusiones).toBeCloseTo(2, 1);
  });
});

describe('F-R06: manchones, el vacío es lo esperado', () => {
  it('mide las hectáreas sin polígono sin tratarlas como error', () => {
    // dos manchones de 25 ha en un lote de 100
    const c = prepararMedicion(
      [registro(rect(0, 0, 500, 500), 1), registro(rect(500, 500, 500, 500), 2)],
      [lote(B0())],
      [],
    );
    const m = medirRelacion(c, [1, 2]);
    expect(m.haTratadas).toBeCloseTo(50, 1);
    expect(m.haDentro).toBeCloseTo(50, 1);
    expect(m.haSinPoligono).toBeCloseTo(50, 1);
    expect(m.haFuera).toBeCloseTo(0, 3);
  });
});

/* ==================== F-R07: G07, solapes ==================== */

describe('F-R07: solapes de la prescripción consigo misma', () => {
  it('detecta un solape entre dos polígonos de dosis distintas', () => {
    const a = rect(0, 0, 500, 500);
    const b = rect(400, 0, 500, 500); // se pisan 100 x 500 m = 5 ha
    const c = prepararMedicion([registro(a, 1), registro(b, 2)], [], []);
    const s = buscarSolapes(c, [1, 2], [[20], [40]]);
    expect(s).toHaveLength(1);
    expect(s[0]!.ha).toBeCloseTo(5, 1);
    expect(s[0]!.dosisA).toBe(20);
    expect(s[0]!.dosisB).toBe(40);
  });

  it('también lo detecta con la misma dosis', () => {
    const c = prepararMedicion(
      [registro(rect(0, 0, 500, 500), 1), registro(rect(400, 0, 500, 500), 2)],
      [],
      [],
    );
    const s = buscarSolapes(c, [1, 2], [[20], [20]]);
    expect(s).toHaveLength(1);
    expect(s[0]!.dosisA).toBe(s[0]!.dosisB);
  });

  it('un solape menor al ruido de 1 m² no es hallazgo', () => {
    // se pisan 0,5 m de ancho por 1 m: medio metro cuadrado
    const c = prepararMedicion(
      [registro(rect(0, 0, 500, 1), 1), registro(rect(499.5, 0, 500, 1), 2)],
      [],
      [],
    );
    expect(buscarSolapes(c, [1, 2], [[20], [40]])).toEqual([]);
  });

  it('P0 no se solapa consigo mismo', () => {
    const c = prepararMedicion(prescripcionP0(), [], []);
    expect(buscarSolapes(c, [1, 2, 3, 4], dosisP0().map((d) => [d]))).toEqual([]);
  });

  /* Antes de recortar, los pares se filtran por caja: dos figuras cuyas cajas no se
     tocan no pueden solaparse. Es lo que hace que esto se pueda correr en cada
     tecla (312 registros son 48.516 pares). Estas dos pruebas son las que cuidan
     que el filtro no se coma un hallazgo. */
  it('uno adentro del otro se detecta: la caja chica esta contenida, no cruzada', () => {
    const c = prepararMedicion(
      [registro(rect(0, 0, 500, 500), 1), registro(rect(100, 100, 100, 100), 2)],
      [],
      [],
    );
    const s = buscarSolapes(c, [1, 2], [[20], [40]]);
    expect(s).toHaveLength(1);
    expect(s[0]!.ha).toBeCloseTo(1, 1);
  });

  it('dos figuras lejos no son hallazgo', () => {
    const c = prepararMedicion(
      [registro(rect(0, 0, 100, 100), 1), registro(rect(5000, 5000, 100, 100), 2)],
      [],
      [],
    );
    expect(buscarSolapes(c, [1, 2], [[20], [40]])).toEqual([]);
  });
});

/* ==================== el criterio del anexo §10 ==================== */

describe('la biblioteca de recorte cumple el criterio de docs/06 §10', () => {
  it('no lanza error con un polígono que se toca a sí mismo', () => {
    const corbata: Anillo = [
      ...rect(0, 0, 100, 100).slice(0, 2),
      ...rect(200, 200, 100, 100).slice(0, 2),
      rect(0, 0, 100, 100)[0] as [number, number],
    ];
    expect(() => {
      const c = prepararMedicion([registro(corbata)], [lote(B0())], []);
      medirRelacion(c, [1]);
    }).not.toThrow();
  });

  it('no lanza error con anillos que comparten un borde entero', () => {
    const c = prepararMedicion(
      [registro(rect(0, 0, 500, 500), 1), registro(rect(500, 0, 500, 500), 2)],
      [lote(B0())],
      [],
    );
    expect(() => medirRelacion(c, [1, 2])).not.toThrow();
    const m = medirRelacion(c, [1, 2]);
    // comparten el borde pero no se solapan
    expect(buscarSolapes(c, [1, 2], [[20], [40]])).toEqual([]);
    expect(m.haDentro).toBeCloseTo(50, 1);
  });

  it('el área total no se mueve al recortar contra un lote que lo contiene', () => {
    const c = prepararMedicion(prescripcionP0(), [lote(rect(-500, -500, 3000, 3000))], []);
    const m = medirRelacion(c, [1, 2, 3, 4]);
    expect(Math.abs(m.haDentro - m.haTratadas) / m.haTratadas).toBeLessThan(1e-6);
  });

  it('dos corridas dan exactamente lo mismo (F-R15)', () => {
    const correr = () => {
      const c = prepararMedicion(prescripcionP0(), [lote(B0())], [lote(rect(100, 100, 200, 200))]);
      return medirRelacion(c, [1, 2, 3, 4]);
    };
    const a = correr();
    const b = correr();
    expect(a.haDentro).toBe(b.haDentro);
    expect(a.haFuera).toBe(b.haFuera);
    expect(a.haSobreExclusiones).toBe(b.haSobreExclusiones);
    expect(a.haSinPoligono).toBe(b.haSinPoligono);
  });

  it('la superficie de los lotes coincide con la del elipsoide', () => {
    const c = prepararMedicion([registro(B0())], [lote(B0())], []);
    expect(superficieDeLotes(c)).toBeCloseTo(100, 1);
  });
});

/* ==================== F-R18: varios lotes ==================== */

describe('F-R18: varios lotes, se usan solo los elegidos', () => {
  it('con dos lotes elegidos se suman las dos superficies', () => {
    const a = rect(0, 0, 500, 500);
    const b = rect(2000, 0, 500, 500);
    const c = prepararMedicion([registro(a, 1)], [lote(a), lote(b)], []);
    const m = medirRelacion(c, [1]);
    expect(m.haLote).toBeCloseTo(50, 1);
    expect(m.haDentro).toBeCloseTo(25, 1);
    // el segundo lote queda entero sin polígono
    expect(m.haSinPoligono).toBeCloseTo(25, 1);
  });

  it('con un solo lote elegido, el otro no cuenta', () => {
    const a = rect(0, 0, 500, 500);
    const c = prepararMedicion([registro(a, 1)], [lote(a)], []);
    const m = medirRelacion(c, [1]);
    expect(m.haLote).toBeCloseTo(25, 1);
    expect(m.haSinPoligono).toBeCloseTo(0, 2);
  });
});

/* ==================== preselección de lotes (L02, docs/06 §5.2) ==================== */

/* El caso F-B14: dos lotes separados y la prescripción cae en uno. Antes de esto la
   respuesta por defecto marcaba TODOS los polígonos del archivo como lote de este
   trabajo, así que «hectáreas del lote» y «hectáreas sin polígono» contaban campos
   que no eran del trabajo, aunque la prescripción estuviera bien. */

const tresLotes = (): PoligonoLimite[] => [
  { n: 1, exterior: rect(0, 0, 1000, 1000), huecos: [], nombre: null },
  { n: 2, exterior: rect(3000, 0, 1000, 1000), huecos: [], nombre: null },
  { n: 3, exterior: rect(6000, 0, 1000, 1000), huecos: [], nombre: null },
];

const leidoCon = (poligonos: PoligonoLimite[]): LimiteLeido =>
  ({ formato: 'shapefile', poligonos, crs: { clase: 'wgs84' }, huella: '', ignorados: {}, avisos: [], lineasConvertibles: [] }) as unknown as LimiteLeido;

const mapaCon = (registros: Registro[]) => ({ registros, dosis: registros.map(() => [10]) });

describe('qué polígonos del límite toca la prescripción', () => {
  it('marca solo el lote donde cae la prescripción (F-B14)', () => {
    const presc = [registro(rect(100, 100, 400, 400), 1)];
    expect(queSeSuperponen(presc, tresLotes(), CONFIG.superposicionParaElegir)).toEqual([true, false, false]);
  });

  it('marca los dos si la prescripción está en los dos', () => {
    const presc = [registro(rect(100, 100, 400, 400), 1), registro(rect(3100, 100, 400, 400), 2)];
    expect(queSeSuperponen(presc, tresLotes(), CONFIG.superposicionParaElegir)).toEqual([true, true, false]);
  });

  it('no marca ninguno si la prescripción está lejos (F-R01)', () => {
    const presc = [registro(rect(20000, 20000, 400, 400), 1)];
    expect(queSeSuperponen(presc, tresLotes(), CONFIG.superposicionParaElegir)).toEqual([false, false, false]);
  });

  it('tocar un borde sin superficie en común no cuenta', () => {
    // pegado al lado derecho del lote 1, sin pisarlo
    const presc = [registro(rect(1000, 0, 500, 500), 1)];
    expect(queSeSuperponen(presc, tresLotes(), CONFIG.superposicionParaElegir)).toEqual([false, false, false]);
  });

  it('la sugerencia elige el lote del trabajo y deja los otros afuera', () => {
    const leido = leidoCon(tresLotes());
    const mapa = mapaCon([registro(rect(100, 100, 400, 400), 1)]);
    const sugeridos = sugerenciaL02(leido, mapa);
    expect([...(sugeridos ?? [])]).toEqual([1]);

    const r = respuestaSugerida(leido, sugeridos);
    expect([...r.elegidos]).toEqual([1]);
    // siguen siendo lotes, no exclusiones: lo que cambia es de cuál trabajo son
    expect(r.clases.get(2)).toBe('lote');
  });

  it('sin prescripción no se sugiere nada, y la respuesta deja todo marcado', () => {
    const leido = leidoCon(tresLotes());
    expect(sugerenciaL02(leido, null)).toBe(null);
    expect([...respuestaSugerida(leido, null).elegidos]).toEqual([1, 2, 3]);
  });

  it('con un solo polígono no hay nada que sugerir', () => {
    const leido = leidoCon([tresLotes()[0] as PoligonoLimite]);
    expect(sugerenciaL02(leido, mapaCon([registro(rect(100, 100, 400, 400), 1)]))).toBe(null);
  });

  it('si no se superpone ninguno, la sugerencia es vacía y quedan todos marcados', () => {
    const leido = leidoCon(tresLotes());
    const mapa = mapaCon([registro(rect(20000, 20000, 400, 400), 1)]);
    const sugeridos = sugerenciaL02(leido, mapa);
    expect(sugeridos?.size).toBe(0);
    expect([...respuestaSugerida(leido, sugeridos).elegidos]).toEqual([
      ...respuestaInicial(leido).elegidos,
    ]);
  });
});

/* ========== el descarte barato no se puede comer un solape ========== */

describe('el descarte previo al recorte exacto (D-209)', () => {
  /* **Por que estas pruebas.** Antes de recortar con aritmetica exacta se decide
     con aritmetica comun si el par puede llegar a solaparse, porque un recorte
     cuesta 7 ms y con 956 registros eran 35 segundos de pantalla congelada.

     El descarte se apoya en una regla de topologia: si dos interiores se
     superponen, o los bordes se cruzan de verdad, o uno esta adentro del otro.
     Estas pruebas fijan los casos donde un descarte mal hecho se comeria un
     hallazgo, que es lo unico que no se puede negociar por velocidad. */

  it('uno adentro del otro, sin que los bordes se toquen', () => {
    const c = prepararMedicion(
      [registro(rect(0, 0, 500, 500), 1), registro(rect(100, 100, 100, 100), 2)], [], []);
    const s = buscarSolapes(c, [1, 2], [[20], [40]]);
    expect(s).toHaveLength(1);
    expect(s[0]!.ha).toBeCloseTo(1, 1);
  });

  it('dos figuras IGUALES: todos los vertices caen sobre el borde del otro', () => {
    /* El caso que ni el cruce ni el vertice adentro detectan, y que atrapa la
       comparacion de cajas. Figuras repetidas son un hallazgo de verdad. */
    const c = prepararMedicion(
      [registro(rect(0, 0, 200, 200), 1), registro(rect(0, 0, 200, 200), 2)], [], []);
    const s = buscarSolapes(c, [1, 2], [[20], [40]]);
    expect(s).toHaveLength(1);
    expect(s[0]!.ha).toBeCloseTo(4, 1);
  });

  it('solape parcial: los bordes se cruzan de verdad', () => {
    const c = prepararMedicion(
      [registro(rect(0, 0, 200, 200), 1), registro(rect(100, 100, 200, 200), 2)], [], []);
    const s = buscarSolapes(c, [1, 2], [[20], [40]]);
    expect(s).toHaveLength(1);
    expect(s[0]!.ha).toBeCloseTo(1, 1);
  });

  it('vecinas que comparten el borde entero NO son hallazgo', () => {
    /* El caso de todos los dias en una prescripcion en grilla, y el que hacia que
       el descarte no sirviera: se tocan, pero los interiores no se pisan. */
    const c = prepararMedicion(
      [registro(rect(0, 0, 100, 100), 1), registro(rect(100, 0, 100, 100), 2)], [], []);
    expect(buscarSolapes(c, [1, 2], [[20], [40]])).toHaveLength(0);
  });

  it('vecinas que se tocan solo en una esquina NO son hallazgo', () => {
    const c = prepararMedicion(
      [registro(rect(0, 0, 100, 100), 1), registro(rect(100, 100, 100, 100), 2)], [], []);
    expect(buscarSolapes(c, [1, 2], [[20], [40]])).toHaveLength(0);
  });

  it('dos figuras lejos no son hallazgo', () => {
    const c = prepararMedicion(
      [registro(rect(0, 0, 100, 100), 1), registro(rect(5000, 5000, 100, 100), 2)], [], []);
    expect(buscarSolapes(c, [1, 2], [[20], [40]])).toHaveLength(0);
  });
});
