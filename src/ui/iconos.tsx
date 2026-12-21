/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Iconos en linea. El color nunca va solo (regla 9 del proyecto): cada banda y
   cada sello lleva icono y texto. Sin libreria externa. */
import type { SVGAttributes } from 'preact';

type Props = SVGAttributes<SVGSVGElement>;

/* width y height van como ATRIBUTOS, no solo como CSS. Un <svg> con viewBox y sin
   atributos de tamano no tiene tamano intrinseco: Chrome lo trata como 300x150 y
   Firefox lo deja crecer hasta llenar el contenedor flexible, que es por que los
   iconos de las bandas se veian gigantes en Firefox. Con los atributos puestos,
   cualquier regla de CSS posterior los sobrescribe igual. */
const base = (d: string) => (p: Props) =>
  (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
      stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true" {...p}>
      <path d={d} />
    </svg>
  );

/** Bloquea: octogono de alto */
export const Bloquea = base('M5.2 1.5h5.6l3.7 3.7v5.6l-3.7 3.7H5.2L1.5 10.8V5.2zM8 5v4M8 11.2v.3');
/** Advierte: triangulo */
export const Advierte = base('M8 1.8 15 14H1zM8 6v3.5M8 11.6v.3');
/** Informa: circulo con i */
export const Informa = base('M8 14.5A6.5 6.5 0 1 0 8 1.5a6.5 6.5 0 0 0 0 13M8 7.3V11M8 4.8v.3');
/** Listo: tilde en circulo */
export const Listo = base('M8 14.5A6.5 6.5 0 1 0 8 1.5a6.5 6.5 0 0 0 0 13M5 8.2 7.2 10.5 11 6');

/** Externo: flecha en diagonal, para el enlace que te saca de la app (D-240).

    No es un ícono de severidad: no dice si algo está bien o mal, dice a dónde va
    el dedo. Por eso va chico y pegado al texto del enlace, no al principio como
    los otros. El tamaño final lo pone `.flecha-salida` en el CSS; los atributos
    de 16 están igual porque sin ellos Firefox lo deja crecer (ver arriba). */
export const Externo = base('M4.8 11.2 11.2 4.8M6.6 4.8H11.2V9.4');

/* Los sellos de verificación no llevan ícono (D-31): se leen por texto y color.
   Por eso acá los de severidad son cuatro y el de salida va aparte. */
