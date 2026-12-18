/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Registrar en la bitácora desde la interfaz.

   Un solo lugar que sabe armar la entrada a partir del estado: así cada entrada
   lleva siempre el modo, el perfil con su versión y marca, y las huellas de los
   archivos de entrada, sin que cada pantalla tenga que acordarse (docs/01 §7). */

import { registrar, type Borrador, type Entrada } from '../engine/bitacora';
import { perfilDe } from './auditoria';
import type { Estado } from './flujo';

type Parche = (p: Partial<Estado>) => void;

/** Lo que cada pantalla pasa: el resto lo completa esta función. */
export type Decision = Omit<Borrador, 'modo' | 'perfil' | 'huellasEntrada'> &
  Partial<Pick<Borrador, 'responsable'>>;

export async function registrarDecision(e: Estado, set: Parche, d: Decision): Promise<void> {
  const perfil = perfilDe(e);
  const bitacora = await registrar(e.bitacora, {
    ...d,
    modo: e.modoExperto ? 'experto' : 'normal',
    ...(perfil
      ? {
          perfil: {
            id: perfil.id,
            version: perfil.version,
            verificacion: perfil.verificacion.estado,
          },
        }
      : {}),
    ...(e.lectura ? { huellasEntrada: e.lectura.huellas as Record<string, string> } : {}),
    ...(e.responsable && !d.responsable ? { responsable: e.responsable } : {}),
  });
  set({ bitacora });
}

/** Texto de cada tipo de entrada, para la bitácora visible y el informe. */
export const CLAVE_TIPO = {
  confirmacion: 'logTipoConfirmacion',
  'confirmacion-deshecha': 'logTipoDesconfirmada',
  'reparacion-aplicada': 'logTipoAplicada',
  'reparacion-rechazada': 'logTipoRechazada',
  'reparacion-deshecha': 'logTipoDeshecha',
  'bloqueo-salteado': 'logTipoSalteado',
  'bloqueo-restablecido': 'logTipoRestablecido',
  'umbral-cambiado': 'logTipoUmbral',
  'valor-declarado': 'logTipoValor',
  'otro-equipo': 'logTipoOtroEquipo',
} as const;

export type { Entrada };
