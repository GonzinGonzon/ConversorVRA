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

let worker: Worker | null = null;
let intentado = false;
let siguienteId = 1;

type Espera = { resolver: (r: Respuesta) => void };
const enVuelo = new Map<number, Espera>();
const oyentes = new Set<() => void>();
let parteHecha = 0;

/** Avisar cuando llega una respuesta, para volver a pintar. */
export function alSaberse(fn: () => void): () => void {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

export const avisarALosOyentes = (): void => oyentes.forEach((f) => f());

function elHilo(): Worker | null {
  if (intentado) return worker;
  intentado = true;
  if (typeof Worker === 'undefined') return null;
  try {
    worker = new Worker(new URL('../engine/limite/geometria.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.addEventListener('message', (e: MessageEvent<Respuesta>) => {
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

/** Mandar un pedido. Devuelve false si no hay worker (hay que calcular acá). */
export function pedir(
  armar: (id: number) => Pedido,
  alLlegar: (r: Respuesta) => void,
): boolean {
  const w = elHilo();
  if (!w) return false;
  const id = siguienteId++;
  enVuelo.set(id, { resolver: alLlegar });
  w.postMessage(armar(id));
  return true;
}

/** ¿Hay alguna cuenta en curso? Es lo que mira el aviso de color. */
export const calculando = (): boolean => enVuelo.size > 0;

/** Por dónde va, de 0 a 1, o null si no hay nada en curso. Solo para la barra. */
export const avance = (): number | null => (enVuelo.size > 0 ? parteHecha : null);
