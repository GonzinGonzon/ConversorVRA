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
  type SolapeGeometrico,
} from '../engine/limite/medir';
import type { Solape } from '../engine/limite/medir';
import type { Registro } from '../io/shp';
import { avisarALosOyentes, pedir } from './hilo';

type Guardado =
  | { clase: 'calculando'; registros: number }
  | { clase: 'listo'; registros: number; pares: SolapeGeometrico[] };

/* Contra la LECTURA, que es el archivo: las figuras no se mueven porque alguien
   escriba otra dosis. WeakMap, así que al soltar el archivo esto se va con él. */
const porArchivo = new WeakMap<object, Guardado>();

/* Sube cada vez que llega una respuesta. Quien guarde algo que dependa de los
   solapes tiene que mirarla: si cambió, lo guardado quedó viejo (D-211). */
let generacion = 0;

/** Los solapes del archivo, o `null` si todavía no se saben.

    `null` NO es «no hay»: es «no se sabe». Quien llama tiene que tratarlo distinto. */
export function solapesDe(
  lectura: object | null,
  registros: readonly Registro[],
  dosis: readonly (readonly (number | null)[])[],
  numeros: readonly number[],
): readonly Solape[] | null {
  if (!lectura || registros.length < 2) return [];

  const guardado = porArchivo.get(lectura);
  if (guardado && guardado.registros === registros.length) {
    if (guardado.clase === 'listo') return conDosis(guardado.pares, numeros, dosis as never);
    return null; // calculándose
  }

  const anotar = (pares: SolapeGeometrico[]) => {
    porArchivo.set(lectura, { clase: 'listo', registros: registros.length, pares });
    generacion++;
  };

  const mandado = pedir(
    (id) => ({ id, tarea: 'solapes', registros: registros as Registro[] }),
    (r) => {
      /* Una geometría que el recortador no pueda procesar se anota como lista y
         sin pares: no se puede dejar la auditoría colgada. */
      anotar(r.clase === 'solapes' ? r.pares : []);
    },
  );
  if (mandado) {
    porArchivo.set(lectura, { clase: 'calculando', registros: registros.length });
    return null;
  }

  /* Sin worker (Node, o un navegador que no lo permite): acá nomás. */
  try {
    const pares = solapesGeometricos(prepararMedicion(registros as Registro[], [], []));
    anotar(pares);
    return conDosis(pares, numeros, dosis as never);
  } catch {
    anotar([]);
    return [];
  }
}

/** En qué generación de respuestas vamos. */
export const generacionDeSolapes = (): number => generacion;

/** ¿Ya está calculado lo de este archivo? Para que una prueba pueda fijar que no
    se recalcula, sin depender de cuánto tarda una máquina cargada. */
export const yaSeSabe = (lectura: object): boolean =>
  porArchivo.get(lectura)?.clase === 'listo';

/* El aviso de pantalla y el avance salen de `hilo.ts`, que es quien sabe si hay
   alguna cuenta en curso, sea esta o la del límite. */
export { alSaberse, calculando, avance as avanceDeSolapes } from './hilo';
export { avisarALosOyentes };
