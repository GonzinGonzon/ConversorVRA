/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Los perfiles que la persona armó, guardados en este dispositivo (P-55, D-193).

   **Qué cambió y qué no.** Hasta ahora el dispositivo guardaba el idioma y el tema
   y nada más (D-20), así que un perfil armado desde un archivo se perdía al
   recargar y el bloque 3 de M9 quedaba a medias: armar el perfil de un terminal que
   no está en la lista no sirve de mucho si hay que armarlo de nuevo cada vez. Gon
   decidió que se guarden.

   La regla 1 no se toca: esto sigue siendo todo en el dispositivo, sin servidor, sin
   cuenta y sin historial. Lo que se amplió es el alcance de D-20, que era más
   angosto que la regla.

   **Lo que vuelve del almacenamiento no se cree.** Un perfil guardado pasa por
   `validarPerfil`, el mismo validador que los del repositorio y que un JSON que se
   carga a mano. Dos motivos: el almacenamiento es texto que se puede editar a mano,
   y el validador es el que hace cumplir que un perfil no se declare verificado sin
   evidencia, fecha, versión probada y pruebas. Sin este paso, escribir
   `"estado":"verificado"` en el almacenamiento del navegador alcanzaría para que la
   app mostrara un sello que nadie se ganó.

   **Nada se acumula a escondidas.** La pantalla los lista, cada uno se puede olvidar
   y hay un botón para olvidarlos todos. Un perfil guardado no entra solo: se usa
   cuando la persona lo elige, y el informe sigue nombrando el perfil que se usó con
   su huella, como con cualquier otro. */

import { CONFIG } from '../config/app';
import { validarPerfil, type Perfil } from '../profiles/esquema';

const CLAVE = CONFIG.clavesGuardadas.perfiles;

/** Cuántos se guardan. El tope no es por espacio —un perfil son unos pocos kB— sino
    para que una lista que creció sin que nadie la mire no se vuelva el problema. */
export const TOPE = CONFIG.topeDePerfilesGuardados;

export type Resultado = { perfiles: Perfil[]; problema: 'lleno' | 'sin-lugar' | null };

function leerCrudo(): unknown {
  try {
    const texto = localStorage.getItem(CLAVE);
    return texto ? JSON.parse(texto) : null;
  } catch {
    /* sin almacenamiento, o un texto que no es JSON: como si no hubiera nada */
    return null;
  }
}

function escribir(perfiles: readonly Perfil[]): boolean {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(perfiles));
    return true;
  } catch {
    /* ventana privada, permisos, o el almacenamiento lleno */
    return false;
  }
}

/** Los perfiles guardados que todavía cumplen el esquema.

    Un elemento que no lo cumple se descarta en silencio y no frena a los demás: lo
    que está roto es ese perfil, no la app, y no hay nada que la persona pueda
    arreglar de un texto que no escribió. */
export function perfilesGuardados(): Perfil[] {
  const crudo = leerCrudo();
  if (!Array.isArray(crudo)) return [];
  const buenos: Perfil[] = [];
  for (const p of crudo) {
    if (!p || typeof p !== 'object') continue;
    try {
      if (validarPerfil(p as Perfil).length === 0) buenos.push(p as Perfil);
    } catch {
      /* un objeto al que le falta hasta la forma: `validarPerfil` toca un campo que
         no está y tira. Se descarta igual. */
    }
  }
  return buenos.slice(0, TOPE);
}

/** Guarda uno. Si ya había un perfil con ese id, lo reemplaza: dos perfiles con el
    mismo id serían dos equipos distintos con el mismo nombre. */
export function guardarPerfil(p: Perfil): Resultado {
  if (validarPerfil(p).length > 0) return { perfiles: perfilesGuardados(), problema: 'sin-lugar' };
  const antes = perfilesGuardados();
  const resto = antes.filter((x) => x.id !== p.id);
  if (resto.length >= TOPE) return { perfiles: antes, problema: 'lleno' };
  const ahora = [p, ...resto];
  if (!escribir(ahora)) return { perfiles: antes, problema: 'sin-lugar' };
  return { perfiles: ahora, problema: null };
}

export function olvidarPerfil(id: string): Perfil[] {
  const ahora = perfilesGuardados().filter((x) => x.id !== id);
  escribir(ahora);
  return ahora;
}

export function olvidarTodos(): Perfil[] {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    /* nada que olvidar si no se puede leer ni escribir */
  }
  return [];
}

export const estaGuardado = (id: string): boolean => perfilesGuardados().some((p) => p.id === id);
