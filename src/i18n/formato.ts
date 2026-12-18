/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Numeros con el separador de cada idioma: coma decimal en es-AR y pt-BR
   (docs/02-ux-diseno-y-voz.md, "Idiomas"). */
import { LOCALE, type Idioma } from './index';

const cache = new Map<string, Intl.NumberFormat>();

function fmt(idioma: Idioma, opciones: Intl.NumberFormatOptions): Intl.NumberFormat {
  const clave = idioma + JSON.stringify(opciones);
  let f = cache.get(clave);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE[idioma], opciones);
    cache.set(clave, f);
  }
  return f;
}

/** Hectareas: dos decimales. */
export const hectareas = (n: number, idioma: Idioma): string =>
  fmt(idioma, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

/** Porcentajes: un decimal. */
export const porcentaje = (n: number, idioma: Idioma): string =>
  fmt(idioma, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n) + ' %';

/** Un umbral escrito adentro de una oración: hasta un decimal, sin forzarlo.

    `porcentaje` fuerza el decimal porque se usa para medir —«33,1 %» de un lote—,
    y ahí la cifra de más dice algo. Un umbral configurado no: «dentro del margen
    de 10 %» se lee mejor que «de 10,0 %», y si alguien lo pone en 7,5 % el decimal
    aparece solo. */
export const porcentajeCorto = (n: number, idioma: Idioma): string =>
  fmt(idioma, { maximumFractionDigits: 1 }).format(n) + ' %';

/** Conteos (poligonos, vertices): sin decimales. */
export const entero = (n: number, idioma: Idioma): string =>
  fmt(idioma, { maximumFractionDigits: 0 }).format(n);

/** Plata, en pesos argentinos y sin centavos.

    Va con el símbolo porque un número suelto en una pantalla de aportes no dice
    de qué moneda habla, y Mercado Pago cobra en pesos aunque la persona esté
    leyendo la app en inglés. */
export const moneda = (n: number, idioma: Idioma): string =>
  fmt(idioma, { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(n);

/** Un factor de conversión: cuatro cifras significativas, no dos decimales.

    `dosis` no sirve acá. El factor de Ksem/ha a sem/m es 0,052 y saldría «0,05»;
    el de sem/ha a sem/m es 0,000052 y saldría «0». El informe diría que las dosis
    se multiplicaron por cero, que es peor que no decir nada. */
export const factor = (n: number, idioma: Idioma): string =>
  fmt(idioma, { maximumSignificantDigits: 4 }).format(n);

/** Dosis: hasta dos decimales, sin forzar los ceros. */
export const dosis = (n: number, idioma: Idioma): string =>
  fmt(idioma, { maximumFractionDigits: 2 }).format(n);
