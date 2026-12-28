/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Qué falta para poder exportar. Se decide acá y nadie más lo vuelve a contar (D-266).

   Lo miraban tres pantallas, cada una con su cuenta: una honraba lo que se había
   salteado en modo experto y la otra no, así que saltear dejaba avanzar hasta un botón
   gris. Y ninguna miraba si había equipo elegido. */

import type { Hallazgo } from '../engine/contexto';
import { auditoriaDe, bloqueosQueFrenan, porConfirmar } from './auditoria';
import type { Estado } from './flujo';
import { calculando } from './solapes';

export type PuertaDeSalida = {
  /** Hay una cuenta en curso: lo demás todavía no se sabe. */
  calculando: boolean;
  faltaElEquipo: boolean;
  faltaElArchivo: boolean;
  /** Los bloqueos que frenan la prescripción. Los del límite no están: frenan solo al
      límite, y la prescripción sale sin él (D-47). */
  frenan: readonly Hallazgo[];
  faltaConfirmar: readonly Hallazgo[];
  puede: boolean;
};

const esDelLimite = (h: Hallazgo): boolean => h.alcance === 'limite';

export function puertaDeSalida(e: Estado): PuertaDeSalida {
  /* La auditoría se pide primero: es la que larga las cuentas. */
  const { hallazgos } = auditoriaDe(e);
  const p = {
    calculando: calculando(),
    faltaElEquipo: e.equipo === null,
    faltaElArchivo: e.lectura === null,
    frenan: bloqueosQueFrenan(hallazgos, e.salteados).filter((h) => !esDelLimite(h)),
    faltaConfirmar: porConfirmar(hallazgos, e.confirmadas),
  };
  return {
    ...p,
    puede:
      !p.calculando &&
      !p.faltaElEquipo &&
      !p.faltaElArchivo &&
      p.frenan.length === 0 &&
      p.faltaConfirmar.length === 0,
  };
}

/** Los problemas del límite que nadie resolvió ni salteó. Con alguno, el límite no se
    escribe: iría al monitor un contorno que la app misma dice que está mal. */
export const frenanElLimite = (e: Estado): readonly Hallazgo[] =>
  bloqueosQueFrenan(auditoriaDe(e).hallazgos, e.salteados).filter(esDelLimite);

/** ¿El límite viaja en la exportación? Hace falta que esté cargado y respondido, que
    la persona lo quiera, y que no tenga un problema sin resolver. */
export const saleElLimite = (e: Estado): boolean =>
  e.limite.clase === 'cargado' &&
  e.limite.respuesta !== null &&
  e.limiteEnLaSalida &&
  frenanElLimite(e).length === 0;
