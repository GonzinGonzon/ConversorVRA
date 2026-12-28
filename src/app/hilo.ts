/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El único worker de la app, y quién espera qué cosa de él (D-216).

   Antes cada cuenta cara se hacía su propio worker. Dos workers son dos copias de
   `polyclip` y del proyector en memoria, y dos arranques, para dos cuentas que
   nunca corren a la vez: las dos son del mismo archivo y una va después de la
   otra.

   Acá vive el worker, y cada pedido se identifica por número. Quien pide dice qué
   hacer con la respuesta; esto solo enruta. El avance de 0 a 1 es para el aviso de
   pantalla: ninguna regla lo mira.

   **En Node no hay `Worker`**, así que `elHilo()` devuelve null y quien pide
   calcula en el momento, sincrónico. Las pruebas ven el mismo resultado, sin pasar
   por el «todavía no se sabe». */

import type { Pedido, Respuesta } from '../engine/limite/geometria.worker';

/** Lo que recibe quien pidió. `sin-hilo`: el worker se cayó sin contestar, y la
    cuenta hay que hacerla acá. */
export type Contestacion = Respuesta | { clase: 'sin-hilo' };

let worker: Worker | null = null;
let intentado = false;
let siguienteId = 1;

type Espera = { resolver: (r: Contestacion) => void; deFondo: boolean };
const enVuelo = new Map<number, Espera>();
const oyentes = new Set<() => void>();
let parteHecha = 0;

/** Avisar cuando llega una respuesta, para volver a pintar. */
export function alSaberse(fn: () => void): () => void {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

export const avisarALosOyentes = (): void => oyentes.forEach((f) => f());

/* Un worker que se queda sin memoria a veces no avisa: deja de contestar. Se cuentan
   los latidos sin noticias, y no la hora, porque con la app en segundo plano el reloj
   sigue y el worker no. Son dos minutos: ninguna comparación sola tarda eso. */
const LATIDO_MS = 10_000;
const LATIDOS_SIN_NOTICIAS = 12;
let reloj: ReturnType<typeof setInterval> | undefined;
let callado = 0;

function vigilar(): void {
  callado = 0;
  if (reloj !== undefined || enVuelo.size === 0) return;
  reloj = setInterval(() => {
    if (enVuelo.size > 0 && ++callado < LATIDOS_SIN_NOTICIAS) return;
    clearInterval(reloj);
    reloj = undefined;
    if (enVuelo.size > 0) seCayo('falla');
  }, LATIDO_MS);
}

/** El worker no va a contestar más. Antes la pantalla quedaba en «Estamos calculando»
    para siempre (D-266). Lo pendiente se contesta igual, y lo que venga después se
    calcula en el hilo de la pantalla: lento, pero la app anda.

    Si avisó que se cayó, la cuenta se hace acá. Si se quedó callado dos minutos no se
    repite: era tan grande que trabaría la pantalla, y se anota que no se pudo. */
function seCayo(como: 'sin-hilo' | 'falla'): void {
  worker?.terminate?.();
  worker = null;
  const esperaban = [...enVuelo.entries()];
  enVuelo.clear();
  parteHecha = 0;
  for (const [id, { resolver }] of esperaban)
    resolver(como === 'falla' ? { clase: 'falla', id } : { clase: 'sin-hilo' });
  avisarALosOyentes();
}

function elHilo(): Worker | null {
  if (intentado) return worker;
  intentado = true;
  if (typeof Worker === 'undefined') return null;
  try {
    worker = new Worker(new URL('../engine/limite/geometria.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.addEventListener('message', (e: MessageEvent<Respuesta>) => {
      callado = 0;
      if (e.data.clase === 'avance') {
        parteHecha = e.data.parte;
        avisarALosOyentes();
        return;
      }
      const espera = enVuelo.get(e.data.id);
      if (!espera) return;
      enVuelo.delete(e.data.id);
      if (enVuelo.size === 0) parteHecha = 0;
      espera.resolver(e.data);
      avisarALosOyentes();
    });
    worker.addEventListener('error', () => seCayo('sin-hilo'));
    worker.addEventListener('messageerror', () => seCayo('sin-hilo'));
    return worker;
  } catch {
    /* Si el navegador no lo deja crear, quien pide calcula en el hilo principal:
       lento, pero la app anda. Mejor lenta que sin auditar. */
    worker = null;
    return null;
  }
}

/** ¿Hay worker? Si no, quien pide tiene que calcular en el momento. */
export const hayHilo = (): boolean => elHilo() !== null;

/** Mandar un pedido. Devuelve su número, o `null` si no hay worker (hay que calcular
    acá). `deFondo` es para la vista previa de una reparación: no frena la pantalla,
    porque todavía no es el mapa con el que se trabaja. */
export function pedir(
  armar: (id: number) => Pedido,
  alLlegar: (r: Contestacion) => void,
  deFondo = false,
): number | null {
  const w = elHilo();
  if (!w) return null;
  const id = siguienteId++;
  enVuelo.set(id, { resolver: alLlegar, deFondo });
  w.postMessage(armar(id));
  vigilar();
  return id;
}

/** Lo que se había pedido de fondo ahora hace falta: la reparación se aplicó. */
export function pasarAlFrente(id: number): void {
  const espera = enVuelo.get(id);
  if (espera) espera.deFondo = false;
}

/** ¿Hay alguna cuenta en curso? Es lo que mira el aviso de color. */
export const calculando = (): boolean => [...enVuelo.values()].some((x) => !x.deFondo);

/** Por dónde va, de 0 a 1, o null si no hay nada en curso. Solo para la barra. */
export const avance = (): number | null => (calculando() ? parteHecha : null);
