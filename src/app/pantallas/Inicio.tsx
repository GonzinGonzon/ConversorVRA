/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
import { Banda } from '../../ui/Banda';
import { Pasadas } from '../../ui/Pasadas';
import { Instalar } from '../../ui/Instalar';
import { PANTALLA_TRAS_EJEMPLO, cargarEjemplo, sinElEjemplo } from '../cargar';
import { BloqueEspinal } from '../../ui/Espinal';
import { PedirEquipo } from '../../ui/PedirEquipo';
import type { Props } from './tipos';

export function Inicio({ e, set, t, ir, abrirGuia }: Props) {
  /* «Probar con un ejemplo» carga el lote de muestra y lleva al paso 1 con el
     archivo ya leído: la única decisión que queda es el equipo, y de ahí en
     adelante el recorrido va siempre para adelante. Dónde aterriza lo dice
     `PANTALLA_TRAS_EJEMPLO`, que explica por qué no es el paso 2.

     Se lee por el mismo camino que un archivo de la persona, así que el ejemplo
     muestra lo que de verdad va a pasar y no una versión preparada (D-161). */
  const conElEjemplo = () => {
    void cargarEjemplo(e, set);
    ir(PANTALLA_TRAS_EJEMPLO);
  };

  /* El camino de trabajo arranca sin el lote de muestra. El que lo probo
     primero y despues entra a revisar un archivo suyo llegaba al paso 2 con el
     ejemplo ya cargado y los numeros del ejemplo en el paso 3: parecia su archivo
     (Gon, 17-12-2026). Un archivo de la persona no se toca. */
  const aTrabajar = () => {
    set(sinElEjemplo(e));
    ir('equipo');
  };

  return (
    <>
      <section class="portada">
        <div>
          <h1>{t('homeTitle')}</h1>
          <p>{t('homeLead')}</p>
          <p class="apoyo">{t('privacy')}</p>
        </div>
        <Pasadas total={7} actual={0} rotulo={t('heroAlt')} />
      </section>

      {/* Arriba de los caminos a propósito: Gon pidió que el aviso de la
          guía esté remarcado en la parte principal (17-12-2026). Va antes de
          elegir camino porque la guía es lo que explica cómo leer los avisos
          que van a aparecer después, y el que arranca sin leerla llega al paso
          4 sin saber qué hacer con lo que encontró. */}
      <section aria-label={t('guide')} class="banda-inicio">
        <Banda sev="informa" rotulo={t('homeGuiaT')}>
          <p>{t('homeGuiaD')}</p>
          <p>
            <button type="button" class="boton-guia" onClick={abrirGuia}>
              {t('homeGuiaA')}
            </button>
          </p>
        </Banda>
      </section>

      <section aria-label={t('home')}>
        <div class="caminos">
          {/* Una sola puerta de trabajo. Eran dos —«convertir lo mío» y
              «revisar lo que me mandaron»— y las dos llamaban a `aTrabajar()`:
              la app ofrecía una elección que no existía, y la segunda prometía
              auditar sin equipo, que es algo que no hace (23-12-2026).

              No se partieron en dos caminos de verdad porque el que recibe un
              archivo igual tiene que decir con qué lo va a aplicar: sin perfil,
              seis de las diez revisiones que lo miran no corren. No son dos
              trabajos, es el mismo con dos motivos, y el texto los nombra. */}
          <button type="button" class="tarjeta" onClick={aTrabajar}>
            <h3>{t('p1t')}</h3>
            <p>{t('p1d')}</p>
          </button>
          <button type="button" class="tarjeta" onClick={conElEjemplo}>
            <h3>{t('p3t')}</h3>
            <p>{t('p3d')}</p>
          </button>
        </div>
      </section>

      {/* Después de las tarjetas: primero se entiende qué hace, y recién
          ahí tiene sentido ofrecerla para llevar al lote (D-173). */}
      <Instalar t={t} />

      {/* El que entró a revisar un archivo que le mandaron nunca llega al paso 7,
          donde está el «¿te funcionó?». Acá lo encuentra, y también el que vuelve
          con un monitor que no está en la lista. */}
      <PedirEquipo t={t} />

      <BloqueEspinal t={t} />
    </>
  );
}
