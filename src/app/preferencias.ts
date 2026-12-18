/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El idioma y el tema, guardados en el dispositivo (D-20).
   Sin cookies, sin analitica, sin historial. Si el almacenamiento no esta
   disponible (ventana privada, permisos), la app funciona igual con los valores
   por defecto: cada lectura y escritura va dentro de try.

   Los perfiles propios tambien se guardan desde D-193, pero en su propio modulo
   (`perfiles-guardados.ts`): ahi lo que vuelve pasa por el validador del esquema,
   y aca un idioma que no existe se reemplaza por el de respaldo y listo. */
import { CONFIG } from '../config/app';
import { IDIOMA_RESPALDO, IDIOMAS, idiomaSugerido, type Idioma } from '../i18n/index';

export type Tema = 'light' | 'dark';

function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function guardar(clave: string, valor: string): void {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento: la eleccion vale solo para esta sesion */
  }
}

export function idiomaInicial(idiomasDelNavegador: readonly string[] = navigator.languages ?? []): Idioma {
  const guardado = leer(CONFIG.clavesGuardadas.idioma);
  if (guardado && (IDIOMAS as readonly string[]).includes(guardado)) return guardado as Idioma;
  if (CONFIG.preseleccionarIdioma) return idiomaSugerido(idiomasDelNavegador);
  return IDIOMA_RESPALDO;
}

export const guardarIdioma = (idioma: Idioma): void =>
  guardar(CONFIG.clavesGuardadas.idioma, idioma);

/** El tema NO sigue la preferencia del sistema: arranca claro, con selector visible
    (docs/02, "Varios dispositivos y uso en campo"). */
export function temaInicial(): Tema {
  return leer(CONFIG.clavesGuardadas.tema) === 'dark' ? 'dark' : 'light';
}

/** Color de la barra del navegador, igual al fondo de cada tema (`design/tokens.css`).
    Con el valor fijo en el HTML, el tema claro quedaba con una barra oscura. */
const BARRA: Record<Tema, string> = { light: '#FFFFFF', dark: '#0F1317' };

export function aplicarTema(tema: Tema): void {
  document.documentElement.dataset['theme'] = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BARRA[tema]);
  guardar(CONFIG.clavesGuardadas.tema, tema);
}

export function aplicarIdioma(idioma: Idioma): void {
  document.documentElement.lang = idioma;
  guardarIdioma(idioma);
}
