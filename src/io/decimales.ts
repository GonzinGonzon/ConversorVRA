/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Con cuántos decimales se escribe una dosis (D-264).

   Lo usan el que escribe el archivo y el que convierte la unidad, y tiene que ser la
   misma cuenta: si no, el informe y el monitor dicen números distintos. */

/** El ancho de la columna de dosis en el .dbf. */
export const LARGO_DOSIS = 11;

const DECIMALES_DE_SIEMPRE = 2;
const DECIMALES_COMO_MUCHO = 6;
/** Lo que puede cambiar una dosis al escribirla: medio por ciento. */
const DE_MAS_O_DE_MENOS = 0.005;

/** Cuántos decimales hacen falta para que ninguna dosis cambie al escribirla. Son dos
    casi siempre; con dos fijos, 0,125 salía 0,13 y 0,004 salía cero. */
export function decimalesPara(valores: readonly number[]): number {
  const mayor = valores.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const enteros = String(Math.trunc(mayor)).length + (valores.some((v) => v < 0) ? 1 : 0);
  const tope = Math.max(
    DECIMALES_DE_SIEMPRE,
    Math.min(DECIMALES_COMO_MUCHO, LARGO_DOSIS - 1 - enteros),
  );
  for (let d = DECIMALES_DE_SIEMPRE; d < tope; d++) {
    if (valores.every((v) => Math.abs(Number(v.toFixed(d)) - v) <= Math.abs(v) * DE_MAS_O_DE_MENOS))
      return d;
  }
  return tope;
}
