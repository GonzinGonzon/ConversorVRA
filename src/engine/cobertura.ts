/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Qué no se va a poder verificar con el perfil elegido (P-25).

   El paso 1 lo dice ANTES de cargar el archivo: un perfil que declara poco no es un
   perfil roto, pero sí deja reglas sin correr, y eso se avisa cuando todavía se
   puede elegir otro equipo o conseguir el dato.

   Se arma desde las reglas y no desde una tabla aparte: cada regla declara en
   `pideDelPerfil` el dato que necesita, al lado del `noSePuede` que lo nombra. Una
   tabla paralela se desactualizaría sin que nada avise, que es justo el problema que
   describe P-21. */

import { TODAS } from './motor';
import { datosQueFaltan, type CampoDePerfil, type Operacion, type Perfil } from '../profiles/esquema';
import type { Regla } from './contexto';

export type Hueco = { campo: CampoDePerfil; reglas: string[] };

export type Cobertura = {
  /** Reglas que miran algún dato del perfil. */
  conPerfil: string[];
  /** Las que no van a poder correr, agrupadas por el dato que falta. */
  huecos: Hueco[];
  /** Ids de esas reglas, sin repetir y en el orden en que están escritas. */
  sinVerificar: string[];
};

export function cobertura(
  p: Perfil | null,
  tarea?: Operacion,
  reglas: readonly Regla[] = TODAS,
): Cobertura {
  const conPerfil = reglas.filter((r) => r.pideDelPerfil?.length).map((r) => r.id);
  if (!p) return { conPerfil, huecos: [], sinVerificar: [] };

  const faltan = new Set<CampoDePerfil>(datosQueFaltan(p, tarea));
  const huecos: Hueco[] = [];
  const sinVerificar: string[] = [];

  for (const campo of faltan) {
    const afectadas = reglas
      .filter((r) => r.pideDelPerfil?.includes(campo))
      .map((r) => r.id);
    if (afectadas.length === 0) continue; // dato que falta pero ninguna regla mira
    huecos.push({ campo, reglas: afectadas });
    for (const id of afectadas) if (!sinVerificar.includes(id)) sinVerificar.push(id);
  }

  return { conPerfil, huecos, sinVerificar };
}
