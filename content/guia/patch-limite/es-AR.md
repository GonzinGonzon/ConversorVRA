---
lang: es-AR
tipo: parche de la guía (límite del lote)
version: 0.2.2
aplica-a: content/guia/es-AR.md
nota: Sección nueva con id `limite-del-lote` (la 16), a insertar después de `cargar-el-archivo`. Tres retoques a secciones existentes. Los ids son iguales en los tres idiomas. KMZ depende de P-28.
---

## SECCIÓN NUEVA (insertar después de `cargar-el-archivo`)

## Límite del lote (opcional) {#limite-del-lote}

El límite del lote es el contorno del campo donde vas a aplicar. Cargarlo es opcional. Sin él, el resto de la revisión funciona igual.

**Qué revisa**

- Que el límite y la prescripción estén en el mismo lugar. Si no coinciden, puede ser otro lote, un sistema de coordenadas mal declarado o ejes invertidos.
- Que no haya dosis fuera del lote.
- Que no haya dosis sobre exclusiones: lagunas, casas, montes, líneas eléctricas.
- Cuántas hectáreas tratás sobre las hectáreas del lote.

**Formatos que aceptamos**

- **Shapefile:** el .shp y el .prj, sueltos o dentro de un .zip. El .shx y el .dbf no hacen falta para revisar.
- **KML:** un .kml o un .kmz. Las coordenadas se leen como longitud y latitud (WGS84).
- **GeoJSON:** un .geojson o un .json. Se lee como longitud y latitud (WGS84); si el archivo declara otro sistema, lo respetamos.

La prescripción, por ahora, solo se acepta en shapefile.

**Cómo cargarlo**

- En el paso Archivo, en el recuadro «Límite del lote (opcional)». Sirven las mismas formas que para la prescripción: elegir archivos, arrastrar o subir un .zip.
- Si te olvidaste, lo sumás después desde Revisión, con «Sumar el límite».
- Los archivos no salen de tu dispositivo. Si un KML trae vínculos a imágenes o a otros archivos de internet, no los descargamos.

**Qué leemos del archivo.** Solo los polígonos. Los puntos, las líneas y los vínculos se ignoran, y te avisamos cuántos eran.

**Si dibujaste una ruta en vez de un polígono.** Te ofrecemos convertirla en polígono y te mostramos qué superficie queda. Lo confirmás vos.

**Polígonos dentro de otros.** Si el archivo trae un polígono dentro de otro, te preguntamos si es una exclusión (por ejemplo, una laguna) o un lote aparte. Si trae varios lotes, elegís los que corresponden a este trabajo. Lo que respondas queda registrado.

**Si el límite tiene problemas.** Un límite con errores no frena la prescripción. Podés arreglarlo y volver a cargarlo, o seguir sin límite. Si seguís sin él, queda anotado en la bitácora y arriba de todo en el informe.

**Si la prescripción sale del lote.** Te mostramos cuántas hectáreas y cuánto producto quedan afuera. Recortar al límite o quitar la dosis sobre una exclusión cambia hectáreas y dosis: ves el antes y el después con su costo y lo confirmás vos. Nada se aplica solo.

**Qué queda en el informe.** Si lo cargaste, el resumen y los resultados. Si no, el informe dice «No cargado» y lista las verificaciones que no se hicieron.

**Qué no hace.** No arma límites por vos. No verifica distancias de resguardo ni normas: solo ve las exclusiones que cargaste.

## RETOQUES A SECCIONES EXISTENTES

### `que-necesitas` (agregar una viñeta al final de la lista)

- Opcional: el límite del lote, en shapefile, KML o GeoJSON.

### `errores-frecuentes` (agregar cuatro viñetas)

- **El límite y la prescripción no coinciden.** Casi siempre es un sistema de coordenadas mal declarado, ejes invertidos o un límite de otro lote.
- **El mapa queda corrido unos 100 m.** Puede ser el datum: un archivo en Campo Inchauspe leído como WGS84. Pedí el archivo en WGS84 o POSGAR 2007.
- **Hay dosis sobre una laguna o una casa.** Cargá el límite con las exclusiones y revisá el hallazgo antes de aplicar.
- **El KML o el GeoJSON no carga.** Revisá que tenga polígonos (no solo puntos o líneas) y que las coordenadas estén en grados.

### `limites` (agregar una oración)

No verifica distancias de resguardo ni normas de aplicación. Solo ve las exclusiones que vos cargaste.
