/* Clasificación de anillos por CONTENCIÓN, no por orientación (regla L01).

   Un shapefile no marca cuál anillo es exterior y cuál es hueco: lo dice la
   orientación (exterior horario, huecos antihorarios). El problema es que muchos
   programas escriben la orientación al revés, y entonces un lector que confía en
   ella toma el exterior por un hueco y el lote «desaparece» o cambia de superficie.

   Por eso acá se clasifica contando cuántos anillos rodean a cada uno: par =
   exterior, impar = hueco. Después se compara con lo que diría la orientación. Si
   las dos lecturas dan la misma superficie, la diferencia es solo de orientación y
   se arregla sola (técnica). Si dan superficies distintas, el límite se bloquea:
   no se puede elegir por nosotros cuál de las dos es el lote. */

import { areaDelAnillo } from '../geometria';
import type { Anillo } from '../shp';
import type { PoligonoLimite } from './modelo';

/** ¿Está el punto dentro del anillo? Cruces de rayo, en grados. */
export function puntoEnAnillo(p: readonly [number, number], anillo: Anillo): boolean {
  let dentro = false;
  const n = anillo.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = anillo[i] as readonly [number, number];
    const b = anillo[j] as readonly [number, number];
    const cruza = a[1] > p[1] !== b[1] > p[1];
    if (cruza && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) dentro = !dentro;
  }
  return dentro;
}

/** Un punto del anillo que sirva para probar contención: el primer vértice alcanza
    mientras los anillos no se crucen, que es lo que esta misma función ayuda a ver. */
const puntoDe = (anillo: Anillo): readonly [number, number] =>
  (anillo[0] ?? [0, 0]) as readonly [number, number];

export type Clasificacion = {
  poligonos: PoligonoLimite[];
  /** Anillos que quedaron adentro de dos exteriores distintos o cruzados. */
  problemas: { anillo: number; problema: 'hueco-suelto' | 'anillos-cruzados' }[];
  /** La orientación decía otra cosa que la contención. */
  orientacionInvertida: boolean;
  /** Las dos lecturas dan superficies distintas: no se puede elegir por el usuario. */
  ambiguo: boolean;
};

/** Agrupa los anillos de un shapefile en polígonos con exterior y huecos. */
export function clasificarPorContencion(anillos: readonly Anillo[]): Clasificacion {
  const problemas: Clasificacion['problemas'] = [];
  if (anillos.length === 0) {
    return { poligonos: [], problemas, orientacionInvertida: false, ambiguo: false };
  }

  // cuántos anillos rodean a cada uno
  const rodeanA = anillos.map((a, i) => {
    const p = puntoDe(a);
    const dentroDe: number[] = [];
    for (let j = 0; j < anillos.length; j++) {
      if (i === j) continue;
      if (puntoEnAnillo(p, anillos[j] as Anillo)) dentroDe.push(j);
    }
    return dentroDe;
  });

  const esExterior = rodeanA.map((d) => d.length % 2 === 0);

  // cada hueco cuelga del exterior más chico que lo rodea
  const poligonos: PoligonoLimite[] = [];
  const indiceDePoligono = new Map<number, number>();
  let n = 1;
  for (let i = 0; i < anillos.length; i++) {
    if (!esExterior[i]) continue;
    indiceDePoligono.set(i, poligonos.length);
    poligonos.push({ n: n++, exterior: anillos[i] as Anillo, huecos: [], nombre: null });
  }

  for (let i = 0; i < anillos.length; i++) {
    if (esExterior[i]) continue;
    const candidatos = (rodeanA[i] as number[]).filter((j) => esExterior[j]);
    if (candidatos.length === 0) {
      problemas.push({ anillo: i + 1, problema: 'hueco-suelto' });
      continue;
    }
    // el exterior más chico de los que lo rodean es su dueño
    let dueño = candidatos[0] as number;
    let menor = Math.abs(areaDelAnillo(anillos[dueño] as Anillo));
    for (const j of candidatos.slice(1)) {
      const a = Math.abs(areaDelAnillo(anillos[j] as Anillo));
      if (a < menor) {
        menor = a;
        dueño = j;
      }
    }
    const indice = indiceDePoligono.get(dueño);
    if (indice !== undefined) (poligonos[indice] as PoligonoLimite).huecos.push(anillos[i] as Anillo);
  }

  /* Lo que diría la orientación: horario (área positiva con nuestra fórmula) es
     exterior. Si coincide con la contención, no hay nada que decir. */
  const porOrientacion = anillos.map((a) => areaDelAnillo(a) > 0);
  const orientacionInvertida = esExterior.some((v, i) => v !== porOrientacion[i]);

  /* La lectura por orientación solo cuenta como alternativa si da una figura
     posible. Un anillo suelto escrito al revés sería «un hueco sin exterior»: eso
     no es otra interpretación del lote, es un archivo con la orientación dada
     vuelta. Ahí la contención manda y alcanza con normalizar (técnica).
     Ambiguo de verdad es cuando las dos lecturas son posibles y dan superficies
     distintas: ahí no podemos elegir por el usuario y el límite se bloquea. */
  const orientacionEsPosible =
    porOrientacion.some((v) => v) &&
    porOrientacion.every(
      (v, i) => v || (rodeanA[i] as number[]).some((j) => porOrientacion[j]),
    );

  const superficiePorContencion = sumar(esExterior, anillos);
  const superficiePorOrientacion = sumar(porOrientacion, anillos);
  const base = Math.max(Math.abs(superficiePorContencion), Math.abs(superficiePorOrientacion));
  const ambiguo =
    orientacionEsPosible &&
    base > 0 &&
    Math.abs(superficiePorContencion - superficiePorOrientacion) / base > 1e-9;

  return { poligonos, problemas, orientacionInvertida, ambiguo };
}

/** Suma exteriores y resta huecos, según qué anillo sea cuál. */
function sumar(esExterior: readonly boolean[], anillos: readonly Anillo[]): number {
  let total = 0;
  for (let i = 0; i < anillos.length; i++) {
    const a = Math.abs(areaDelAnillo(anillos[i] as Anillo));
    total += esExterior[i] ? a : -a;
  }
  return total;
}

/** Deja el exterior en sentido horario y los huecos al revés, como pide el formato.
    Es una reparación técnica: no mueve ni un vértice, solo da vuelta el orden. */
export function normalizarOrientacion(p: PoligonoLimite): PoligonoLimite {
  const alDerecho = (a: Anillo, debeSerPositiva: boolean): Anillo =>
    areaDelAnillo(a) > 0 === debeSerPositiva ? a : ([...a].reverse() as Anillo);
  return {
    ...p,
    exterior: alDerecho(p.exterior, true),
    huecos: p.huecos.map((h) => alDerecho(h, false)),
  };
}
