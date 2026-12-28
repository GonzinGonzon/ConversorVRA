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
    y entonces `mas` le agrega los puntos suspensivos de «y algunas mas».

    `cifras` pide cifras significativas en vez de decimales. Es para lo que puede
    ser muy chico -un factor, una dosis que queda en cero en otra unidad-: con dos
    decimales 0,00123 se leeria «0» (D-256). */
export type Medida = {
  n: number | readonly number[];
  u?: string;
  d?: number;
  cifras?: number;
  mas?: boolean;
};

/** Un dia del calendario, SIN formatear, en `aaaa-mm-dd`.

    Mismo criterio que `Medida`, un dia despues (D-250): la regla A05 sabe de
    cuando es el dato pero no sabe en que orden lo escribe cada idioma. Va
    aparte de `Medida` porque no es una cifra: no tiene unidad ni decimales, y
    lo que cambia entre idiomas es el orden de los campos, no el separador. */
export type Fecha = { iso: string };

/** Nombres que salen del diccionario, para meter adentro de una oracion.

    El mismo criterio otra vez (D-255): la regla P12 sabe que tarea se declaro pero
    no como se dice en cada idioma. Mandaba el identificador, y en ingles se leia
    «You declared pulverizacion». Aca viajan las claves, y las resuelve el
    traductor, que es el unico que tiene el diccionario. Van en minuscula porque
    caen en medio de una frase, y separados por comas si son varios. */
export type Nombres = { claves: readonly Clave[] };

/** Una frase sin decir: la clave y lo que va en sus marcadores (D-256).

    Es lo que emiten los lectores y los que escriben la salida. Armaban la frase
    ellos, en castellano, y la pantalla la mostraba como venia. */
export type Mensaje = { clave: Clave; vars?: Variables };

/** Lo que se le muestra a una persona: una frase nuestra, o el texto de otro
    —una libreria, el navegador— que no tiene traduccion y va como vino. */
export type Dicho = Mensaje | { crudo: string };

/** Lo que puede ocupar el lugar de un marcador. Un mensaje adentro de otro -como se
    llama un sistema de coordenadas, los tipos de geometria que sobran- se dice en el
    idioma del de afuera; si son varios, separados por comas. */
export type Valor = string | number | Medida | Fecha | Nombres | Mensaje | readonly Mensaje[];

export type Variables = { readonly [marcador: string]: Valor };

/** Si son varios mensajes. `Array.isArray` solo no le alcanza a una lista de lectura. */
export const esLista = (v: Valor): v is readonly Mensaje[] => Array.isArray(v);

/** Si es un mensaje por decir. */
export const esMensaje = (v: Valor): v is Mensaje =>
  typeof v === 'object' && v !== null && typeof (v as Mensaje).clave === 'string';

/** Si es una medida sin formatear. Lo necesitan `interpolar` y la pantalla. */
export const esMedida = (v: Valor): v is Medida => {
  if (typeof v !== 'object' || v === null || esLista(v)) return false;
  const n = (v as Medida).n;
  return typeof n === 'number' || Array.isArray(n);
};

/** Si es una fecha sin formatear. */
export const esFecha = (v: Valor): v is Fecha =>
  typeof v === 'object' && v !== null && typeof (v as Fecha).iso === 'string';

/** Si son nombres por buscar en el diccionario. */
export const esNombres = (v: Valor): v is Nombres =>
  typeof v === 'object' && v !== null && Array.isArray((v as Nombres).claves);

/** Reemplaza los marcadores {n}, {ha}, {pct}, etc. Un marcador sin valor queda como esta.
    `nombrar` dice como se llama una clave; sin el, queda la clave. */
export function interpolar(
  texto: string,
  vars?: Variables,
  nombrar: (clave: Clave) => string = (c) => c,
): string {
  if (!vars) return texto;
  return texto.replace(/\{(\w+)\}/g, (entero, nombre: string) => {
    const v = vars[nombre];
    if (v === undefined) return entero;
    /* Una medida que llego sin pasar por `medidasLegibles`. No deberia pasar
       -la pantalla la formatea antes-, pero «[object Object]» en una advertencia
       es peor que un numero con el separador de otro idioma. */
    if (esMedida(v)) return `${[v.n].flat().join(', ')}${v.u ? ` ${v.u}` : ''}`;
    if (esNombres(v)) return v.claves.map(nombrar).join(', ');
    /* Un mensaje que llego sin traductor: queda la clave. `traductor` los dice antes. */
    if (esLista(v)) return v.map((m) => m.clave).join(', ');
    if (esMensaje(v)) return v.clave;
    /* Lo mismo para una fecha: la cadena ISO es fea pero se lee. */
    return esFecha(v) ? v.iso : String(v);
  });
}

/** Traductor para un diccionario ya cargado, con respaldo en es-AR. */
export function traductor(dic: Diccionario): (clave: Clave, vars?: Variables) => string {
  const texto = (clave: Clave) => dic[clave] ?? (esAR as Diccionario)[clave];
  const t = (clave: Clave, vars?: Variables): string =>
    interpolar(texto(clave), dichos(vars), (c) => texto(c).toLowerCase());
  /** Las variables con los mensajes de adentro ya dichos. */
  const dichos = (vars?: Variables): Variables | undefined =>
    vars &&
    Object.fromEntries(
      Object.entries(vars).map(([k, v]) => [
        k,
        esLista(v)
          ? v.map((m) => t(m.clave, m.vars)).join(', ')
          : esMensaje(v)
            ? t(v.clave, v.vars)
            : v,
      ]),
    );
  return t;
}

/** El castellano, para lo que es un dato y no una pantalla: el JSON del informe
    (D-79) y la nota que queda escrita adentro de un perfil. */
export const tDato = traductor(esAR as Diccionario);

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
