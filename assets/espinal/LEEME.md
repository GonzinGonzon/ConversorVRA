# Assets de Espinal

**Falta el archivo del logo.** Gon lo tiene terminado; no estaba disponible al armar este paquete.

## Qué colocar acá

- `logo.svg`: logo para fondo claro. Idealmente con el lema «territorio en datos» incluido.
- `logo-dark.svg`: versión para fondo oscuro.
- `logo-mark.svg` (opcional): solo el símbolo, para tamaños chicos.

## Qué hace Claude Code con esto

1. Mientras no estén los archivos, mostrar un rótulo de texto «Espinal» con el lema «Territorio en datos». **No inventar ni redibujar un logo.**
2. Con el logo cargado, tomar su color dominante y asignarlo a `--espinal` en `design/tokens.css` (hoy vale `--ink`).
3. Verificar el contraste del logo sobre fondo claro y sobre fondo oscuro. Si el logo no funciona sobre oscuro, pedir la versión oscura.
4. Usar el texto alternativo de la clave `esp.logoAlt`.

## Enlaces y contacto (un solo archivo de configuración)

Ver la tabla de `docs/03-espinal-aportes-y-marca.md`, sección 3. Falta confirmar la URL definitiva del sitio y qué mail y WhatsApp se publican.
