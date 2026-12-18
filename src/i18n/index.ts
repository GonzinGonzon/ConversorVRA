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

export type Variables = Record<string, string | number>;

/** Reemplaza los marcadores {n}, {ha}, {pct}, etc. Un marcador sin valor queda como esta. */
export function interpolar(texto: string, vars?: Variables): string {
  if (!vars) return texto;
  return texto.replace(/\{(\w+)\}/g, (entero, nombre: string) => {
    const v = vars[nombre];
    return v === undefined ? entero : String(v);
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
