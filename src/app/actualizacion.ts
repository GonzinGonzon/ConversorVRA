/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Avisar que hay una version nueva, y aplicarla cuando la persona lo pida.

   Gon pregunto si la app instalada como webapp se actualiza (17-12-2026). Se
   actualizaba, pero mal: el service worker nuevo tomaba el control de una, borraba
   el cache viejo y dejaba a la pagina abierta corriendo codigo cuyos trozos ya no
   existian ni en el cache ni en el servidor. Medido: publicada una version nueva,
   el `index-*.js` de la anterior da 404. Quien estuviera pidiendo el informe en el
   lote se quedaba sin informe.

   Ahora el relevo lo decide la persona, como todo lo demas en esta app. El service
   worker nuevo baja la version y espera; esto avisa, y recien al apretar el boton
   le manda el mensaje y recarga.

   Si nunca aprieta el boton igual se actualiza: el que espera toma el control solo
   cuando no queda ninguna pestaña abierta, o sea la proxima vez que abre la app.

   Nada de esto es un pedido a la red de los que prohibe la regla 2: es el mismo
   origen y es la app pidiendose a si misma. */

import { guardarSesion } from './sesion';
import type { Estado } from './flujo';

/** Cada cuanto se vuelve a preguntar si hay version nueva, al volver a la app.
    Un minuto alcanza para no pedirlo dos veces por el mismo vistazo, y es mucho
    menos que lo que tarda alguien en terminar un trabajo. */
const ESPERA_ENTRE_CONSULTAS = 60_000;

type Aviso = (hay: boolean) => void;

let registro: ServiceWorkerRegistration | null = null;
let ultimaConsulta = 0;
let recargando = false;

/** ¿Hay una version esperando para entrar? */
const hayEspera = (r: ServiceWorkerRegistration): boolean => r.waiting !== null;

/** Sigue a una version que se esta instalando hasta que quede esperando, y ahi
    avisa. Mira el estado ANTES de suscribirse: puede haber terminado de instalarse
    entre que se la pidio y que se la mira, y entonces `statechange` no salta mas. */
function seguirHastaQueEspere(nueva: ServiceWorker, avisar: Aviso): void {
  const mirar = () => {
    if (nueva.state === 'installed' && navigator.serviceWorker.controller) avisar(true);
  };
  mirar();
  nueva.addEventListener('statechange', mirar);
}

/** Empieza a mirar si hay version nueva. Devuelve como dejar de mirar.

    `avisar` se llama con `true` apenas hay una esperando, y no se vuelve atras: una
    version que ya bajo no se des-baja. */
export function vigilarActualizacion(avisar: Aviso): () => void {
  if (!('serviceWorker' in navigator)) return () => {};

  /* Si el control cambia de manos es porque la persona apreto «Actualizar»: ahi se
     recarga, que es cuando se ve la version nueva. El candado evita el bucle de
     recargas que da `clients.claim()` en algunos navegadores. */
  const alCambiarElControl = () => {
    if (recargando) return;
    recargando = true;
    window.location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', alCambiarElControl);

  void navigator.serviceWorker.ready
    .then((r) => {
      registro = r;
      if (hayEspera(r)) avisar(true);
      /* **La que se nos escapaba** (D-218). Gon tenia la version anterior instalada
         en Android, abrio la app y no le salto nada: tuvo que desinstalar y volver
         a instalar.

         El navegador revisa el `sw.js` al abrir la app, ANTES de que cargue la
         pagina y mucho antes de que corra este codigo. Para cuando esto se
         suscribe, `updatefound` ya salto y no vuelve a saltar; y la version nueva
         todavia se esta instalando, asi que `waiting` esta vacio y `hayEspera`
         tampoco la ve. El aviso no aparecia nunca.

         Por eso ahora, al suscribirse, tambien se mira si hay una instalandose en
         ese momento y se la sigue hasta que quede esperando. */
      if (r.installing) seguirHastaQueEspere(r.installing, avisar);
      r.addEventListener('updatefound', () => {
        if (r.installing) seguirHastaQueEspere(r.installing, avisar);
      });
      void consultar();
    })
    .catch(() => {
      /* sin service worker no hay nada que vigilar: la app anda igual */
    });

  return () => {
    navigator.serviceWorker.removeEventListener('controllerchange', alCambiarElControl);
  };
}

/** Le pregunta al servidor si hay version nueva.

    Hace falta para la app instalada, que es justo lo que Gon pregunto: el navegador
    revisa solo al abrirla, y quien la deja abierta en el telefono durante dias no
    abre nada. Se consulta al volver a la app, con un minimo entre consultas. */
export async function consultar(): Promise<void> {
  if (!registro) return;
  const ahora = Date.now();
  if (ahora - ultimaConsulta < ESPERA_ENTRE_CONSULTAS) return;
  ultimaConsulta = ahora;
  try {
    await registro.update();
  } catch {
    /* sin red no se puede preguntar, y no es un error que haya que mostrar */
  }
}

/** Aplica la version que estaba esperando.

    Antes de ceder el control anota el proceso de la sesion: la recarga es un
    reinicio como el que hace el sistema al matar la app, asi que la persona vuelve
    con el equipo y los numeros donde estaban (`sesion.ts`). */
export function aplicarActualizacion(e: Estado): void {
  const esperando = registro?.waiting;
  if (!esperando) {
    window.location.reload();
    return;
  }
  guardarSesion(e);
  esperando.postMessage('TOMA_EL_CONTROL');
}
