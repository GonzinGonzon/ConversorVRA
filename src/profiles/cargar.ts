/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Carga de los perfiles de data/perfiles/.

   Se importan de forma estática: son pocos, chicos, y tienen que estar antes de que
   la persona elija el equipo. Cada uno se valida al cargarse; uno que no cumpla el
   esquema no se ofrece, porque un perfil mal formado es peor que no tener perfil. */

import trimble from '../../data/perfiles/trimble-fmx-tmx2050.json';
import agras from '../../data/perfiles/dji-agras-t100.json';
import cuffia from '../../data/perfiles/cuffia-ag9500.json';
import fusionPro from '../../data/perfiles/cuffia-fusion-pro.json';
import muller from '../../data/perfiles/muller-touch-800.json';
import topxgun from '../../data/perfiles/topxgun.json';
import xag from '../../data/perfiles/xag.json';
import pro700 from '../../data/perfiles/case-ih-pro700.json';
import t70p from '../../data/perfiles/dji-agras-t70p.json';
import deereGen4 from '../../data/perfiles/john-deere-gen4.json';
import deere2630 from '../../data/perfiles/john-deere-2630.json';
import { validarPerfil, type Perfil, type ProblemaDePerfil } from './esquema';

const CRUDOS = [
  trimble,
  deereGen4,
  deere2630,
  agras,
  cuffia,
  fusionPro,
  muller,
  topxgun,
  pro700,
  t70p,
  xag,
] as unknown as Perfil[];

export type PerfilRechazado = { id: string; problemas: ProblemaDePerfil[] };

const buenos: Perfil[] = [];
const rechazados: PerfilRechazado[] = [];

for (const p of CRUDOS) {
  const problemas = validarPerfil(p);
  if (problemas.length === 0) buenos.push(p);
  else rechazados.push({ id: p.id, problemas });
}

export const PERFILES: readonly Perfil[] = buenos;
export const PERFILES_RECHAZADOS: readonly PerfilRechazado[] = rechazados;

export const perfilPorId = (id: string | null): Perfil | null =>
  id ? (PERFILES.find((p) => p.id === id) ?? null) : null;

export const perfilesPorTipo = (tipo: Perfil['tipo']): Perfil[] =>
  PERFILES.filter((p) => p.tipo === tipo);

/** Nombre para mostrar: marca y modelos, como los escribe el fabricante. */
export const nombreDe = (p: Perfil): string => `${p.marca} ${p.modelos.join(' / ')}`;
