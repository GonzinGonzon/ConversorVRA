# Seguridad

Gracias por mirar el código. Esta página dice **cómo avisar de un problema de
seguridad** y qué se puede esperar después.

## Cómo avisar

Usá el aviso privado de seguridad del repositorio (en GitHub, *Security* →
*Report a vulnerability*). **No abras un issue público** para algo que todavía no
está arreglado.

Contanos qué encontraste, cómo reproducirlo y qué versión usaste (la app muestra la
versión en el informe que descarga).

Esto lo mantiene una persona. No hay compromiso de plazo de respuesta: se contesta
en cuanto se puede, y si el problema es real se arregla antes que cualquier otra
cosa. Si preferís que no se mencione tu nombre en el arreglo, decilo.

## Qué entra

- El código de la app y del build (`src/`, `scripts/`, `vite.config.ts`).
- La política de seguridad de contenido, que el build inyecta como `<meta>`
  (`vite.config.ts`).
- El service worker y el manifiesto.
- Los datos de perfiles de `data/perfiles/`.

## Qué no entra

- Fallas del navegador o del sistema operativo de quien usa la app.
- La configuración del alojamiento de un tercero que publique su propia copia.
- Que un perfil de equipo esté incompleto o desactualizado: eso no es una falla de
  seguridad, es un dato que falta. Se avisa con una propuesta de verificación, que
  la app arma sola en el paso 7 (ver `data/perfiles/LEEME.md`).

## Cabeceras que tiene que poner el alojamiento

La app no tiene servidor, así que no puede poner sus propias cabeceras: las pone
quien la aloja. El build inyecta la política de seguridad de contenido como
`<meta>`, que es lo único que viaja con los archivos, pero una etiqueta no alcanza
para todo: el navegador le **ignora `frame-ancestors`**, y `X-Frame-Options` y
`Referrer-Policy` no existen como etiqueta. Si vas a publicar tu propia copia,
estas son las que esperamos:

```
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()
```

`default-src 'none'` con `connect-src 'self'` es lo que sostiene la promesa de que
el archivo de la persona no sale del dispositivo: sin eso, la promesa queda solo en
el código. `Permissions-Policy` apaga cámara, micrófono y ubicación porque la app
no los usa.

## Qué puede pasar, y qué no

La app **no tiene servidor, ni cuentas, ni base de datos**. Todo se procesa en el
dispositivo y el archivo de la persona no sale del navegador. No hay nada que
filtrar del lado del servidor porque no hay servidor.

Lo que sí importa acá:

- **Que el archivo de alguien salga del dispositivo.** No tendría que haber ningún
  pedido a un tercero en tiempo de ejecución. `npm run red` falla si aparece un
  origen externo sin declarar en el paquete construido, y la política de seguridad
  de contenido es `default-src 'none'`.
- **Que un archivo mal formado rompa el lector.** El lector de shapefile es propio.
  Un `.shp` armado a propósito no tiene que poder ejecutar nada, ni colgar la
  pestaña con una cuenta infinita. Si encontrás uno así, es un problema de
  seguridad.
- **Que el informe diga algo que no pasó.** La bitácora encadena huellas SHA-256
  justamente para que una entrada cambiada se note. Si se puede escribir una
  cadena de huellas que cierre y no corresponda, queremos saberlo.
- **Que una dependencia traiga código que no revisamos.** Las dependencias se fijan
  con versión exacta y se revisan las licencias (`npm run licencias`).

## Versiones

Se arregla sobre la última versión publicada. No hay soporte de versiones viejas.
