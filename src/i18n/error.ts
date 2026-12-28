/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Un error que se le explica a una persona, sin saber en qué idioma lee (D-256).

   Lo tiran los lectores y los que escriben. Lleva la clave de lo que pasó y la de
   qué hacer; el texto lo pone la pantalla. Este archivo no trae el diccionario a
   propósito: el motor corre también en un hilo aparte y no tiene que cargarlo. */

import type { Dicho, Mensaje } from './index';

export class ErrorConMensaje extends Error {
  readonly mensaje: Mensaje;
  /** Qué hacer, o el dato técnico. `null` cuando el mensaje alcanza. */
  readonly detalle: Dicho | null;
  constructor(mensaje: Mensaje, detalle: Dicho | null = null) {
    super(mensaje.clave);
    this.name = new.target.name;
    this.mensaje = mensaje;
    this.detalle = detalle;
  }
}

/** Lo que hay para mostrar de un error. */
export type ErrorDicho = { mensaje: Dicho; detalle: Dicho | null };

/** De cualquier cosa que se haya tirado, lo que se puede mostrar.

    Uno que no es nuestro —del navegador o de una librería— sale como vino: es la
    única pista de lo que pasó, y taparla con una frase general la perdería. */
export const dichoDe = (err: unknown): ErrorDicho =>
  err instanceof ErrorConMensaje
    ? { mensaje: err.mensaje, detalle: err.detalle }
    : { mensaje: { crudo: err instanceof Error ? err.message : String(err) }, detalle: null };
