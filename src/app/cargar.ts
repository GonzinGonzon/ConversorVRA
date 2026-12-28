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
import { dichoDe } from '../i18n/error';
import { leerArchivos, leerEntradas, type Lectura, type OpcionesLectura } from '../io/leer';
import { loteDeEjemplo } from '../io/ejemplo';
import type { Cambiar } from './cambios';
import { paraOtroTrabajo, sinReparaciones, type Estado } from './flujo';

/** El CRS declarado a mano se arrastra a la lectura nueva: lo declaró la persona
    para ESTE archivo y no se vuelve a preguntar (regla 5). */
export const opcionesDeLectura = (e: Estado): OpcionesLectura => ({
  area: CONFIG.areaDeTrabajo,
  ...(e.crsDeclarado ? { crsDeclarado: e.crsDeclarado } : {}),
});

/** Lo que se cae al cargar otro archivo: todo lo que se hizo CON el anterior.

    Es lo mismo que cuida `paraOtroEquipo`, del otro lado. Faltaba, y era grave: con
    una reparación aplicada, el archivo nuevo aparecía con su nombre pero se revisaba y
    se exportaba el mapa del anterior (D-257).

    Siguen el equipo, la bitácora y lo que la persona declaró en Datos, que está a la
    vista en el paso 3. El límite también, con los huecos que le hubiera sacado una
    reparación: ya no figura como aplicada, así que no puede seguir puesta. */
export const paraOtroArchivo = (e: Estado): Partial<Estado> => ({
  ...sinReparaciones(e),
  seCayeron: false,
  confirmadas: new Set(),
  salteados: new Set(),
  justificacion: '',
  exportado: false,
  salida: null,
  entrega: null,
});

/** Corre una lectura y deja en el estado lo leído, o por qué no se pudo.

    El error se guarda y no se tira: la pantalla lo muestra sin pedir perdón, con
    qué pasó y cómo arreglarlo (docs/02). */
export async function cargarLectura(
  set: Cambiar,
  tarea: () => Promise<Lectura>,
  esEjemplo = false,
): Promise<void> {
  set({ leyendo: true, errorArchivo: null });
  try {
    const lectura = await tarea();
    set((v) => ({
      lectura,
      esEjemplo,
      /* La nota de «retomaste donde estabas» pide el archivo: con el archivo
         adentro ya no tiene nada que decir. */
      retomada: false,
      leyendo: false,
      errorArchivo: null,
      columna: columnaSugerida(lectura) ?? '',
      /* El segundo producto sigue solo si el archivo nuevo tiene esa columna. Si no,
         quedaba puesto con todas las dosis en cero (D-265). */
      ...(v.producto2 && !lectura.columnasNumericas.some((c) => c.nombre === v.producto2?.columna)
        ? { producto2: null }
        : {}),
    }));
  } catch (err) {
    set({
      lectura: null,
      esEjemplo: false,
      leyendo: false,
      errorArchivo: dichoDe(err),
    });
  }
}

/** Los archivos que eligió o soltó la persona. */
export function cargarArchivos(e: Estado, set: Cambiar, archivos: readonly File[]): Promise<void> {
  set(paraOtroArchivo(e));
  return cargarLectura(set, () => leerArchivos([...archivos], opcionesDeLectura(e)));
}

/** El lote de muestra, generado en el dispositivo. */
export function cargarEjemplo(e: Estado, set: Cambiar): Promise<void> {
  set(paraOtroArchivo(e));
  return cargarLectura(set, () => leerEntradas(loteDeEjemplo(), opcionesDeLectura(e)), true);
}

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
export const sinElEjemplo = (e: Estado): Partial<Estado> => (e.esEjemplo ? paraOtroTrabajo(e) : {});
