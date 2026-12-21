/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Bloque de Espinal. Los datos salen de un solo archivo (src/config/espinal.ts).

   El logo va como imagen desde que está el archivo (P-10). Si alguna vez no
   estuviera, el rótulo de texto con el lema sigue funcionando: no se inventa ni se
   redibuja un logo. */
import { ESPINAL } from '../config/espinal';
import { Afuera } from './Afuera';
import type { Clave, Variables } from '../i18n/index';

type T = (c: Clave, v?: Variables) => string;

export function RotuloEspinal({ t }: { t: T }) {
  if (!ESPINAL.logo) {
    return (
      <span class="espinal-rotulo" aria-label={t('esp.logoAlt')}>
        <strong>Espinal</strong>
        <span>{t('cr2')}</span>
      </span>
    );
  }
  /* Sin repetir el lema al lado: ya lo dice el logo. Es la misma regla que usan
     las láminas de Espinal. */
  return (
    <span class="espinal-rotulo">
      <img src={ESPINAL.logo} alt={t('esp.logoAlt')} width="56" height="56" />
    </span>
  );
}

/** Bloque grande de la portada: dos servicios y los enlaces. */
export function BloqueEspinal({ t }: { t: T }) {
  return (
    <section class="espinal" aria-labelledby="espinal-t">
      <h2 id="espinal-t">
        <RotuloEspinal t={t} />
      </h2>
      <div class="espinal-cuerpo">
        <h3>{t('espT')}</h3>
        <div class="espinal-servicios">
          <div>
            <strong>{t('esp.home.s1.t')}</strong>
            <p>{t('esp.home.s1.d')}</p>
          </div>
          <div>
            <strong>{t('esp.home.s2.t')}</strong>
            <p>{t('esp.home.s2.d')}</p>
          </div>
        </div>
        <p class="apoyo">{t('espD')}</p>
        <div class="fila">
          {/* Secundario: es una oferta de Espinal, no la acción de la pantalla
              (D-159). En la portada el bloque negro era lo más pesado de la
              página, y lo más importante son las tres tarjetas de entrada. */}
          <Afuera clase="boton" secundario href={ESPINAL.sitio} t={t}>
            {t('espCta')}
          </Afuera>
          <Afuera href={ESPINAL.sitio} t={t}>
            {t('esp.cta.web')}
          </Afuera>
          <Afuera href={ESPINAL.instagram} t={t}>
            {t('esp.cta.ig')}
          </Afuera>
        </div>
      </div>
    </section>
  );
}

/** Pie: "Una herramienta de Espinal" + lema. */
export function PieEspinal({ t }: { t: T }) {
  return (
    <p class="apoyo">
      <Afuera href={ESPINAL.sitio} t={t}>
        {t('cr1')}
      </Afuera>{' '}
      · {t('cr2')}
      {/* El código, en el pie de todas las pantallas. La AGPL-3.0 pide que quien
          usa el programa por red pueda conseguirlo, y un enlace enterrado en los
          términos no es ofrecerlo (D-168). Sin dirección no se muestra nada: no
          se promete un repositorio que todavía no existe. */}
      {ESPINAL.codigoFuente ? (
        <>
          {' '}
          ·{' '}
          <Afuera href={ESPINAL.codigoFuente} t={t}>
            {t('crCodigo')}
          </Afuera>
        </>
      ) : null}
    </p>
  );
}
