/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
import { render } from 'preact';
/* Una sola hoja de entrada: base.css importa tokens, sellos y tipografias. */
import './ui/base.css';
import { App } from './app/App';

const raiz = document.getElementById('app');
if (!raiz) throw new Error('falta el contenedor #app en index.html');
render(<App />, raiz);

/* El service worker guarda la app en el dispositivo para que abra sin conexion,
   que es donde se usa: en el campo, al lado de la maquina. Guarda la APP, no los
   archivos de nadie: no hay servidor al que mandar nada (regla 1 del proyecto).

   Solo en el build: en desarrollo molestaria sirviendo codigo viejo. */
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {
      /* Sin service worker la app funciona igual: lo unico que se pierde es poder
         abrirla sin conexion. No es un error que haya que mostrar. */
    });
  });
}
