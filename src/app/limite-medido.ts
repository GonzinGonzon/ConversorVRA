/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Quién sabe la medición de la prescripción contra el límite, y quién avisa
   cuando todavía no (D-216).

   **El problema.** Medido con el archivo real de un cliente, `medirRelacion` tarda
   1,5 segundos: 956 registros contra el contorno del lote, cada uno recortado de
   verdad. Eso pasaba al entrar al paso de Datos, en el hilo de la pantalla, y la
   congelaba entera. Era el último punto lento que quedaba después de D-210.

   **Cómo queda.** Igual que los solapes: la cuenta va al worker de `hilo.ts` y se
   guarda contra el mapa y contra los polígonos del límite. Mientras no está la
   respuesta esto devuelve `'calculando'`, y L04 a L07 se declaran no evaluadas con
   el motivo correcto en vez de dar el límite por revisado.

   **Por qué tres respuestas y no dos.** `null` ya significaba «no se pudo medir»
   (una geometría que el recortador no procesa). «Todavía no se sabe» es otra cosa
   y tiene que decirlo otro valor, o el informe miente sobre cuál de las dos pasó. */

import { medirRelacion, prepararMedicion, type MedidaDeRelacion } from '../engine/limite/medir';
import type { PoligonoLimite } from '../io/limite/modelo';
import type { Registro } from '../io/shp';
import { pasarAlFrente, pedir } from './hilo';

/** `'calculando'` es «todavía no se sabe»; `null` es «no se pudo medir». */
export type Medicion = MedidaDeRelacion | null | 'calculando';

type Guardado = { lotes: unknown; exclusiones: unknown; medida: Medicion; pedido: number | null };

/* Contra el MAPA, que es la geometría de trabajo, más los polígonos del límite:
   si cambia cualquiera de los tres, la cuenta vale de nuevo. */
const porMapa = new WeakMap<object, Guardado>();

let generacion = 0;

/** La medición, o `'calculando'` si el worker todavía está en eso. `deFondo` es para
    mirar cómo quedaría una reparación sin frenar la pantalla. */
export function medicionDe(
  mapa: object,
  registros: readonly Registro[],
  lotes: readonly PoligonoLimite[],
  exclusiones: readonly PoligonoLimite[],
  numeros: readonly number[],
  deFondo = false,
): Medicion {
  const guardada = porMapa.get(mapa);
  if (guardada && guardada.lotes === lotes && guardada.exclusiones === exclusiones) {
    if (!deFondo && guardada.pedido !== null) pasarAlFrente(guardada.pedido);
    return guardada.medida;
  }

  const anotar = (medida: Medicion, pedido: number | null = null) => {
    porMapa.set(mapa, { lotes, exclusiones, medida, pedido });
    if (medida !== 'calculando') generacion++;
  };
  const enEsteHilo = (): MedidaDeRelacion | null => {
    try {
      return medirRelacion(prepararMedicion(registros as Registro[], lotes, exclusiones), numeros);
    } catch {
      return null;
    }
  };

  const pedido = pedir(
    (id) => ({
      id,
      tarea: 'relacion',
      registros: registros as Registro[],
      lotes: lotes as PoligonoLimite[],
      exclusiones: exclusiones as PoligonoLimite[],
      numeros: numeros as number[],
    }),
    (r) =>
      anotar(r.clase === 'relacion' ? r.medida : r.clase === 'sin-hilo' ? enEsteHilo() : null),
    deFondo,
  );
  if (pedido !== null) {
    anotar('calculando', pedido);
    return 'calculando';
  }

  /* Sin worker (Node, o un navegador que no lo permite): acá nomás. */
  const medida = enEsteHilo();
  anotar(medida);
  return medida;
}

/** En qué generación de respuestas vamos, para invalidar lo memoizado (D-211). */
export const generacionDeMedicion = (): number => generacion;
