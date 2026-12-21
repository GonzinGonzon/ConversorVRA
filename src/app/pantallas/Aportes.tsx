/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Página de aportes.

   La estructura es la de una donación: se elige cuánto y hay un solo botón. No una
   tarjeta por método de pago, que obligaba a elegir la plataforma antes de decidir
   el aporte.

   Hubo un paso más arriba —cada cuánto, una vez o todos los meses— y se fue entero
   el 09-12-2026: Gon decidió que no hay suscripción (D-184) y el andamiaje se sacó
   en vez de dejarlo esperando (D-186).

   El orden de los dos grupos depende del idioma: es-AR muestra Argentina primero;
   en y pt-BR muestran el exterior primero, porque Mercado Pago cobra en pesos
   (docs/02, «Aportes»).

   Lo que NO hay acá, a propósito (pedido de Gon, 02-12-2026): casillas tildadas por
   defecto, «cubrir la comisión», suscripción a novedades, metas ni contadores. Y
   ningún botón deshabilitado: una opción sin enlace no se muestra, en vez de
   mostrarse rota.

   Los enlaces son vínculos comunes a las páginas que aloja cada plataforma: sin
   widgets ni scripts de terceros (regla 2 del proyecto). */

import { useState } from 'preact/hooks';
import { moneda } from '../../i18n/formato';
import { APORTES, ESPINAL } from '../../config/espinal';
import { Afuera } from '../../ui/Afuera';
import { Contacto } from '../../ui/Contacto';
import type { Props } from './tipos';

/** El alias, con un botón para copiarlo.

    `navigator.clipboard` no sale a la red. Si el navegador lo niega —pasa sin
    HTTPS o sin permiso— el alias queda igual a la vista y seleccionable, que es
    como se copiaba antes de que existiera la API. El aviso va en una región
    `aria-live` para que un lector de pantalla lo anuncie. */
function Alias({ t }: { t: Props['t'] }) {
  const [copiado, setCopiado] = useState<'si' | 'no' | null>(null);
  const alias = APORTES.alias;
  if (!alias) return null;

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(alias);
      setCopiado('si');
    } catch {
      /* El navegador puede negar el portapapeles. No se finge que copió: se dice
         que hay que copiarlo a mano, que el alias está ahí arriba. */
      setCopiado('no');
    }
  };

  return (
    <section class="tarjeta aporte">
      <h3>{t('uAliasT')}</h3>
      <p>{t('uAliasD')}</p>
      <table class="datos">
        <tbody>
          <tr>
            <th scope="row">{t('uAliasLab')}</th>
            <td>
              <code>{alias}</code>
            </td>
          </tr>
          <tr>
            <th scope="row">{t('uTitularLab')}</th>
            <td>{APORTES.titular}</td>
          </tr>
        </tbody>
      </table>
      <div class="fila">
        <button type="button" onClick={() => void copiar()}>
          {t('uAliasCta')}
        </button>
      </div>
      <p class="apoyo" role="status" aria-live="polite">
        {copiado === null ? '' : copiado === 'si' ? t('uAliasOk') : t('uAliasNo')}
      </p>
    </section>
  );
}

/** El selector: cuánto, y un botón.

    Cada monto es un enlace distinto de Mercado Pago, y los enlaces los da Gon. Un
    monto sin enlace no se muestra: la app no arma una URL de pago inventando
    parámetros. */
