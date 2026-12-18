/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
import { Banda } from '../../ui/Banda';
import { Pasadas } from '../../ui/Pasadas';
import { Instalar } from '../../ui/Instalar';
import { cargarEjemplo, sinElEjemplo } from '../cargar';
import { BloqueEspinal } from '../../ui/Espinal';
import { PedirEquipo } from '../../ui/PedirEquipo';
import type { Props } from './tipos';

export function Inicio({ e, set, t, ir, abrirGuia }: Props) {
  /* «Probar con un ejemplo» carga el lote de muestra y lleva al paso 2 con el
     archivo ya leído. Antes llevaba a la pantalla de cargar y había que apretar
     «usar el lote de ejemplo» otra vez: dos clics para lo mismo (D-161).

     Se lee por el mismo camino que un archivo de la persona, así que el ejemplo
     muestra lo que de verdad va a pasar y no una versión preparada. */
  const conElEjemplo = () => {
    void cargarEjemplo(e, set);
    ir('archivo');
  };

  /* Los dos caminos de trabajo arrancan sin el lote de muestra. El que lo probo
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

      {/* Arriba de los tres caminos a propósito: Gon pidió que el aviso de la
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
          <button type="button" class="tarjeta" onClick={aTrabajar}>
            <h3>{t('p1t')}</h3>
            <p>{t('p1d')}</p>
          </button>
          <button type="button" class="tarjeta" onClick={aTrabajar}>
            <h3>{t('p2t')}</h3>
            <p>{t('p2d')}</p>
          </button>
          <button type="button" class="tarjeta" onClick={conElEjemplo}>
            <h3>{t('p3t')}</h3>
            <p>{t('p3d')}</p>
          </button>
        </div>
      </section>

      {/* Después de las tres tarjetas: primero se entiende qué hace, y recién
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
