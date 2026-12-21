/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Datos de Espinal en un solo archivo (docs/03, seccion 3), no repartidos
   por los componentes. Los pendientes son de Gon. */

import logo from '../../assets/espinal/logo.webp';
import logoMpColor from '../../assets/mercadopago/MP_RGB_HANDSHAKE_color_horizontal.svg';
import logoMpPluma from '../../assets/mercadopago/MP_RGB_HANDSHAKE_pluma_horizontal.svg';

export const ESPINAL = {
  /* El logo es el circular de «espinal · territorio en datos» (P-10). Sirve para
     los dos temas: el circulo trae su propio fondo claro. Vite lo emite como
     archivo aparte con huella en el nombre, asi que no engorda el paquete. */
  logo,
  logoOscuro: logo,

  instagram: 'https://www.instagram.com/espinal.relevamientos/',

  /** Dominio propio, ya pago (P-11). */
  sitio: 'https://espinal.com.ar',

  /* El mail y el WhatsApp volvieron el 09-12-2026 (D-189), y vuelven como decía
     D-169 que tenían que volver: «el día que una pantalla los necesite, vuelven en
     una línea y con su uso». Esa pantalla es Aportes, que ahora muestra cómo
     hablar con Espinal. Antes estaban acá sin que nada los mostrara y viajaban
     igual en el paquete, que es lo que D-169 sacó.

     Son los mismos cuatro datos que publica la portada de espinal.com.ar, con los
     mismos valores. No hay ninguno que el sitio no muestre ya. */

  /** WhatsApp de Espinal. El `wa.me` está declarado en
      `scripts/origenes-permitidos.json`: es un enlace que abre la persona, no un
      pedido que hace la app. */
  whatsapp: 'https://wa.me/5492612445218',

  /** El mismo número, escrito como se lee. Va a la vista; el `wa.me` va en el
      `href`. */
  telefono: '+54 9 261 244-5218',

  /** Dirección de contacto de Espinal, no una personal: el código es público y
      esto queda a la vista de cualquiera que lo lea. Es la misma que recibe los
      reportes del paso 7, así que se define una sola vez (ver abajo). */
  mail: 'contacto@espinal.com.ar',

  /** Dónde está el código, público (D-168).

      No es un enlace de cortesía: la AGPL-3.0 dice que quien usa el programa por
      red tiene que poder conseguir el código, y la app lo ofrece desde el pie, que
      está en todas las pantallas. Mientras sea `null` el enlace no aparece, y
      **hasta que esté no se publica en espinal.com.ar** (P-67).

      Sin `.git` al final: es el enlace que abre una persona, no el que clona git. */
  codigoFuente: 'https://github.com/GonzinGonzon/ConversorVRA' as string | null,
} as const;

/** A dónde va el reporte de «¿te funcionó?» del paso 7 (D-145, y D-170 por la
    dirección). Es un `mailto:`: abre el cliente de correo de la persona con el
    texto escrito y lo manda ella. La app no envía nada por su cuenta (regla 1).

    Sale de `ESPINAL.mail` y no está escrita de nuevo: desde que el bloque de
    contacto muestra la misma dirección, tenerla en dos lugares es tener dos
    lugares donde se puede desincronizar. */
export const CORREO_DE_REPORTES = ESPINAL.mail;

/** Un monto sugerido con SU enlace. El enlace lo crea Gon en Mercado Pago: la app
    no arma URLs de pago agregándole parámetros a otra, que es como se inventa un
    cobro que después no coincide. Sin enlace, el monto no se muestra. */
export type MontoSugerido = { monto: number; url: string };

export type CanalDeAporte = {
  /** Enlace de monto abierto: la persona pone cuánto. `null` = no hay. */
  abierto: string | null;
  /** Montos sugeridos, cada uno con su enlace. Vacío = no se muestran montos. */
  montos: readonly MontoSugerido[];
};

