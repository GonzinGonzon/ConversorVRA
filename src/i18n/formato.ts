/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Numeros con el separador de cada idioma: coma decimal en es-AR y pt-BR
   (docs/02-ux-diseno-y-voz.md, "Idiomas"). */
import { decimalesPara } from '../io/decimales';
import {
  IDIOMA_RESPALDO,
  LOCALE,
  esFecha,
  esLista,
  esMedida,
  esMensaje,
  tDato,
  type Clave,
  type Dicho,
  type Fecha,
  type Idioma,
  type Medida,
  type Mensaje,
  type Valor,
  type Variables,
} from './index';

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
  fmt(idioma, { maximumFractionDigits: decimalesPara([n]) }).format(n);

/** Una medida con su unidad, en el idioma que se esta leyendo.

    Sin `d`, hasta dos decimales y sin ceros de relleno: «3 L/ha», no «3,00 L/ha».
    Con `d`, exactamente esos decimales, que es lo que quiere un numero
    comparativo como «3,0 veces». Con `cifras`, esa cantidad de cifras
    significativas: lo muy chico no se lee «0». */
export const medida = (m: Medida, idioma: Idioma): string => {
  const opciones: Intl.NumberFormatOptions =
    m.cifras !== undefined
      ? { maximumSignificantDigits: m.cifras }
      : m.d === undefined
        ? { maximumFractionDigits: 2 }
        : { minimumFractionDigits: m.d, maximumFractionDigits: m.d };
  const f = fmt(idioma, opciones);
  const n = (Array.isArray(m.n) ? m.n : [m.n as number]).map((x) => f.format(x)).join(', ');
  const cola = m.mas ? '…' : '';
  return m.u ? `${n}${cola} ${m.u}` : `${n}${cola}`;
};

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const fFecha = new Map<Idioma, Intl.DateTimeFormat>();
const fFechaHora = new Map<Idioma, Intl.DateTimeFormat>();

/** Dos cifras para el día y el mes, en los tres idiomas.

    Intl por su cuenta deja «5/8/2026» en es-AR y «05/08/2026» en pt-BR: el mismo
    día escrito de dos formas adentro de la misma app. El informe y la bitácora ya
    venían forzando las dos cifras, así que la app entera se alinea con eso. El
    orden de los campos lo sigue poniendo el idioma: el inglés pone el mes primero. */
const DIGITOS = { year: 'numeric', month: '2-digit', day: '2-digit' } as const;

/** Un dia del calendario en el idioma que se esta leyendo.

    Se lee en UTC a proposito. La fecha del dato es un dia, no un instante: con
    `new Date('2026-01-01')` y un huso al oeste de Greenwich —el de aca, sin ir
    mas lejos— el dia que se dibuja seria el 31 de diciembre.

    Una fecha que no se puede leer sale tal cual. `Date.parse('2026-02-31')` no
    falla en todos los motores: corre al 3 de marzo, y mostrar «3/3/2026» donde
    la persona escribio el 31 de febrero seria inventarle un dato. Por eso se
    comprueba que el dia vuelva a escribirse igual, el mismo truco que usa
    `diasEntre` en el motor. Devolver la cadena cruda es feo y es legible;
    «Invalid Date» no es ninguna de las dos cosas. */
export const fecha = (f: Fecha, idioma: Idioma): string => {
  if (!DIA.test(f.iso)) return f.iso;
  const t = Date.parse(`${f.iso}T12:00:00Z`);
  if (Number.isNaN(t)) return f.iso;
  const d = new Date(t);
  if (d.toISOString().slice(0, 10) !== f.iso) return f.iso;
  let fmtF = fFecha.get(idioma);
  if (!fmtF) {
    fmtF = new Intl.DateTimeFormat(LOCALE[idioma], { timeZone: 'UTC', ...DIGITOS });
    fFecha.set(idioma, fmtF);
  }
  return fmtF.format(d);
};

/** Fecha y hora en el idioma que se está leyendo. Sin segundos: no aportan nada.

    Al revés que `fecha`, esto sí es un instante y va en el huso de la máquina:
    la bitácora anota cuándo pasó cada cosa para quien estuvo ahí. El día lo
    escribe con las mismas dos cifras que `fecha`, así que la misma jornada se
    lee igual en la pantalla, en el aviso y en el PDF. */
export const fechaHora = (iso: string, idioma: Idioma): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  let fmtFH = fFechaHora.get(idioma);
  if (!fmtFH) {
    fmtFH = new Intl.DateTimeFormat(LOCALE[idioma], {
      ...DIGITOS,
      hour: '2-digit',
      minute: '2-digit',
    });
    fFechaHora.set(idioma, fmtFH);
  }
  return fmtFH.format(d);
};

/** Las variables de un hallazgo, listas para interpolar.

    El motor de reglas no sabe el idioma y por eso emite numeros crudos, medidas
    (`Medida`) y fechas (`Fecha`). Esta funcion es el unico lugar donde se
    vuelven texto, asi que es tambien el unico que decide el separador decimal,
    el de miles y el orden de los campos de una fecha. */
export const medidasLegibles = (vars: Variables | undefined, idioma: Idioma): Variables | undefined => {
  if (!vars) return vars;
  const salida: Record<string, Valor> = {};
  for (const [k, v] of Object.entries(vars)) {
    salida[k] = esMedida(v)
      ? medida(v, idioma)
      : esFecha(v)
        ? fecha(v, idioma)
        : esLista(v)
          ? v.map((m) => mensajeLegible(m, idioma))
          : esMensaje(v)
            ? mensajeLegible(v, idioma)
            : typeof v === 'number' && Math.abs(v) >= 10000
              ? entero(v, idioma)
              : v;
  }
  return salida;
};

/** Un mensaje con sus cifras ya escritas. */
const mensajeLegible = (m: Mensaje, idioma: Idioma): Mensaje => {
  const vars = medidasLegibles(m.vars, idioma);
  return vars ? { clave: m.clave, vars } : { clave: m.clave };
};

/** Dice lo que mandó el motor, en el idioma que se está leyendo (D-256).

    Es el único camino de un `Dicho` a un texto: elige la frase y escribe las
    cifras con el separador del mismo idioma. Lo que no es nuestro sale como vino. */
export const decir = (
  d: Dicho,
  t: (clave: Clave, vars?: Variables) => string,
  idioma: Idioma,
): string => ('crudo' in d ? d.crudo : t(d.clave, medidasLegibles(d.vars, idioma)));

/** Lo mismo cuando el texto es un dato y no puede cambiar con la pantalla. */
export const decirDato = (d: Dicho): string => decir(d, tDato, IDIOMA_RESPALDO);
