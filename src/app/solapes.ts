/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Quién sabe los solapes de cada archivo, y quién avisa cuando todavía no.

   **El problema** (D-210). Buscar solapes es lo más caro que hace la app. Estaba
   adentro de `contextoDe`, que se arma de nuevo con cada cambio de estado, así que
   escribir una dosis rehacía la búsqueda entera: 20,8 segundos por tecla con un
   archivo de 956 registros. D-209 lo guardó contra el archivo, y eso arregló las
   teclas. Quedaba el primer cálculo, 4,7 segundos, que corriendo en el hilo de la
   pantalla la congela entera.

   **Cómo queda.** El cálculo va al worker de `hilo.ts`. Mientras no está la
   respuesta, esto devuelve `null`, que NO quiere decir «no hay solapes»: quiere
   decir «todavía no se sabe». La diferencia es todo: G07 se declara no verificable
   en vez de limpia, y la app no deja avanzar como si estuviera auditado (regla 11,
   y el principio de que la herramienta nunca calla un hallazgo).

   **En Node no hay worker**, así que ahí se calcula al toque, sincrónico. Las
   pruebas ven el mismo resultado de siempre, solo que sin pasar por `null`. */

import {
  prepararMedicion,
  solapesGeometricos,
  conDosis,
  type BusquedaDeSolapes,
  type SinComparar,
} from '../engine/limite/medir';
import type { Solape } from '../engine/limite/medir';
import type { Registro } from '../io/shp';
import { avisarALosOyentes, pasarAlFrente, pedir } from './hilo';

/* La cuenta entera falló: no se comparó nada. Se anota como terminada, para no dejar
   la auditoría colgada, y sin comparar, para que G07 no la dé por limpia. Antes se
   anotaba una lista vacía y nada más, que se lee «no hay» (D-262). */
const NO_SE_PUDO: BusquedaDeSolapes = { pares: [], sinComparar: 'todos' };

/** Los solapes del archivo, y los registros que no se pudieron comparar. */
export type Busqueda = { solapes: readonly Solape[]; sinComparar: SinComparar };

/* Una búsqueda, con las figuras sobre las que se hizo. `resultado` null: en curso. */
type Guardada = {
  registros: readonly Registro[];
  pedido: number | null;
  resultado: BusquedaDeSolapes | null;
};

/* Contra la LECTURA, que es el archivo: las figuras no se mueven porque alguien
   escriba otra dosis. WeakMap, así que al soltar el archivo esto se va con él.

   Son varias por archivo porque las reparaciones sí las mueven. Antes había una sola y
   se reconocía por la cantidad de polígonos: agrandar los manchones dejaba la misma
   cantidad, encimados, y seguía valiendo la búsqueda de antes de agrandar (P-91). */
const porArchivo = new WeakMap<object, Guardada[]>();
const CUANTAS_POR_ARCHIVO = 8;

/* Comparar vértice por vértice es barato al lado de buscar, pero se pregunta en cada
   pintado: lo ya reconocido se recuerda por la lista misma. */
const reconocidas = new WeakMap<readonly Registro[], Guardada>();

/** ¿Son las mismas figuras, punto por punto? La dosis no cuenta: la búsqueda mira
    solo la forma. */
function mismasFiguras(a: readonly Registro[], b: readonly Registro[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((r, i) => {
    const s = b[i] as Registro;
    if (r.anillos === s.anillos) return true;
    if (r.anillos.length !== s.anillos.length) return false;
    return r.anillos.every((anillo, k) => {
      const otro = s.anillos[k];
      if (!otro || anillo.length !== otro.length) return false;
      return anillo.every((p, v) => p[0] === otro[v]?.[0] && p[1] === otro[v]?.[1]);
    });
  });
}

/* Sube cada vez que llega una respuesta. Quien guarde algo que dependa de los
   solapes tiene que mirarla: si cambió, lo guardado quedó viejo (D-211). */
let generacion = 0;

function enEsteHilo(registros: readonly Registro[]): BusquedaDeSolapes {
  try {
    return solapesGeometricos(prepararMedicion(registros as Registro[], [], []));
  } catch {
    return NO_SE_PUDO;
  }
}

function buscar(registros: readonly Registro[], deFondo: boolean): Guardada {
  const g: Guardada = { registros, pedido: null, resultado: null };
  const anotar = (b: BusquedaDeSolapes) => {
    g.resultado = b;
    g.pedido = null;
    generacion++;
  };
  g.pedido = pedir(
    (id) => ({ id, tarea: 'solapes', registros: registros as Registro[] }),
    (r) =>
      anotar(
        r.clase === 'solapes' ? r : r.clase === 'sin-hilo' ? enEsteHilo(registros) : NO_SE_PUDO,
      ),
    deFondo,
  );
  /* Sin worker (Node, o un navegador que no lo permite): acá nomás. */
  if (g.pedido === null) anotar(enEsteHilo(registros));
  return g;
}

/** Los solapes del mapa, o `null` si todavía no se saben.

    `null` NO es «no hay»: es «no se sabe». Quien llama tiene que tratarlo distinto.
    `deFondo` es para mirar cómo quedaría una reparación sin frenar la pantalla. */
export function solapesDe(
  lectura: object | null,
  registros: readonly Registro[],
  dosis: readonly (readonly (number | null)[])[],
  numeros: readonly number[],
  deFondo = false,
): Busqueda | null {
  if (!lectura || registros.length < 2) return { solapes: [], sinComparar: [] };

  let g = reconocidas.get(registros);
  if (!g) {
    const lista = porArchivo.get(lectura) ?? [];
    g = lista.find((x) => mismasFiguras(x.registros, registros));
    if (!g) {
      g = buscar(registros, deFondo);
      // la primera es la del archivo como vino: a esa se vuelve siempre al deshacer
      const quedan = lista.length < CUANTAS_POR_ARCHIVO ? lista : [...lista.slice(0, 1), ...lista.slice(2)];
      porArchivo.set(lectura, [...quedan, g]);
    }
    reconocidas.set(registros, g);
  }
  if (!deFondo && g.pedido !== null) pasarAlFrente(g.pedido);

  const b = g.resultado;
  if (!b) return null; // calculándose
  return {
    solapes: conDosis(b.pares, numeros, dosis as never),
    sinComparar:
      b.sinComparar === 'todos' ? 'todos' : b.sinComparar.map((i) => numeros[i] ?? i + 1),
  };
}

/** En qué generación de respuestas vamos. */
export const generacionDeSolapes = (): number => generacion;

/** ¿Ya está calculado lo de este archivo? Para que una prueba pueda fijar que no
    se recalcula, sin depender de cuánto tarda una máquina cargada. */
export const yaSeSabe = (lectura: object): boolean =>
  porArchivo.get(lectura)?.some((g) => g.resultado !== null) ?? false;

/* El aviso de pantalla y el avance salen de `hilo.ts`, que es quien sabe si hay
   alguna cuenta en curso, sea esta o la del límite. */
export { alSaberse, calculando, avance as avanceDeSolapes } from './hilo';
export { avisarALosOyentes };
