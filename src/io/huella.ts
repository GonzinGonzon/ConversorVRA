/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Huellas SHA-256 con Web Crypto. Sin dependencias.

   El informe lista la huella de cada archivo de entrada y de salida (docs/01 §9).
   Dos corridas con la misma entrada tienen que dar la misma huella, así que acá no
   entra nada que cambie entre corridas: solo los bytes del archivo. */

export async function huella(datos: ArrayBuffer | Uint8Array): Promise<string> {
  const buf = datos instanceof Uint8Array ? bytesComoArrayBuffer(datos) : datos;
  const resumen = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(resumen)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesComoArrayBuffer(u: Uint8Array): ArrayBuffer {
  // puede ser una vista parcial de un buffer más grande: se copia el tramo justo
  if (u.byteOffset === 0 && u.byteLength === u.buffer.byteLength) return u.buffer as ArrayBuffer;
  return u.slice().buffer as ArrayBuffer;
}

/** Forma corta para mostrar en pantalla. La completa va en el informe. */
export const huellaCorta = (h: string): string => `${h.slice(0, 8)}…${h.slice(-4)}`;
