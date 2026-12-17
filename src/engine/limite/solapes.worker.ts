/* El hilo aparte donde se buscan los solapes de la prescripción consigo misma.

   **Por qué existe** (D-210). Buscar solapes es lo más caro de la app: con el
   archivo real de un cliente, 956 registros tardan 4,7 segundos aun después de
   D-209. Corriendo en el hilo de la pantalla, esos 4,7 segundos son la pantalla
   congelada: no se puede ni scrollear, y mucho menos avisar que está calculando,
   porque el aviso se pintaría recién cuando ya terminó.

   Acá adentro no hay pantalla que congelar. Mientras esto trabaja, la app sigue
   respondiendo y puede mostrar que está pensando (P-77, pedido de Gon el
   17-12-2026).

   Esto NO habla con nadie: es el mismo origen y el navegador lo carga del propio
   paquete de la app (regla 2). Y no recibe archivos de la persona, recibe las
   figuras ya leídas, que no salen del dispositivo. */

import { prepararMedicion, solapesGeometricos, type SolapeGeometrico } from './medir';
import type { Registro } from '../../io/shp';

export type PedidoSolapes = { id: number; registros: Registro[] };
export type RespuestaSolapes =
  | { id: number; clase: 'listo'; pares: SolapeGeometrico[] }
  | { id: number; clase: 'avance'; parte: number }
  | { id: number; clase: 'falla' };

self.addEventListener('message', (e: MessageEvent<PedidoSolapes>) => {
  const { id, registros } = e.data;
  try {
    const avisar = (parte: number) =>
      (self as unknown as Worker).postMessage({ id, clase: 'avance', parte } as RespuestaSolapes);
    const pares = solapesGeometricos(prepararMedicion(registros, [], []), avisar);
    (self as unknown as Worker).postMessage({ id, clase: 'listo', pares } as RespuestaSolapes);
  } catch {
    /* Una geometría que el recortador no pueda procesar no puede tumbar la
       auditoría, igual que cuando esto corría en el hilo principal. */
    (self as unknown as Worker).postMessage({ id, clase: 'falla' } as RespuestaSolapes);
  }
});