export const APORTES = {
  /** Los enlaces de Mercado Pago. Un solo canal: se aporta una vez.

      **No hay aporte mensual y no va a haberlo** (D-184, cierra P-58; D-186 sacó
      el andamiaje). Antes esto tenía dos canales, `unaVez` y `mensual`, y el
      mensual vacío. Gon decidió el 09-12-2026 que la suscripción no va, así que
      el canal vacío se fue y con él el selector de frecuencia, la lista de «qué
      recibís si aportás todos los meses» y 11 claves de texto por idioma. Si
      algún día vuelve, vuelve con su decisión y su código: es menos trabajo que
      dejar once textos que nadie lee esperando por las dudas.

      Los montos los define Gon y cada uno necesita su propio enlace creado en
      Mercado Pago. Con la lista vacía, la pantalla muestra solo el botón de monto
      abierto: no se inventa ningún monto ni ninguna URL. */
  mercadoPago: {
    /* Monto libre, que pasó Gon el 01-12-2026 (D-148). */
    abierto: 'https://link.mercadopago.com.ar/gonzaloamieva',
    /* Los cuatro montos que creó Gon en Mercado Pago el 07-12-2026 (D-166).
       Cada uno es un enlace propio: la app no arma URLs de pago. Van de menor a
       mayor y así se muestran. El host es `mpago.la`, el acortador de Mercado
       Pago, y está declarado en `scripts/origenes-permitidos.json`. */
    montos: [
      { monto: 5000, url: 'https://mpago.la/1mYSPf1' },
      { monto: 10000, url: 'https://mpago.la/2hcJVgj' },
      { monto: 20000, url: 'https://mpago.la/1QXst3B' },
      { monto: 50000, url: 'https://mpago.la/1dhRajH' },
    ],
  } as CanalDeAporte,

  /** El logo de Mercado Pago para el botón de aporte (D-185, cierra P-66).

      Los dos archivos son del kit oficial que bajó Gon el 09-12-2026 y están sin
      editar, byte por byte: la hoja «LEER ANTES DE USAR» del kit dice «NO DEBE
      EDITARSE SU CONTENIDO», así que no se optimizan, no se recortan y no se les
      cambia un color. Son los de la carpeta «Uso digital - RGB», que es la que el
      propio kit indica para páginas web.

      Van como archivos propios y nunca desde el CDN de Mercado Pago: un `<img>` a
      un tercero es un pedido de red en tiempo de ejecución, y la regla 2 no lo
      permite. Tampoco se dibuja una imitación: es marca registrada, y en un botón
      de pago una imitación es peor que no tener logo.

      Son dos porque el botón primario invierte el fondo de la página: negro en el
      tema claro, casi blanco en el oscuro. El `pluma` es todo blanco y el `color`
      lleva el nombre en azul marino, así que cada uno sirve en un tema y desaparece
      en el otro. Cuál se muestra lo decide el CSS (`.logo-pago-*` en `base.css`).

      El logo es de Mercado Pago, no de este proyecto: la AGPL-3.0 del código no lo
      cubre. Está acá para nombrar un medio de pago, que es para lo que el kit se
      publica. */
  logoMercadoPago: { color: logoMpColor as string, pluma: logoMpPluma as string },

  /** Alias para transferir, desde cualquier banco o billetera de Argentina.
      Se copia con `navigator.clipboard`, que no sale a la red. Van el alias y el
      titular, nada más: el CBU y el CVU no se muestran. */
  alias: 'gonamieva.pp' as string | null,
  titular: 'GONZALO MARTIN AMIEVA GARCIA',

  /* El canal del exterior ya no necesita dar de alta ninguna cuenta: es el correo,
     y Gon arma un enlace de solicitud por persona (D-242). Por eso se fue de aca
     `githubSponsors`, que era el TODO de P-09 y estuvo en null todo el tiempo
     dejando la seccion diciendo que no habia canal. */
} as const;

/** Atributos obligatorios de todo enlace externo (docs/03, seccion 3). */
export const ENLACE_EXTERNO = {
  target: '_blank',
  rel: 'noopener noreferrer',
} as const;