function Selector({ t, idioma }: { t: Props['t']; idioma: Props['idioma'] }) {
  /** `null` = «Otro monto», que va al enlace de monto abierto. */
  const [monto, setMonto] = useState<number | null>(null);

  const canal = APORTES.mercadoPago;
  const elegido = monto === null ? null : (canal.montos.find((m) => m.monto === monto) ?? null);
  const destino = elegido ? elegido.url : canal.abierto;

  return (
    <section class="tarjeta aporte">
      <h3>{t('uMpLinkT')}</h3>
      <p>{t('uMpLinkD')}</p>

      {canal.montos.length > 0 ? (
        <fieldset class="grupo">
          <legend>{t('uMontoT')}</legend>
          <div class="fila montos">
            {canal.montos.map((m) => (
              <button
                key={m.monto}
                type="button"
                aria-pressed={monto === m.monto}
                onClick={() => setMonto(m.monto)}
              >
                {moneda(m.monto, idioma)}
              </button>
            ))}
            {canal.abierto ? (
              <button type="button" aria-pressed={monto === null} onClick={() => setMonto(null)}>
                {t('uOtro')}
              </button>
            ) : null}
          </div>
        </fieldset>
      ) : null}

      {destino ? (
        <div class="fila">
          <Afuera clase="boton" href={destino} etiqueta={t('uMpLinkAria')} t={t}>
            {/* A la vista el nombre aparece una sola vez y lo pone el logo: el
                texto es «Aportar con» y ahí termina (pedido de Gon, 09-12-2026). El
                logo va después del texto porque las tres frases terminan nombrando
                a Mercado Pago.

                Para quien escucha, el nombre lo pone el `aria-label` con la frase
                entera, y las dos imágenes van con `alt` vacío. Se podría haber
                confiado en el `alt` de la visible, pero acá hay dos imágenes y una
                la esconde el CSS: eso deja el anuncio dependiendo de cómo cada
                lector trate un `display: none`, y en un botón de pago el nombre no
                puede quedar sujeto a eso. Con el `aria-label` se dice una vez,
                completo y en el idioma elegido, se muestre la imagen que se
                muestre. El texto visible es el principio de esa frase, así que
                quien maneja la voz puede decir «Aportar con» y funciona.

                Van los dos archivos porque este botón invierte el fondo de la
                página y cada uno sirve en un tema. Son archivos propios, nunca el
                CDN de Mercado Pago (regla 2). */}
            {t('uMpLinkCta')}
            <img
              class="logo-pago logo-pago-pluma"
              src={APORTES.logoMercadoPago.pluma}
              alt=""
              width="69"
              height="28"
            />
            <img
              class="logo-pago logo-pago-color"
              src={APORTES.logoMercadoPago.color}
              alt=""
              width="69"
              height="28"
            />
          </Afuera>
        </div>
      ) : null}
    </section>
  );
}

export function Aportes({ t, ir, e, idioma }: Props) {
  const argentina = (
    <div key="ar">
      <h2>{t('sup.ar.title')}</h2>
      <Selector t={t} idioma={idioma} />
      <Alias t={t} />
    </div>
  );

  const exterior = (
    <div key="ex">
      <h2>{t('sup.abroad.title')}</h2>
      {/* Ya no está atado a dar de alta una cuenta en una plataforma (era GitHub
          Sponsors, P-09, que nunca se dio de alta y dejaba la sección diciendo
          «todavía no hay canal»). El canal es el correo: Gon arma un enlace de
          solicitud por persona y con ese enlace se paga (decisión de Gon,
          21-12-2026). Por eso la sección ya no es condicional: el correo anda
          siempre, así que no hay caso «sin enlace» que esconder.

          No se nombra la plataforma del enlace a propósito: Gon pidió comunicar
          que se puede, no con qué. Nombrarla sería comprometer en la app una
          elección que no me pidió publicar. */}
      <section class="tarjeta aporte">
        <p>{t('sup.abroad.body')}</p>
        <p>{t('sup.abroad.medios')}</p>
        <ul class="medios">
          <li>{t('sup.abroad.m1')}</li>
          <li>{t('sup.abroad.m2')}</li>
          <li>{t('sup.abroad.m3')}</li>
          <li>{t('sup.abroad.m4')}</li>
          <li>{t('sup.abroad.m5')}</li>
        </ul>
        <div class="fila">
          {/* Sin flecha y sin `target`: un `mailto:` no abre una pestaña, abre el
              programa de correo. Mismo criterio que en Contacto. */}
          <a
            class="boton"
            href={`mailto:${ESPINAL.mail}?subject=${encodeURIComponent(t('sup.abroad.asunto'))}`}
          >
            {t('sup.abroad.cta')}
          </a>
        </div>
        <p class="apoyo">{t('uAbroad', { mail: ESPINAL.mail })}</p>
      </section>
    </div>
  );

  return (
    <>
      <div>
        <h1>{t('uTitle')}</h1>
        <p>{t('uLead')}</p>
      </div>

      <section>
        <h2>{t('uPaysT')}</h2>
        <ul>
          <li>{t('uPay1')}</li>
          <li>{t('uPay2')}</li>
          <li>{t('uPay3')}</li>
        </ul>
      </section>

      <h2>{t('uWayT')}</h2>
      {idioma === 'es-AR' ? [argentina, exterior] : [exterior, argentina]}

      <section>
        <h2>{t('uFreeT')}</h2>
        <ul>
          <li>{t('uFree1')}</li>
          <li>{t('uFree2')}</li>
        </ul>
      </section>

      {/* Cómo hablar con Espinal. Acá abajo y no en el pie porque esta pantalla
          es la que pide algo, y la de al lado dice «escribinos y lo resolvemos»
          sin dar por dónde (D-189). La línea que estaba suelta pasó a ser el
          cuerpo del bloque. */}
      <Contacto t={t} />

      <div class="fila">
        <button type="button" onClick={() => ir(e.volverA)}>
          {t('uBack')}
        </button>
      </div>
    </>
  );
}
