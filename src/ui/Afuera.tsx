/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El enlace que te saca de la app (D-240).

   Se llama «Afuera» y no «Salida» porque `Salida` ya es el formato de archivo que
   escribe el conversor: dos cosas sin relación con el mismo nombre en un proyecto
   chico es pedir un error.

   Antes cada enlace externo repetía a mano `{...ENLACE_EXTERNO}` y no se
   distinguía en nada de una palabra subrayada que lleva a otra pantalla de acá.
   Son dos cosas muy distintas para quien lo usa: una te mueve adentro, la otra
   te abre otra pestaña y te deja la prescripción a medio cargar atrás. La flecha
   lo dice antes de tocar.

   Pasa por un componente y no por una clase de CSS a propósito: así nadie puede
   poner un enlace externo sin flecha, y el aviso para lector de pantalla viaja
   con ella. La flecha es visual; sola dejaría afuera a quien no la ve. */
import { ENLACE_EXTERNO } from '../config/espinal';
import type { Clave, Variables } from '../i18n/index';
import { Externo } from './iconos';
import type { ComponentChildren } from 'preact';

type T = (c: Clave, v?: Variables) => string;

export function Afuera({
  href,
  t,
  children,
  clase,
  secundario,
  etiqueta,
}: {
  href: string;
  t: T;
  children: ComponentChildren;
  clase?: string;
  secundario?: boolean;
  etiqueta?: string;
}) {
  /* Con `aria-label` el lector de pantalla IGNORA el contenido del enlace, así
     que el `.solo-lectores` de adentro no se leería nunca: el aviso tiene que ir
     dentro de la etiqueta misma. Por eso son dos caminos y no uno. */
  const nota = t('saleAfuera');
  return (
    <a href={href} {...ENLACE_EXTERNO} {...(clase ? { class: clase } : {})}
      {...(secundario ? { 'data-secundario': true } : {})}
      {...(etiqueta ? { 'aria-label': `${etiqueta} (${nota})` } : {})}>
      {children}
      <Externo class="flecha-salida" />
      {etiqueta ? null : <span class="solo-lectores"> ({nota})</span>}
    </a>
  );
}
