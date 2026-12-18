/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La bitácora de decisiones (docs/01 §7).

   Dos cosas que no dependen del modo:
   - **No se apaga.** En modo normal registra igual, sin justificación obligatoria.
   - **Las huellas siempre se calculan.** Cada entrada lleva la huella de la
     anterior, así que editar una del medio rompe la cadena y se nota. Es lo que
     hace que la bitácora valga algo cuando alguien la mira después.

   El responsable se escribe a mano y **solo va al informe**: no se guarda en el
   dispositivo (regla 1 del proyecto, lo único que se guarda es idioma y tema). */

import { huella } from '../io/huella';
import type { Cifras } from './mapa';

export type TipoEntrada =
  | 'confirmacion'
  /** Se dio de baja una confirmación. Tiene su propio tipo y no es una
      `confirmacion` con el detalle aclarando: la entrada decía «Advertencia
      confirmada» arriba y «dada de baja» abajo, que es una contradicción en el
      documento que existe para que se pueda leer después (D-162). */
  | 'confirmacion-deshecha'
  | 'reparacion-aplicada'
  | 'reparacion-rechazada'
  | 'reparacion-deshecha'
  | 'bloqueo-salteado'
  | 'bloqueo-restablecido'
  | 'umbral-cambiado'
  | 'valor-declarado'
  /** Se empieza de nuevo con el mismo archivo, para otro equipo (M9, bloque 4). */
  | 'otro-equipo';

export type Entrada = {
  /** Posición en la cadena, base 1. */
  n: number;
  fechaHora: string;
  modo: 'normal' | 'experto';
  tipo: TipoEntrada;
  /** La regla salteada o la reparación aplicada. */
  sobre: string;
  /** Qué pasó, en los términos del usuario. */
  detalle: string;
  /** Antes y después, cuando el cambio movió las cifras. */
  antes?: Cifras;
  despues?: Cifras;
  /** Obligatoria en modo experto. En modo normal queda vacía. */
  justificacion?: string;
  /** Se escribe a mano al encender el modo experto. Solo va al informe. */
  responsable?: string;
  /** Versión del perfil y su marca, al momento de la decisión. */
  perfil?: { id: string; version: string; verificacion: string };
  /** Huellas de los archivos de entrada, tal como se leyeron. */
  huellasEntrada?: Record<string, string>;

  /** Huella de la entrada anterior. La primera lleva la cadena vacía. */
  huellaAnterior: string;
  /** Huella de esta entrada, calculada sobre todo lo de arriba. */
  huellaPropia: string;
};

/** Lo que se le pasa para registrar: el resto lo pone la bitácora. */
export type Borrador = Omit<Entrada, 'n' | 'fechaHora' | 'huellaAnterior' | 'huellaPropia'>;

const SIN_ANTERIOR = '';

/** Texto que se resume. El orden de las claves es fijo a propósito: si cambiara
    entre corridas, la misma decisión daría huellas distintas. */
function paraResumir(e: Omit<Entrada, 'huellaPropia'>): string {
  return JSON.stringify([
    e.n,
    e.fechaHora,
    e.modo,
    e.tipo,
    e.sobre,
    e.detalle,
    e.antes ?? null,
    e.despues ?? null,
    e.justificacion ?? '',
    e.responsable ?? '',
    e.perfil ?? null,
    e.huellasEntrada ?? null,
    e.huellaAnterior,
  ]);
}

/** Agrega una entrada a la cadena. Devuelve la bitácora nueva, no modifica la vieja. */
export async function registrar(
  bitacora: readonly Entrada[],
  borrador: Borrador,
  ahora: Date = new Date(),
): Promise<Entrada[]> {
  const anterior = bitacora.at(-1);
  const sinHuella: Omit<Entrada, 'huellaPropia'> = {
    ...borrador,
    n: bitacora.length + 1,
    fechaHora: ahora.toISOString(),
    huellaAnterior: anterior ? anterior.huellaPropia : SIN_ANTERIOR,
  };
  const bytes = new TextEncoder().encode(paraResumir(sinHuella));
  const huellaPropia = await huella(bytes);
  return [...bitacora, { ...sinHuella, huellaPropia }];
}

export type Rotura = { n: number; problema: 'cadena-rota' | 'huella-no-coincide' | 'orden-roto' };

/** Revisa la cadena entera. Una entrada editada o quitada aparece acá. */
export async function revisarCadena(bitacora: readonly Entrada[]): Promise<Rotura[]> {
  const roturas: Rotura[] = [];
  let esperada = SIN_ANTERIOR;

  for (let i = 0; i < bitacora.length; i++) {
    const e = bitacora[i] as Entrada;
    if (e.n !== i + 1) roturas.push({ n: e.n, problema: 'orden-roto' });
    if (e.huellaAnterior !== esperada) roturas.push({ n: e.n, problema: 'cadena-rota' });

    const { huellaPropia, ...resto } = e;
    const recalculada = await huella(new TextEncoder().encode(paraResumir(resto)));
    if (recalculada !== huellaPropia) roturas.push({ n: e.n, problema: 'huella-no-coincide' });

    esperada = huellaPropia;
  }
  return roturas;
}

/** Para el informe: si se salteó algún bloqueo, va arriba de todo (docs/01 §7). */
/** Los equipos por los que pasó esta bitácora, en orden de aparición.

    Cada entrada guarda el perfil con el que se tomó la decisión, así que la
    bitácora sabe sola si el archivo se preparó para más de un equipo. Hace falta
    porque la cadena NO se corta al cambiar de equipo —cortarla perdería la única
    propiedad que la hace valer algo— y entonces el informe del segundo equipo trae
    decisiones del primero. Decirlo es la diferencia entre un informe completo y uno
    confuso (M9, bloque 4). */
export function equiposDeLaBitacora(b: readonly Entrada[]): string[] {
  const vistos: string[] = [];
  for (const e of b) {
    const id = e.perfil?.id;
    if (id && !vistos.includes(id)) vistos.push(id);
  }
  return vistos;
}

/** ¿Ya se terminó una pasada y se volvió a empezar para otro equipo?

    No es lo mismo que `huboVariosEquipos`: esto dice que hubo un cierre antes, y
    por lo tanto que puede haber archivos escritos con el mismo nombre esperando en
    el destino. */
export const huboOtroEquipo = (b: readonly Entrada[]): boolean =>
  b.some((e) => e.tipo === 'otro-equipo');

/** ¿La bitácora tiene decisiones tomadas con más de un equipo? */
export const huboVariosEquipos = (b: readonly Entrada[]): boolean =>
  equiposDeLaBitacora(b).length > 1;

export const huboBloqueosSalteados = (b: readonly Entrada[]): boolean =>
  b.some((e) => e.tipo === 'bloqueo-salteado') &&
  // un bloqueo restablecido después anula el salteo de esa regla
  b.filter((e) => e.tipo === 'bloqueo-salteado').some(
    (s) => !b.some((r) => r.tipo === 'bloqueo-restablecido' && r.sobre === s.sobre && r.n > s.n),
  );

/** Cuántas decisiones registró la persona. */
export const cuantasDecisiones = (b: readonly Entrada[]): number => b.length;

/** El informe siempre declara el modo, se haya usado o no (docs/01 §7). */
export const seUsoModoExperto = (b: readonly Entrada[]): boolean =>
  b.some((e) => e.modo === 'experto');
