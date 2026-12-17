/* Quién sabe los solapes de cada archivo, y quién avisa cuando todavía no.

   **El problema** (D-210). Buscar solapes es lo más caro que hace la app. Estaba
   adentro de `contextoDe`, que se arma de nuevo con cada cambio de estado, así que
   escribir una dosis rehacía la búsqueda entera: 20,8 segundos por tecla con un
   archivo de 956 registros. D-209 lo guardó contra el archivo, y eso arregló las
   teclas. Queda el primer cálculo, 4,7 segundos, que corriendo en el hilo de la
   pantalla la congela entera.

   **Cómo queda.** El cálculo va a un worker. Mientras no está la respuesta, esto
   devuelve `null`, que NO quiere decir «no hay solapes»: quiere decir «todavía no
   se sabe». La diferencia es todo: G07 se declara no verificable en vez de limpia,
   y la app no deja avanzar como si estuviera auditado (regla 11, y el principio de
   que la herramienta nunca calla un hallazgo).

   **En Node no hay worker**, así que ahí se calcula al toque, sincrónico. Las
   pruebas ven el mismo resultado de siempre, solo que sin pasar por `null`. */

import { prepararMedicion, solapesGeometricos, conDosis, type SolapeGeometrico } from '../engine/limite/medir';
import type { Solape } from '../engine/limite/medir';
import type { Registro } from '../io/shp';

type Guardado =
  | { clase: 'calculando'; registros: number }
  | { clase: 'listo'; registros: number; pares: SolapeGeometrico[] };

/* Contra la LECTURA, que es el archivo: las figuras no se mueven porque alguien
   escriba otra dosis. WeakMap, así que al soltar el archivo esto se va con él. */
const porArchivo = new WeakMap<object, Guardado>();

const oyentes = new Set<() => void>();
/* Sube cada vez que llega una respuesta. Quien guarde algo que dependa de los
   solapes tiene que mirarla: si cambió, lo guardado quedó viejo (D-211). */
let generacion = 0;
let worker: Worker | null = null;
let siguienteId = 1;
const enVuelo = new Map<number, object>();
/* Por dónde va, de 0 a 1. Es solo para el aviso de pantalla: nada de la auditoría
   depende de esto. */
let parteHecha = 0;

/** Avisar cuando llega una respuesta, para volver a pintar. */
export function alSaberse(fn: () => void): () => void {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

const avisar = () => oyentes.forEach((f) => f());

function elWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === 'undefined') return null;
  try {
    worker = new Worker(new URL('../engine/limite/solapes.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.addEventListener('message', (e: MessageEvent<{ id: number; clase: string; pares?: SolapeGeometrico[]; parte?: number }>) => {
      const clave = enVuelo.get(e.data.id);
      if (!clave) return;
      if (e.data.clase === 'avance') {
        parteHecha = e.data.parte ?? 0;
        avisar();
        return;
      }
      enVuelo.delete(e.data.id);
      parteHecha = 0;
      const antes = porArchivo.get(clave);
      /* Una geometría que el recortador no pueda procesar se anota como lista y
         sin pares, igual que antes: no se puede dejar la auditoría colgada. */
      porArchivo.set(clave, {
        clase: 'listo',
        registros: antes?.registros ?? 0,
        pares: e.data.pares ?? [],
      });
      generacion++;
      avisar();
    });
    return worker;
  } catch {
    /* Si el navegador no lo deja crear, se calcula en el hilo principal: lento,
       pero la app anda. Mejor lenta que sin auditar. */
    return null;
  }
}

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

  const w = elWorker();
  if (!w) {
    /* Sin worker (Node, o un navegador que no lo permite): acá nomás. */
    try {
      const pares = solapesGeometricos(prepararMedicion(registros as Registro[], [], []));
      porArchivo.set(lectura, { clase: 'listo', registros: registros.length, pares });
      generacion++;
      return conDosis(pares, numeros, dosis as never);
    } catch {
      porArchivo.set(lectura, { clase: 'listo', registros: registros.length, pares: [] });
      return [];
    }
  }

  const id = siguienteId++;
  enVuelo.set(id, lectura);
  porArchivo.set(lectura, { clase: 'calculando', registros: registros.length });
  w.postMessage({ id, registros });
  return null;
}

/** En qué generación de respuestas vamos. */
export const generacionDeSolapes = (): number => generacion;

/** ¿Ya está calculado lo de este archivo? Para que una prueba pueda fijar que no
    se recalcula, sin depender de cuánto tarda una máquina cargada. */
export const yaSeSabe = (lectura: object): boolean =>
  porArchivo.get(lectura)?.clase === 'listo';

/** Por dónde va la búsqueda, de 0 a 1, o null si no hay ninguna en curso. Es solo
    para la barra de avance: ninguna regla mira esto. */
export const avanceDeSolapes = (): number | null => (enVuelo.size > 0 ? parteHecha : null);

/** ¿Hay algún archivo con la búsqueda en curso? Es lo que mira el aviso de color. */
export const calculando = (): boolean => enVuelo.size > 0;
