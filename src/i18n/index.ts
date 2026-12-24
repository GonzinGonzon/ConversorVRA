/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Textos de la interfaz. Tres idiomas completos desde M0 (regla 10 del proyecto).
   es-AR se importa de forma estatica porque es el respaldo: una clave que falte en
   otro idioma cae en es-AR en vez de mostrar la clave cruda. Los otros dos se cargan
   solo si se usan. */
import esAR from '../../i18n/es-AR.json';

export const IDIOMAS = ['es-AR', 'en', 'pt-BR'] as const;
export type Idioma = (typeof IDIOMAS)[number];

export const IDIOMA_RESPALDO: Idioma = 'es-AR';

/** Las claves son las de es-AR: el respaldo define el contrato. */
export type Clave = keyof typeof esAR;

export type Diccionario = Record<Clave, string>;

/** Locale para Intl. No es lo mismo que el id del idioma. */
export const LOCALE: Record<Idioma, string> = {
  'es-AR': 'es-AR',
  en: 'en-US',
  'pt-BR': 'pt-BR',
};

const cargados = new Map<Idioma, Diccionario>([[IDIOMA_RESPALDO, esAR as Diccionario]]);

export async function cargar(idioma: Idioma): Promise<Diccionario> {
  const ya = cargados.get(idioma);
  if (ya) return ya;
  const mod =
    idioma === 'en'
      ? await import('../../i18n/en.json')
      : await import('../../i18n/pt-BR.json');
  const dic = mod.default as Diccionario;
  cargados.set(idioma, dic);
  return dic;
}

/** Un numero con su unidad, SIN formatear.

    Una regla no sabe el idioma: si escribiera «21,34» el ingles leeria una coma
    decimal donde espera un punto, y eso es lo que pasaba hasta el 23-12-2026
    (D-249). Por eso el motor emite la cifra cruda y el formato se aplica donde se
    dibuja, con `medidasLegibles`.

    `u` es la unidad que se pega a la derecha («L/ha», «m», «%»). `d` fuerza esa
    cantidad de decimales; sin `d` salen hasta dos, sin ceros de relleno. `n`
    tambien puede ser una lista -las dosis que se salen del escalon, por ejemplo-,
    y entonces `mas` le agrega los puntos suspensivos de «y algunas mas». */
export type Medida = { n: number | readonly number[]; u?: string; d?: number; mas?: boolean };

/** Un dia del calendario, SIN formatear, en `aaaa-mm-dd`.

    Mismo criterio que `Medida`, un dia despues (D-250): la regla A05 sabe de
    cuando es el dato pero no sabe en que orden lo escribe cada idioma. Va
    aparte de `Medida` porque no es una cifra: no tiene unidad ni decimales, y
    lo que cambia entre idiomas es el orden de los campos, no el separador. */
export type Fecha = { iso: string };

export type Variables = Record<string, string | number | Medida | Fecha>;

/** Si es una medida sin formatear. Lo necesitan `interpolar` y la pantalla. */
export const esMedida = (v: string | number | Medida | Fecha): v is Medida => {
  if (typeof v !== 'object' || v === null) return false;
  const n = (v as Medida).n;
  return typeof n === 'number' || Array.isArray(n);
};

/** Si es una fecha sin formatear. */
export const esFecha = (v: string | number | Medida | Fecha): v is Fecha =>
  typeof v === 'object' && v !== null && typeof (v as Fecha).iso === 'string';

/** Reemplaza los marcadores {n}, {ha}, {pct}, etc. Un marcador sin valor queda como esta. */
export function interpolar(texto: string, vars?: Variables): string {
  if (!vars) return texto;
  return texto.replace(/\{(\w+)\}/g, (entero, nombre: string) => {
    const v = vars[nombre];
    if (v === undefined) return entero;
    /* Una medida que llego sin pasar por `medidasLegibles`. No deberia pasar
       -la pantalla la formatea antes-, pero «[object Object]» en una advertencia
       es peor que un numero con el separador de otro idioma. */
    if (esMedida(v)) return `${[v.n].flat().join(', ')}${v.u ? ` ${v.u}` : ''}`;
    /* Lo mismo para una fecha: la cadena ISO es fea pero se lee. */
    return esFecha(v) ? v.iso : String(v);
  });
}

/** Traductor para un diccionario ya cargado, con respaldo en es-AR. */
export function traductor(dic: Diccionario): (clave: Clave, vars?: Variables) => string {
  return (clave, vars) => interpolar(dic[clave] ?? (esAR as Diccionario)[clave], vars);
}

/** Preseleccion por el navegador. Propuesta sin confirmar: TODO(P-18). */
export function idiomaSugerido(idiomasDelNavegador: readonly string[]): Idioma {
  for (const bruto of idiomasDelNavegador) {
    const l = bruto.toLowerCase();
    if (l.startsWith('pt')) return 'pt-BR';
    if (l.startsWith('en')) return 'en';
    if (l.startsWith('es')) return 'es-AR';
  }
  return IDIOMA_RESPALDO;
}
