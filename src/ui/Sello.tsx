/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Sello de verificacion de un perfil. Solo texto y color: sin icono ni trama
   (decision de Gon, D-31). Lo que distingue un estado de otro es la palabra, que
   se sigue leyendo en escala de grises y no depende de ver bien el color.
   Un perfil nunca arranca como Verificado ni Confirmado (regla 6 del proyecto). */
import type { Clave } from '../i18n/index';

export type EstadoSello =
  | 'documentado'
  | 'verificado'
  | 'confirmado'
  | 'discrepante'
  | 'desactualizado';

/** Clave del nombre de cada estado. */
export const CLAVE_SELLO: Record<EstadoSello, Clave> = {
  documentado: 'mDoc',
  verificado: 'mVer',
  confirmado: 'mConf',
  discrepante: 'mDisc',
  desactualizado: 'mOld',
};

/** Clave de la explicacion de cada estado. */
export const CLAVE_SELLO_DESC: Record<EstadoSello, Clave> = {
  documentado: 'mDocD',
  verificado: 'mVerD',
  confirmado: 'mConfD',
  discrepante: 'mDiscD',
  desactualizado: 'mOldD',
};

export function Sello(props: { estado: EstadoSello; texto: string; titulo?: string }) {
  return (
    <span class="sello" data-sello={props.estado} title={props.titulo}>
      {props.texto}
    </span>
  );
}
