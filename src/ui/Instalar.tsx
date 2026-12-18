/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* «Instalala y usala sin internet».

   Es lo que más cambia el uso de esta herramienta: al lado de la máquina, en el
   lote, casi nunca hay señal. La app ya funciona sin conexión desde M7 —tiene
   manifiesto y service worker propios— pero nada se lo decía a nadie, y una
   capacidad que no se cuenta es una capacidad que no existe.

   **Un botón y un texto, no uno u otro.** Los navegadores basados en Chromium
   avisan con `beforeinstallprompt` que la app se puede instalar, y ahí el botón
   abre el diálogo del sistema: un toque, sin explicar nada. Safari en iPhone no
   tiene esa interfaz, así que para ese caso hace falta la frase con los dos pasos.
   Por eso el texto está siempre y el botón solo cuando el navegador lo ofrece: un
   botón que no hace nada sería peor que no tenerlo.

   Si ya está instalada, el bloque entero no se muestra: adentro de la app
   instalada, decirle a alguien que la instale es ruido. */

import { useEffect, useState } from 'preact/hooks';
import type { Clave } from '../i18n/index';

/** El evento no está en los tipos del navegador: lo define el estándar de apps
    instalables, que no todos los navegadores implementan. */
type EventoDeInstalacion = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

/** ¿La página ya se está viendo como app instalada? */
function yaInstalada(): boolean {
  try {
    if (window.matchMedia('(display-mode: standalone)').matches) return true;
    /* Safari en iPhone no implementa `display-mode` y usa esto, que tampoco está
       en los tipos. */
    return (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

export function Instalar({ t }: { t: (clave: Clave) => string }) {
  const [pedido, setPedido] = useState<EventoDeInstalacion | null>(null);
  const [instalada, setInstalada] = useState(yaInstalada);

  useEffect(() => {
    const puedeInstalarse = (e: Event) => {
      /* Sin esto, Chrome muestra su propio aviso donde quiere. Prevenirlo deja
         el ofrecimiento donde lo pusimos, al lado de la explicación. */
      e.preventDefault();
      setPedido(e as EventoDeInstalacion);
    };
    const seInstalo = () => {
      setInstalada(true);
      setPedido(null);
    };
    window.addEventListener('beforeinstallprompt', puedeInstalarse);
    window.addEventListener('appinstalled', seInstalo);
    return () => {
      window.removeEventListener('beforeinstallprompt', puedeInstalarse);
      window.removeEventListener('appinstalled', seInstalo);
    };
  }, []);

  if (instalada) return null;

  const instalar = async () => {
    if (!pedido) return;
    await pedido.prompt();
    /* El diálogo se puede usar una sola vez: si lo rechaza, el botón se va y
       queda el texto, que explica cómo hacerlo a mano. */
    setPedido(null);
  };

  return (
    <section class="instalar">
      <h2>{t('instT')}</h2>
      <p>{t('instD')}</p>
      {pedido ? (
        <div class="fila">
          <button type="button" onClick={() => void instalar()}>
            {t('instCta')}
          </button>
        </div>
      ) : null}
      {/* Con botón, los pasos a mano son la alternativa y van en letra chica. Sin
          botón son LA instrucción, y dejarlos en gris hace que la sección
          prometa instalar y no ofrezca nada (Gon, 17-12-2026). */}
      <p class={pedido ? 'apoyo' : ''}>{t('instComo')}</p>
    </section>
  );
}
