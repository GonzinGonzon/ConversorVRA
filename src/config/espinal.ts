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

  /* El mail de contacto y el WhatsApp de Espinal NO están acá (D-169).

     Estaban, sin que ninguna pantalla los mostrara, y aun así viajaban en el
     paquete: el objeto se exporta entero y el empaquetador no puede saber que esos
     dos campos no se leen nunca. O sea, un número de teléfono publicado en el
     JavaScript del sitio para nada.

     El día que una pantalla los necesite, vuelven en una línea y con su uso. Un
     dato de contacto se publica porque algo lo muestra, no por si acaso. Los de
     Espinal están en su sitio, que sí se enlaza. */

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

    Es la dirección de contacto de Espinal y no una personal: el código es público
    y esto queda a la vista de cualquiera que lo lea. */
export const CORREO_DE_REPORTES = 'contacto@espinal.com.ar';

/** Cada cuánto se aporta. Una por vez o todos los meses. */
export type Frecuencia = 'unaVez' | 'mensual';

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
  /** Los enlaces de Mercado Pago, por frecuencia.

      Los montos los define Gon y cada uno necesita su propio enlace creado en
      Mercado Pago (P-58). Mientras la lista esté vacía, la pantalla muestra solo el
      botón de monto abierto: no se inventa ningún monto ni ninguna URL.

      Si los planes mensuales terminan viviendo en otro host que
      `link.mercadopago.com.ar`, hay que declararlo en
      `scripts/origenes-permitidos.json` o `npm run red` va a fallar. */
  mercadoPago: {
    unaVez: {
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
    mensual: {
      /* No hay aporte mensual, y ya no es un pendiente: lo decidió Gon el
         09-12-2026 (D-184, cierra P-58). Queda en cero y la pantalla se acomoda
         sola, que es como estuvo siempre: sin enlace no se muestra el selector de
         frecuencia ni la lista de lo que se recibe aportando todos los meses. No se
         promete algo que no se puede hacer.

         El andamiaje de lo mensual sigue en pie a propósito: el día que Gon cree
         una suscripción, se llena esto y vuelve a aparecer sin tocar la pantalla. */
      abierto: null,
      montos: [],
    } as CanalDeAporte,
  },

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

  /** TODO(P-09): alta en GitHub Sponsors pendiente, y prueba de un aporte real.
      Gon sigue viendo cual tiene menos friccion para el exterior: Sponsors exige
      cuenta de GitHub. No se agrega ningun otro canal hasta que decida. */
  githubSponsors: null as string | null,
} as const;

/** Atributos obligatorios de todo enlace externo (docs/03, seccion 3). */
export const ENLACE_EXTERNO = {
  target: '_blank',
  rel: 'noopener noreferrer',
} as const;
