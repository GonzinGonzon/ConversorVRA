/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
import type { Clave, Idioma, Variables } from '../../i18n/index';
import type { Cambiar } from '../cambios';
import type { Estado, Pantalla } from '../flujo';

export type T = (clave: Clave, vars?: Variables) => string;

export type Props = {
  e: Estado;
  set: Cambiar;
  ir: (p: Pantalla) => void;
  /** Abre el cajón de la guía, que vive en el estado de App. */
  abrirGuia: () => void;
  t: T;
  idioma: Idioma;
};
