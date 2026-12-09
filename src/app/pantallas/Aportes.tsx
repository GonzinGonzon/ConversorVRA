/* Página de aportes.

   La estructura es la de una donación: primero cada cuánto, después cuánto, y un
   solo botón. No una tarjeta por método de pago, que obligaba a elegir la
   plataforma antes de decidir el aporte.

   El orden de los dos grupos depende del idioma: es-AR muestra Argentina primero;
   en y pt-BR muestran el exterior primero, porque Mercado Pago cobra en pesos
   (docs/02, «Aportes»).

   Lo que NO hay acá, a propósito (pedido de Gon, 02-12-2026): casillas tildadas por
   defecto, «cubrir la comisión», suscripción a novedades, metas ni contadores. Y
   ningún botón deshabilitado: una opción sin enlace no se muestra, en vez de
   mostrarse rota.

   Los enlaces son vínculos comunes a las páginas que aloja cada plataforma: sin
   widgets ni scripts de terceros (regla 2 de CLAUDE.md). */

import { useState } from 'preact/hooks';
import { moneda } from '../../i18n/formato';
import { APORTES, ENLACE_EXTERNO, type Frecuencia } from '../../config/espinal';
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

/** El selector: cada cuánto, cuánto, y un botón.

    Cada combinación de frecuencia y monto es un enlace distinto de Mercado Pago, y
    los enlaces los da Gon. Una combinación sin enlace no se muestra: la app no
    arma una URL de pago inventando parámetros. */
function Selector({ t, idioma }: { t: Props['t']; idioma: Props['idioma'] }) {
  const [frecuencia, setFrecuencia] = useState<Frecuencia>('unaVez');
  /** `null` = «Otro monto», que va al enlace de monto abierto. */
  const [monto, setMonto] = useState<number | null>(null);

  const hayMensual = APORTES.mercadoPago.mensual.abierto !== null ||
    APORTES.mercadoPago.mensual.montos.length > 0;
  const canal = APORTES.mercadoPago[frecuencia];
  const elegido = monto === null ? null : canal.montos.find((m) => m.monto === monto) ?? null;
  const destino = elegido ? elegido.url : canal.abierto;

  /* Si eligió un monto por única vez y ese mismo monto existe como mensual, se
     ofrece en una línea. Sin modal y sin preseleccionarlo: es una oferta, no un
     cambio hecho a sus espaldas. */
  const mismoMensual =
    frecuencia === 'unaVez' && monto !== null
      ? (APORTES.mercadoPago.mensual.montos.find((m) => m.monto === monto) ?? null)
      : null;

  return (
    <section class="tarjeta aporte">
      <h3>{t('uMpLinkT')}</h3>
      <p>{t('uMpLinkD')}</p>

      {hayMensual ? (
        <fieldset class="grupo">
          <legend>{t('uFreqT')}</legend>
          {(['unaVez', 'mensual'] as const).map((f) => (
            <label key={f} class="opcion">
              <input
                type="radio"
                name="frecuencia"
                checked={frecuencia === f}
                onChange={() => setFrecuencia(f)}
              />
              <span>{t(f === 'unaVez' ? 'uFreqUna' : 'uFreqMes')}</span>
            </label>
          ))}
        </fieldset>
      ) : null}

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

      {mismoMensual ? (
        <p class="apoyo">
          {t('uMensualSug', { v: moneda(mismoMensual.monto, idioma) })}{' '}
          <button type="button" class="enlace" onClick={() => setFrecuencia('mensual')}>
            {t('uMensualPasar')}
          </button>
        </p>
      ) : null}

      {destino ? (
        <div class="fila">
          <a class="boton" href={destino} {...ENLACE_EXTERNO}>
            {/* Los dos logos van como archivos propios, nunca desde el CDN de
                Mercado Pago: un `<img>` a un tercero es un pedido de red en tiempo
                de ejecución (regla 2). Van los dos porque este botón invierte el
                fondo de la página y cada archivo sirve en un tema; cuál se ve lo
                decide el CSS. Son decorativos: el botón ya dice con qué se paga,
                así que van con `alt` vacío para que no se lea dos veces —y con dos
                imágenes, para que no se lea tres. */}
            <img
              class="logo-pago logo-pago-pluma"
              src={APORTES.logoMercadoPago.pluma}
              alt=""
              width="49"
              height="20"
            />
            <img
              class="logo-pago logo-pago-color"
              src={APORTES.logoMercadoPago.color}
              alt=""
              width="49"
              height="20"
            />
            {t('uMpLinkCta')}
          </a>
        </div>
      ) : null}
    </section>
  );
}

export function Aportes({ t, ir, e, idioma }: Props) {
  const hayMensual =
    APORTES.mercadoPago.mensual.abierto !== null || APORTES.mercadoPago.mensual.montos.length > 0;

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
      {APORTES.githubSponsors ? (
        <section class="tarjeta aporte">
          <p>{t('sup.abroad.body')}</p>
          <div class="fila">
            <a class="boton" href={APORTES.githubSponsors} {...ENLACE_EXTERNO}>
              {t('sup.abroad.cta')}
            </a>
          </div>
          <p class="apoyo">{t('uAbroad')}</p>
        </section>
      ) : (
        /* TODO(P-09): sin alta no hay enlace, y un botón gris no es una opción. */
        <p class="apoyo">{t('uAbroadSin')}</p>
      )}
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

      {/* Lo que se recibe aportando todos los meses solo se promete si hay una
          forma de aportar todos los meses. Mientras no la haya, la lista no está. */}
      {hayMensual ? (
        <section>
          <h2>{t('uGetT')}</h2>
          <ul>
            <li>{t('uGet1')}</li>
            <li>{t('uGet2')}</li>
            <li>{t('uGet3')}</li>
            <li>{t('uGet4')}</li>
            <li>{t('uGet5')}</li>
          </ul>
        </section>
      ) : null}

      <h2>{t('uWayT')}</h2>
      {idioma === 'es-AR' ? [argentina, exterior] : [exterior, argentina]}

      <section>
        <h2>{t('uFreeT')}</h2>
        <ul>
          <li>{t('uFree1')}</li>
          <li>{t('uFree2')}</li>
        </ul>
      </section>

      <p class="apoyo">{t('uEsp')}</p>

      <div class="fila">
        <button type="button" onClick={() => ir(e.volverA)}>
          {t('uBack')}
        </button>
      </div>
    </>
  );
}
