# Tus archivos, para probarlos en tu máquina

Esta carpeta está vacía a propósito. Lo que pongas acá **no se publica ni se sube
nunca**: está en `.gitignore`, y lo único que viaja al repositorio es este LEEME.

## Para qué sirve

Las pruebas del proyecto usan archivos que el código se arma solo. Sirven para que
un cambio no rompa lo que ya andaba, pero no pueden anticipar lo que escribe de
verdad tu QGIS, tu ArcGIS o el programa de quien te manda la prescripción. Esta
carpeta es para eso: poné acá tus archivos y la prueba te dice qué entendió de cada
uno.

## Cómo

1. Copiá acá el shapefile **completo**: el `.shp` con sus `.shx`, `.dbf`, `.prj` y
   `.cpg`. Si tenés el `.zip`, alcanza con el `.zip`: se abre solo.
2. Abrí una consola en la carpeta del proyecto y corré:

   ```
   npm test archivos-locales
   ```

Podés poner varios lotes a la vez: se agrupan por nombre de archivo y cada uno se
informa aparte.

Si la carpeta está vacía, la prueba se saltea sin decir nada.

## Qué te va a decir

Por cada shapefile, una ficha así:

```
  «Lote_7_dosis»
    archivos          .shp .shx .dbf .prj .cpg
    coordenadas       GCS_WGS_1984 (EPSG:4326)
    texto del .dbf    utf-8 (según el .cpg)
    geometrías        312
    superficie        86,80 ha
    columnas          ID, dosis, Zona
    de dosis          dosis
    avisos
      · La tabla tiene 2 filas marcadas como borradas.
```

Es lo mismo que la app muestra arriba de todo cuando cargás el archivo, sin tener
que abrir la app.

## Qué revisa, y qué no

**No** revisa el contenido: nadie sabe cuál es la dosis correcta de tu lote. Revisa
tres cosas que no dependen del contenido:

1. **Que la lectura no se caiga.** Y si el archivo no se puede leer, que la app lo
   diga con un error que explica qué pasó y qué hacer, en vez de romperse.
2. **Que el texto no venga roto.** «CaÃ±ada» en vez de «Cañada» es la huella de una
   codificación mal leída. El acento no se puede verificar sin saber qué decía el
   archivo, pero esas secuencias nunca son texto correcto en español ni en
   portugués, así que si aparecen hay un error y es nuestro.
3. **Que la superficie, las geometrías y las columnas existan** y sean números, no
   un vacío ni un `NaN`.

## Si falla

Copiá lo que imprimió la consola y pasalo. **No hace falta mandar el archivo**: lo
que imprime son los nombres de las columnas y los números, no los datos del
cliente. Si hace falta el archivo para reproducirlo, se avisa aparte.

#pruebas #archivos-reales #prescripcion-vra
