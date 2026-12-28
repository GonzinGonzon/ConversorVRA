/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El único lugar que llama al recortador (`polyclip-ts`) (D-262).

   El recortador trabaja con aritmética exacta, y eso tiene una punta floja: con dos
   bordes que coinciden salvo por el redondeo —diferencias de una diezmillonésima de
   metro— a veces no logra cerrar el contorno y tira error. No es un mapa raro: pasa
   con un polígono repetido y con vecinos que comparten un lado, que es como sale una
   grilla de un SIG. Medido: hasta uno de cada dos pares, según el redondeo.

   Se prueba exacto y, solo si falla, se reintenta juntando los puntos que están a
   menos de una millonésima de metro, y después a menos de una décima de milímetro.
   Lo que andaba da los mismos números que antes: el reintento no entra. */

import * as polyclip from 'polyclip-ts';

export type Geom = polyclip.Geom;
type Multi = ReturnType<typeof polyclip.union>;

/* En metros: todo lo que llega acá ya está en la proyección local. La mayor es mil
   veces más chica que el error del mejor GPS de una máquina. */
const TOLERANCIAS_M = [1e-6, 1e-4];

function conReintento(cuenta: () => Multi): Multi {
  try {
    return cuenta();
  } catch (primero) {
    try {
      for (const tolerancia of TOLERANCIAS_M) {
        polyclip.setPrecision(tolerancia);
        try {
          return cuenta();
        } catch {
          // con la que sigue
        }
      }
    } finally {
      /* La tolerancia es global del recortador: si quedara puesta, cambiaría las
         cuentas siguientes, y con ellas los archivos. */
      polyclip.setPrecision();
    }
    throw primero;
  }
}

export const unir = (primero: Geom, ...resto: Geom[]): Multi =>
  conReintento(() => polyclip.union(primero, ...resto));

export const cortar = (a: Geom, b: Geom): Multi =>
  conReintento(() => polyclip.intersection(a, b));

export const restar = (a: Geom, b: Geom): Multi =>
  conReintento(() => polyclip.difference(a, b));
