/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Numeros con el separador de cada idioma: coma decimal en es-AR y pt-BR
   (docs/02-ux-diseno-y-voz.md, "Idiomas"). */
import { LOCALE, esMedida, type Idioma, type Medida, type Variables } from './index';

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

/** Una medida con su unidad, en el idioma que se esta leyendo.

    Sin `d`, hasta dos decimales y sin ceros de relleno: «3 L/ha», no «3,00 L/ha».
    Con `d`, exactamente esos decimales, que es lo que quiere un numero
    comparativo como «3,0 veces». */
export const medida = (m: Medida, idioma: Idioma): string => {
  const opciones: Intl.NumberFormatOptions =
    m.d === undefined
      ? { maximumFractionDigits: 2 }
      : { minimumFractionDigits: m.d, maximumFractionDigits: m.d };
  const f = fmt(idioma, opciones);
  const n = (Array.isArray(m.n) ? m.n : [m.n as number]).map((x) => f.format(x)).join(', ');
  const cola = m.mas ? '…' : '';
  return m.u ? `${n}${cola} ${m.u}` : `${n}${cola}`;
};

/** Las variables de un hallazgo, listas para interpolar.

    El motor de reglas no sabe el idioma y por eso emite numeros crudos y medidas
    (`Medida`). Esta funcion es el unico lugar donde se vuelven texto, asi que es
    tambien el unico que decide el separador decimal y el de miles. */
export const medidasLegibles = (vars: Variables | undefined, idioma: Idioma): Variables | undefined => {
  if (!vars) return vars;
  const salida: Variables = {};
  for (const [k, v] of Object.entries(vars)) {
    salida[k] = esMedida(v)
      ? medida(v, idioma)
      : typeof v === 'number' && Math.abs(v) >= 10000
        ? entero(v, idioma)
        : v;
  }
  return salida;
};
