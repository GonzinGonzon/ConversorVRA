/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Leer un archivo de prescripción hacia el estado.

   Estaba adentro del paso 2 y ahora lo usan dos pantallas: la portada, donde
   «probar con un ejemplo» carga el lote de muestra de una, y el paso 2, donde la
   persona suelta o elige el suyo. Con la lógica en un solo lugar, el ejemplo pasa
   exactamente por el mismo camino que un archivo de verdad: si la lectura cambia,
   cambia para los dos (D-161).

   Todo pasa en el dispositivo: el `<input>` y el arrastrar y soltar entregan los
   bytes y de ahí no salen (regla 1 del proyecto). */

import { columnaSugerida } from './auditoria';
import { CONFIG } from '../config/app';
import { ErrorDeFormato } from '../io/shp';
import { leerArchivos, leerEntradas, type Lectura, type OpcionesLectura } from '../io/leer';
import { loteDeEjemplo } from '../io/ejemplo';
import type { Estado } from './flujo';

type Parche = (p: Partial<Estado>) => void;

/** El CRS declarado a mano se arrastra a la lectura nueva: lo declaró la persona
    para ESTE archivo y no se vuelve a preguntar (regla 5). */
export const opcionesDeLectura = (e: Estado): OpcionesLectura => ({
  area: CONFIG.areaDeTrabajo,
  ...(e.crsDeclarado ? { crsDeclarado: e.crsDeclarado } : {}),
});

/** Corre una lectura y deja en el estado lo leído, o por qué no se pudo.

    El error se guarda y no se tira: la pantalla lo muestra sin pedir perdón, con
    qué pasó y cómo arreglarlo (docs/02). */
export async function cargarLectura(
  set: Parche,
  tarea: () => Promise<Lectura>,
  esEjemplo = false,
): Promise<void> {
  set({ leyendo: true, errorArchivo: null });
  try {
    const lectura = await tarea();
    set({
      lectura,
      esEjemplo,
      /* La nota de «retomaste donde estabas» pide el archivo: con el archivo
         adentro ya no tiene nada que decir. */
      retomada: false,
      leyendo: false,
      errorArchivo: null,
      columna: columnaSugerida(lectura) ?? '',
    });
  } catch (err) {
    set({
      lectura: null,
      esEjemplo: false,
      leyendo: false,
      errorArchivo: {
        mensaje: err instanceof Error ? err.message : String(err),
        detalle: err instanceof ErrorDeFormato ? err.detalle : '',
      },
    });
  }
}

/** Los archivos que eligió o soltó la persona. */
export const cargarArchivos = (e: Estado, set: Parche, archivos: readonly File[]): Promise<void> =>
  cargarLectura(set, () => leerArchivos([...archivos], opcionesDeLectura(e)));

/** El lote de muestra, generado en el dispositivo. */
export const cargarEjemplo = (e: Estado, set: Parche): Promise<void> =>
  cargarLectura(set, () => leerEntradas(loteDeEjemplo(), opcionesDeLectura(e)), true);

/** Donde aterriza «Probar con un ejemplo».

    Es el paso 1 y no el 2. Llevaba al 2, con el lote ya leido, y ahi el 3
    estaba bloqueado porque el 1 seguia sin equipo: el unico camino era para
    atras, que es justo lo que un recorrido no deberia pedir (23-12-2026).

    La otra salida era que el ejemplo trajera un equipo puesto, y esa la cierra
    `docs/02-ux-diseno-y-voz.md`: sin equipo preseleccionado. Elegirlo es la
    primera decision de la persona y la app no la toma por ella.

    Lo que D-161 compro sigue en pie: el archivo ya esta leido, asi que nadie
    vuelve a elegir el lote de muestra. Solo se elige el equipo, una vez. */
export const PANTALLA_TRAS_EJEMPLO = 'equipo' as const;

/** Lo que hay que borrar del estado para que el lote de muestra no se arrastre a un
    trabajo de verdad. Si lo cargado es un archivo de la persona no se toca: volver
    a la portada para cambiar de equipo con el mismo archivo es un camino que existe
    (M9, bloque 4). */
export const sinElEjemplo = (e: Estado): Partial<Estado> =>
  e.esEjemplo
    ? { lectura: null, esEjemplo: false, errorArchivo: null, crsDeclarado: null, mapa: null, aplicadas: [], conversion: null, limite: { clase: 'no-cargado' } }
    : {};
