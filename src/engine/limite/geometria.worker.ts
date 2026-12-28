/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El hilo aparte donde se hace la geometría cara. UNO solo para todo (D-216).

   **Por qué existe** (D-210). La geometría es lo único caro de esta app: medido
   con el archivo real de un cliente, buscar solapes de 956 registros tarda 4,7 s
   y medir la prescripción contra el límite tarda 1,5 s. Corriendo en el hilo de
   la pantalla, eso es la pantalla congelada: no se puede ni scrollear, y mucho
   menos avisar que está calculando, porque el aviso se pintaría recién cuando ya
   terminó.

   **Por qué uno y no dos.** Las dos cuentas son del mismo archivo y nunca compiten
   por tiempo: una va después de la otra. Un worker por tarea serían dos copias de
   `polyclip` y del proyector en memoria, y dos arranques, para nada.

   Esto NO habla con nadie: es el mismo origen y el navegador lo carga del propio
   paquete de la app (regla 2). Y no recibe archivos de la persona, recibe las
   figuras ya leídas, que no salen del dispositivo. */

import {
  medirRelacion,
  prepararMedicion,
  solapesGeometricos,
  type MedidaDeRelacion,
  type BusquedaDeSolapes,
} from './medir';
import type { PoligonoLimite } from '../../io/limite/modelo';
import type { Registro } from '../../io/shp';

export type Pedido =
  | { id: number; tarea: 'solapes'; registros: Registro[] }
  | {
      id: number;
      tarea: 'relacion';
      registros: Registro[];
      lotes: PoligonoLimite[];
      exclusiones: PoligonoLimite[];
      numeros: number[];
    };

export type Respuesta =
  | ({ id: number; clase: 'solapes' } & BusquedaDeSolapes)
  | { id: number; clase: 'relacion'; medida: MedidaDeRelacion }
  | { id: number; clase: 'avance'; parte: number }
  | { id: number; clase: 'falla' };

const responder = (r: Respuesta) => (self as unknown as Worker).postMessage(r);

self.addEventListener('message', (e: MessageEvent<Pedido>) => {
  const p = e.data;
  try {
    if (p.tarea === 'solapes') {
      const avisar = (parte: number) => responder({ id: p.id, clase: 'avance', parte });
      const busqueda = solapesGeometricos(prepararMedicion(p.registros, [], []), avisar);
      responder({ id: p.id, clase: 'solapes', ...busqueda });
      return;
    }
    const medida = medirRelacion(
      prepararMedicion(p.registros, p.lotes, p.exclusiones),
      p.numeros,
    );
    responder({ id: p.id, clase: 'relacion', medida });
  } catch {
    /* Una geometría que el recortador no pueda procesar no puede tumbar la
       auditoría, igual que cuando esto corría en el hilo principal. */
    responder({ id: p.id, clase: 'falla' });
  }
});
