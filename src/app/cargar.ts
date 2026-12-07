/* Leer un archivo de prescripción hacia el estado.

   Estaba adentro del paso 2 y ahora lo usan dos pantallas: la portada, donde
   «probar con un ejemplo» carga el lote de muestra de una, y el paso 2, donde la
   persona suelta o elige el suyo. Con la lógica en un solo lugar, el ejemplo pasa
   exactamente por el mismo camino que un archivo de verdad: si la lectura cambia,
   cambia para los dos (D-161).

   Todo pasa en el dispositivo: el `<input>` y el arrastrar y soltar entregan los
   bytes y de ahí no salen (regla 1 de CLAUDE.md). */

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
export async function cargarLectura(set: Parche, tarea: () => Promise<Lectura>): Promise<void> {
  set({ leyendo: true, errorArchivo: null });
  try {
    const lectura = await tarea();
    set({
      lectura,
      leyendo: false,
      errorArchivo: null,
      columna: columnaSugerida(lectura) ?? '',
    });
  } catch (err) {
    set({
      lectura: null,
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
  cargarLectura(set, () => leerEntradas(loteDeEjemplo(), opcionesDeLectura(e)));
