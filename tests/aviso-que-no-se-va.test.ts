/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El cartel que no se iba, y el aviso de version que no saltaba (D-218).

   Gon, 17-12-2026: «cuando a un cartel de carga se le suma otro, el anterior no se
   desaparece» y «tenía la versión previa en android y no me saltó nada, tuve que
   desinstalar y volver a instalar».

   Las dos son la misma clase de error: una suscripcion que llega tarde o una
   limpieza que corre cuando no debe. Lo que se fija aca es el service worker,
   porque el cartel se verifico en el navegador (aparecia a los 4 s y a los 12
   seguia; ahora se va a los 5). */

import { describe, expect, it, vi } from 'vitest';
import { vigilarActualizacion } from '../src/app/actualizacion';

/** Un service worker de mentira, al que se le puede cambiar el estado a mano. */
function swFalso(state: string) {
  const oyentes: (() => void)[] = [];
  const sw = {
    state,
    addEventListener: (_: string, f: () => void) => oyentes.push(f),
  };
  return {
    sw: sw as unknown as ServiceWorker,
    /** Cambia el estado y dispara `statechange`, como hace el navegador. */
    pasarA: (nuevo: string) => {
      sw.state = nuevo;
      oyentes.forEach((f) => f());
    },
  };
}

function montar(registro: Partial<ServiceWorkerRegistration>) {
  const r = { waiting: null, installing: null, addEventListener: () => {}, ...registro };
  vi.stubGlobal('navigator', {
    serviceWorker: {
      ready: Promise.resolve(r),
      controller: {},
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  });
  return r;
}

describe('avisar que hay version nueva', () => {
  it('avisa si ya hay una esperando', async () => {
    montar({ waiting: {} as ServiceWorker });
    const avisado = vi.fn();
    vigilarActualizacion(avisado);
    await new Promise((r) => setTimeout(r, 0));
    expect(avisado).toHaveBeenCalledWith(true);
  });

  /* **La que se nos escapaba.** El navegador revisa el `sw.js` al abrir la app,
     antes de que corra este codigo: para cuando nos suscribimos, `updatefound` ya
     salto y la version nueva todavia se esta instalando, asi que `waiting` esta
     vacio. Antes no la veia nadie y el aviso no aparecia nunca. */
  it('avisa si hay una instalandose cuando nos suscribimos', async () => {
    const { sw, pasarA } = swFalso('installing');
    montar({ installing: sw });
    const avisado = vi.fn();
    vigilarActualizacion(avisado);
    await new Promise((r) => setTimeout(r, 0));
    expect(avisado).not.toHaveBeenCalled();
    /* termina de instalarse: ahi si */
    pasarA('installed');
    expect(avisado).toHaveBeenCalledWith(true);
  });

  it('y si ya termino de instalarse justo antes, avisa al toque', async () => {
    const { sw } = swFalso('installed');
    montar({ installing: sw });
    const avisado = vi.fn();
    vigilarActualizacion(avisado);
    await new Promise((r) => setTimeout(r, 0));
    expect(avisado).toHaveBeenCalledWith(true);
  });

  it('sin nada nuevo no avisa', async () => {
    montar({});
    const avisado = vi.fn();
    vigilarActualizacion(avisado);
    await new Promise((r) => setTimeout(r, 0));
    expect(avisado).not.toHaveBeenCalled();
  });
});
