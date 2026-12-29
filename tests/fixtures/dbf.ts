/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */

/** El texto crudo de una columna, como lo va a leer el equipo: el lector propio
    devuelve números y no distingue «50» de «50.00». */
export function crudo(dbf: Uint8Array, columna: number): string[] {
  const v = new DataView(dbf.buffer, dbf.byteOffset);
  const [filas, inicio, largoFila] = [v.getUint32(4, true), v.getUint16(8, true), v.getUint16(10, true)];
  let desde = 1;
  for (let i = 0; i < columna; i++) desde += dbf[32 + i * 32 + 16] as number;
  const largo = dbf[32 + columna * 32 + 16] as number;
  return Array.from({ length: filas }, (_, f) => {
    const p = inicio + f * largoFila + desde;
    return new TextDecoder().decode(dbf.subarray(p, p + largo)).trim();
  });
}
