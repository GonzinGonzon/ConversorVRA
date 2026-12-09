# El logo de Mercado Pago

Dos archivos, los dos del kit oficial, los dos **sin editar**:

| Archivo | Dónde se ve |
| --- | --- |
| `MP_RGB_HANDSHAKE_pluma_horizontal.svg` | tema claro |
| `MP_RGB_HANDSHAKE_color_horizontal.svg` | tema oscuro |

Sí, al revés de lo que parece. El botón de aporte invierte el fondo de la
página: es negro en el tema claro y casi blanco en el oscuro. El `pluma` es todo
blanco y el `color` lleva el nombre en azul marino, así que cada uno se lee en
un tema y desaparece en el otro. Mercado Pago publica el blanco justamente para
fondos oscuros, y el botón negro es un fondo oscuro aunque la página sea clara.

Cuál se muestra lo decide el CSS, en `.logo-pago-color` y `.logo-pago-pluma` de
`src/ui/base.css`. No se cambia el `src`: el CSS no puede, y editar el SVG no
está permitido.

## De dónde salieron

Del kit «Logos Mercado Pago 2025» que publica
[el sitio oficial](https://www.mercadopago.com.ar/mp/logo-oficial), bajado por
Gon el 09-12-2026. Son los de la carpeta **Uso digital - RGB / SVGs**, que es la
que el propio kit indica para páginas web (el CMYK es para imprenta).

La hoja «LEER ANTES DE USAR» del kit dice, de los SVG: **«NO DEBE EDITARSE SU
CONTENIDO»**. Así que están acá byte por byte como vinieron. No se optimizan, no
se les saca el `<defs>`, no se les cambia un color y no se les recorta el
apretón de manos para usarlo suelto. Si algún día hace falta comprobarlo, el
`sha256` de cada uno tiene que seguir siendo el del archivo del kit.

## Qué no se hace

- **No se trae del CDN de Mercado Pago.** Un `<img src="https://...">` es un
  pedido de red a un tercero en tiempo de ejecución, y la regla 2 de `CLAUDE.md`
  no lo permite. Tiene que ser un archivo propio, servido por la app.
- **No se dibuja a mano.** Es marca registrada, y una imitación en un botón de
  pago se nota. En un botón de pago lo que se juega es que la persona crea lo
  que ve.

## Licencia

El logo es de Mercado Pago. **La AGPL-3.0 del código no lo cubre**: está acá
para nombrar un medio de pago, que es para lo que el kit se publica. Quien
reutilice este código para otra cosa tiene que sacarlo o conseguir su propio
permiso.
