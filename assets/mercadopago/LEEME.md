# El logo de Mercado Pago

El botón de aporte lo muestra cuando el archivo está. Mientras no esté, el botón
va con texto solo y funciona igual.

## Por qué no está acá ya

Dos razones, las dos de las reglas del proyecto:

1. **No se puede traer del CDN de Mercado Pago.** Un `<img src="https://...">` es
   un pedido de red a un tercero en tiempo de ejecución, y la regla 2 de
   `CLAUDE.md` no lo permite. Tiene que ser un archivo propio, servido por la app.
2. **No lo dibujamos nosotros.** Es marca registrada. Una imitación hecha a mano
   en un botón de pago se nota, y en un botón de pago lo que se juega es que la
   persona crea lo que ve.

## Cómo cargarlo

1. Bajá el logo del manual de marca de Mercado Pago (su sitio lo publica para
   usarlo en botones de pago). Preferí **SVG**; si no, un PNG de 40 px de alto o
   más, con fondo transparente.
2. Guardalo acá como `mercadopago.svg` (o `.png`).
3. En `src/config/espinal.ts`, arriba del todo:

   ```ts
   import logoMp from '../../assets/mercadopago/mercadopago.svg';
   ```

   y en `APORTES`, reemplazá la línea del logo por:

   ```ts
   logoMercadoPago: logoMp as string | null,
   ```

4. `npm run verificar`. El archivo queda adentro del paquete, así que `npm run red`
   no ve ningún origen nuevo.

El alto lo fija el CSS (`.logo-pago`, 20 px), así que no hace falta recortarlo ni
escalarlo antes.
