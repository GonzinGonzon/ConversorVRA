# Maqueta navegable (solo referencia)

Archivos: `canvas.json`, `Main.dc.html` (escritorio, 1360 × 860, y componente con la lógica de flujo) y `Mobile.dc.html` (celular, 390 × 844, importa a Main con `mode="mobile"`).

Son archivos del formato de lienzo de diseño de Claude (`.dc.html`) y **no se abren con un navegador común**: les falta el script de soporte `support.js` del entorno de diseño. Sirven para leer el modelo de estado del flujo, la estructura de pantallas y los textos. No son código de producción.

## Qué sí vale la pena leer

- `Main.dc.html`, clase `Component`: estado del flujo (`screen`, `reached`, `repair`, `expert`, etc.), reglas de habilitación de «Continuar» y la lógica de hallazgos de ejemplo.
- Estructura de pantallas y estilos de cada paso, como referencia del aspecto.

## Qué no copiar

- Los datos de ejemplo (312 polígonos, límite de 50, 61,4 ha, 531 L, marcas de verificación): son inventados.
- Google Fonts: en la app real las tipografías van dentro de la app.
- Los colores de los sellos y de la vista previa de dosis: los reemplaza `design/tokens.css`.

## Diferencias con la versión real

Lista completa al final de `docs/02-ux-diseno-y-voz.md`, sección «Cambios sobre la maqueta». Una corrección ya aplicada en esta copia: las claves `g1` y `g2` estaban repetidas en el diccionario (dos filas del paso Exportar mostraban texto de la guía); ahora son `gate1` y `gate2`. La maqueta publicada en claude.ai conserva el error.
