/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* «¿No está tu monitor, o ya lo probaste?»: el botón que escribe el mail.

   Va en dos lugares a propósito (pedido de Gon, 09-12-2026):

   - **Adentro de «Mi equipo no está en la lista»**, en el paso 1, que es el momento
     exacto en que alguien descubre que su monitor no está. Ahí el mail sale con los
     datos del equipo que la persona ya escribió en esa misma pantalla.
   - **En la portada**, después del bloque de instalar, para el que vuelve con algo
     que contar y para el que entró a revisar un archivo y nunca llega al paso 7.

   El texto es el mismo en los dos lugares: una pregunta sirve para las dos cosas, y
   dos textos parecidos obligan a mantener dos. `clase` es lo único que cambia,
   porque en el paso 1 esto ya vive adentro de una tarjeta y anidar dos deja un borde
   dentro de otro.

   El mail lo arma `profiles/pedido.ts`, que es donde está la prueba: qué viaja y
   qué no es lo que importa acá, y eso no se prueba mirando un componente. */

import { pedidoComoMailto, type Pedido } from '../profiles/pedido';
import { NOMBRE, VERSION } from '../config/app';
import type { DatosDeclarados } from '../profiles/desde-archivo';
import type { Clave, Variables } from '../i18n/index';

type T = (clave: Clave, vars?: Variables) => string;

export function PedirEquipo({
  t,
  declarado = null,
  clase = 'tarjeta',
}: {
  t: T;
  /** Lo declarado en el paso 1, si lo hay. Sin esto el mail va en blanco. */
  declarado?: DatosDeclarados | null;
  clase?: string;
}) {
  const pedido: Pedido = { declarado, app: { nombre: NOMBRE, version: VERSION } };
  return (
    <section class={clase}>
      <h3>{t('ped.t')}</h3>
      <p>{t('ped.d')}</p>
      <div class="fila">
        {/* Secundario, como el de «¿te funcionó?» del paso 7: escribirnos es un
            favor que nos hace, no lo que vino a hacer (D-159). */}
        <a class="boton" data-secundario href={pedidoComoMailto(pedido, t)}>
          {t('ped.cta')}
        </a>
      </div>
      <p class="apoyo">{t('ped.queViaja')}</p>
    </section>
  );
}
