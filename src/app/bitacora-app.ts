/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Registrar en la bitácora desde la interfaz.

   Un solo lugar que sabe armar la entrada a partir del estado: así cada entrada
   lleva siempre el modo, el perfil con su versión y marca, y las huellas de los
   archivos de entrada, sin que cada pantalla tenga que acordarse (docs/01 §7). */

import { registrar, type Borrador, type Entrada } from '../engine/bitacora';
import { perfilDe } from './auditoria';
import type { Cambiar } from './cambios';
import type { Estado } from './flujo';


/** Lo que cada pantalla pasa: el resto lo completa esta función. */
export type Decision = Omit<Borrador, 'modo' | 'perfil' | 'huellasEntrada'> &
  Partial<Pick<Borrador, 'responsable'>>;

/* Cada entrada lleva la huella de la anterior, y calcularla tarda. Dos decisiones
   seguidas arrancaban las dos desde la misma bitácora y la segunda borraba a la
   primera. Ahora esperan en fila: la que llega sigue desde donde terminó la otra
   (D-265). La fila se guarda contra las bitácoras que fue dejando, y se olvida cuando
   no queda nadie esperando. */
type Fila = { ultima: Promise<readonly Entrada[]>; esperando: number; suyas: (readonly Entrada[])[] };
const filas = new WeakMap<readonly Entrada[], Fila>();

export async function registrarDecision(e: Estado, set: Cambiar, d: Decision): Promise<void> {
  const fila = filas.get(e.bitacora) ?? {
    ultima: Promise.resolve(e.bitacora),
    esperando: 0,
    suyas: [e.bitacora],
  };
  filas.set(e.bitacora, fila);
  fila.esperando++;
  const mia = fila.ultima.then((b) => registrar(b, completa(e, d)));
  // si una falla, la que sigue arranca desde la última que sí se pudo escribir
  fila.ultima = mia.catch(() => fila.suyas.at(-1) ?? e.bitacora);
  try {
    const bitacora = await mia;
    fila.suyas.push(bitacora);
    filas.set(bitacora, fila);
    /* Si mientras tanto se empezó otro trabajo, la bitácora de ahora es otra y esta
       entrada no es suya. */
    set((v) => (fila.suyas.includes(v.bitacora) ? { bitacora } : {}));
  } finally {
    if (--fila.esperando === 0) for (const b of fila.suyas) filas.delete(b);
  }
}

function completa(e: Estado, d: Decision): Borrador {
  const perfil = perfilDe(e);
  return {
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
  };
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
