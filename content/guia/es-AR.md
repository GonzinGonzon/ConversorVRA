---
lang: es-AR
tipo: guía completa
version: 0.2
nota: Los ids de sección (entre llaves) son iguales en los tres idiomas. No cambiarlos.
---

## Cómo funciona {#como-funciona}

Cargás el mapa y elegís tu equipo. La app lo revisa contra lo que ese equipo pide y te muestra qué hay que corregir.

Si un cambio modifica hectáreas o dosis, ves el costo antes de aplicarlo. Nada de eso se hace solo.

Al final te llevás dos cosas: el archivo para el equipo y un informe. Si vas a probar
parado, marcá la casilla en Exportar y sale también un mapa de prueba.

1. Equipo: elegís terrestre, dron o avión, qué vas a aplicar (pulverizar, fertilizar o sembrar) y el modelo.
2. Archivo: cargás la prescripción.
3. Datos: confirmás columna, unidad y qué representa la dosis. Acá también podés
   cargar, si querés, el ancho de trabajo y el escalón de tu controlador de caudal:
   con esos dos la app revisa dos cosas más. Si los dejás vacíos no pasa nada, esas
   dos quedan sin revisar y el informe lo dice.
4. Revisión: leés lo que encontramos.
5. Reparaciones: aceptás o rechazás cada propuesta.
6. Exportar: elegís a dónde lo llevás.
7. Cierre: descargás el informe.

## Qué necesitás {#que-necesitas}

- Una prescripción en shapefile: los archivos .shp, .shx, .dbf y .prj, o un .zip que los contenga.
- El modelo del equipo con el que vas a aplicar.
- Un pendrive, una tarjeta microSD o el celular, para llevar el archivo.
- Saber en qué unidad viene la dosis y si son litros de mezcla o de producto.

- Opcional: el límite del lote, en shapefile, KML o GeoJSON.

## Cómo cargar el archivo {#cargar-el-archivo}

Hay varias formas. Usá la que te quede más a mano.

- **Elegir archivos.** Tocá «Elegir archivos» y marcá los cuatro a la vez. En el celular, mantené apretado el primero y tocá los demás.
- **Arrastrar y soltar.** En la computadora, arrastrá los archivos o la carpeta sobre el recuadro.
- **Subir un .zip.** Si el mapa llegó comprimido, cargá el .zip tal cual. Lo abrimos en tu dispositivo.
- **Desde el celular.** El selector del sistema muestra tus descargas, tu Drive y los archivos que llegaron por mail o por WhatsApp.
- **Desde un pendrive o una microSD.** Conectalo y elegí los archivos desde ahí. Si el celular no lo detecta, copiá los archivos a Descargas y cargalos desde ahí.
- **Probar con un ejemplo.** «Usar el lote de ejemplo» carga un mapa de muestra para recorrer el flujo sin datos tuyos. Cuando después arranques un trabajo de verdad desde la portada, el ejemplo se va solo: nunca se mezcla con lo tuyo.

**Si falta algo.** Sin .shp, .shx o .dbf no se puede leer el mapa. Sin .prj no adivinamos el sistema de coordenadas: pedile el archivo a quien armó el mapa o indicá cuál es. Lo que indiques queda registrado en el informe.

Por ahora aceptamos shapefile. Los archivos no salen de tu dispositivo.

**Si te aparece «Seguís donde estabas».** Es que el teléfono cerró la app mientras estabas en otra cosa. El equipo y los datos que habías cargado vuelven puestos; el archivo no, porque no se guarda nunca. Elegilo de nuevo y seguís desde donde ibas.

## Límite del lote (opcional) {#limite-del-lote}

**El límite tiene que estar en el mismo sistema de coordenadas que la prescripción.** Es el error que más caro sale y el más difícil de ver: si la prescripción viene en grados y el límite en UTM (metros), los metros se leen como grados, el lote cae en otro lugar del planeta y todo da «fuera del lote». Pasó con archivos reales: 0 ha adentro, 21 ha afuera y un lote de 36 mil millones de hectáreas, sin ningún cartel de error. Ahora lo revisamos y, si no coinciden, no te dejamos seguir. Te ofrecemos un botón para poner el límite en el sistema de la prescripción; mueve el límite, nunca la prescripción, y queda anotado en el registro. También bloqueamos si el lote da una superficie imposible, por si el .prj miente o falta.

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

## Qué vas a aplicar {#tarea}

En el paso 1, entre el tipo de equipo y el modelo, declarás la tarea: pulverizar, fertilizar o sembrar. No la deducimos de la unidad que elijas, y el motivo es que deducirla salía mal: fertilizar líquido se mide en L/ha igual que pulverizar, y sembrar se mide en kg/ha igual que fertilizar.

La tarea decide tres cosas:

- **Qué unidades se ofrecen** en el paso 3. Solo las de esa tarea, no las nueve juntas.
- **Si te preguntamos por el caldo.** Sembrando o fertilizando no hay mezcla que preparar, así que la columna es el producto y la pregunta no se hace.
- **Si el equipo tiene prescripción documentada para esa tarea.** Si no, te lo marcamos en la tarjeta del modelo al elegirlo, y queda como advertencia a confirmar en Revisión.

Ese aviso no dice que el equipo no pueda hacer la tarea. Dice algo más preciso: **no encontramos documentado que lea un mapa de dosis para esa tarea**.

La diferencia es real. Un DJI Agras T100 esparce semilla y fertilizante sólido, lo dice DJI en su propia ficha. Pero en su manual la palabra «variable rate» aparece una sola vez, dentro de la sección de pulverización, y el capítulo de operación no tiene apartado de esparcido. O sea: el equipo siembra, y nosotros no tenemos con qué armarle una prescripción de siembra que vaya a leer. Lo mismo con XAG, que documenta la dosis variable para «pesticides, fertilizers or growth regulator» y no nombra la semilla.

Por eso el aviso avisa y no bloquea. Si lo probaste y anduvo, escribinos y lo sumamos con tu caso como fuente.

## Los datos de la prescripción {#datos}

- **Columna de dosis.** La que tiene la cantidad por hectárea. Tiene que ser numérica, sin vacíos ni negativos.
- **Unidad.** L/ha, mL/ha o kg/ha. Un error acá cambia todos los totales.
- **Mezcla o producto.** Si la dosis son litros de caldo (como en muchos drones) o de producto. El total depende de eso.
- **Dosis fuera de zona.** Lo que aplica el equipo donde el mapa no tiene dato.
- **Total esperado.** Es opcional. Si lo cargás, avisamos cuando el cálculo difiere en más de 10%. El umbral se puede cambiar.

Ejemplo con números inventados, lote de 500 ha: zona A, 80 ha a 3 L/ha son 240 L. Zona B, 120 ha a 1,5 L/ha son 180 L. Total: 200 ha tratadas y 420 L.

## Colores y marcas {#colores-y-marcas}

**Bandas de estado.** Cada hallazgo lleva una banda, un ícono y un texto. El color nunca va solo.

- Rojo, Bloquea: no se puede seguir hasta resolverlo.
- Amarillo, Advierte: se puede seguir, pero hay que confirmarlo con «Entendido».
- Azul, Informa: solo para que lo sepas.
- Verde, Listo: está en orden.

Los colores se parecen a los de las etiquetas de agroquímicos porque son los que ya conocés. Acá no hablan de toxicidad.

**Cuándo la app está pensando.** Con archivos grandes, buscar los polígonos que se pisan entre sí lleva unos segundos. Mientras dura, aparece arriba una banda amarilla que dice «Estamos calculando» y el botón de seguir queda apagado: todavía falta una verificación, así que el archivo no está revisado del todo y no te dejamos avanzar como si lo estuviera. Mientras calcula, la banda muestra por dónde va, en porcentaje. Queda pegada arriba de todo, así que no se te pierde aunque bajes en la página. Cuando termina, la banda se pone verde y se va sola. Podés seguir cargando datos mientras tanto; la cuenta corre aparte y no traba la pantalla.

**Sellos de verificación.** Van junto al nombre del equipo y tienen forma de sello, para no confundirlos con las bandas.

- Documentado: hay fuentes, falta la prueba parado.
- Verificado: se probó en un monitor real.
- Confirmado: dos pruebas de personas y máquinas distintas.
- Discrepante: las fuentes se contradicen. Mostramos las dos versiones.
- Desactualizado: hay firmware más nuevo que el probado, o la prueba es vieja.

## Reparaciones {#reparaciones}

- **Técnicas.** Cambian el archivo, pero no la superficie ni la dosis: reproyectar, renombrar, acortar nombres. Se aplican solas y quedan en el informe.
- **Con costo.** Cambian hectáreas, producto o dosis: simplificar el contorno, reducir las clases de dosis, remuestrear al ancho de trabajo, recortar al límite del lote. Nunca se aplican solas. Ves el antes y el después, y confirmás.

El remuestreo es el que resuelve el cambio de plataforma. Si una prescripción dibujada con celdas de 4 m para un dron la va a aplicar un equipo de 24 m de botalón, el barral no puede dar una dosis distinta dentro de su propio ancho: la promedia solo, y lo aplicado deja de ser lo que dice el mapa. Al remuestrear, todas las zonas que caen en una celda de tu ancho de trabajo pasan a tener la misma dosis. La geometría queda intacta: lo único que cambia es la dosis, así que la superficie tratada no se mueve ni un metro.

Qué dosis queda en cada celda lo elegís vos, y hay cuatro tarjetas, cada una con su costo a la vista:

- **La mayor.** Sube el producto total. Para un herbicida, donde quedarse corto cuesta más que pasarse.
- **La menor.** Lo baja. Para un insumo caro, o un producto que no querés que llegue a donde no corresponde.
- **El promedio**, ponderado por superficie. El único que conserva el producto total, y el único que puede dar un valor que no estaba en el mapa. Si cargaste el escalón del controlador, cae en un múltiplo suyo.
- **La que más cubre.** Nunca inventa un valor: si el mapa traía tres dosis, sigue trayendo tres. La que conviene cuando el equipo tiene un tope de dosis distintas, como el XAG.

Cualquier reparación se puede deshacer antes de exportar.

### Mapas de manchones {#manchones}

El remuestreo sirve cuando el mapa es continuo. Si tu archivo es de aplicación por manchones —polígonos sueltos del tamaño del píxel con el que clasificaste, con lote sin tratar entre uno y otro— el remuestreo no alcanza: cambia la dosis de cada manchón pero no su tamaño, y el manchón sigue siendo más angosto que tu franja.

Para eso está **agrandar los manchones al ancho de trabajo**. Cada zona más angosta que tu ancho crece hasta alcanzarlo, centrada en el mismo lugar, y las que quedan pisándose con la misma dosis se funden en una. Las que ya eran más anchas no se tocan.

El motivo es simple: un equipo no coloca menos que su franja. Pasar con 7 m de ancho por encima de un manchón de 4 m trata 7 m, no 4. Antes de agrandar, el archivo decía una cosa y la máquina iba a hacer otra; después dice lo que de verdad va a pasar. Suma superficie y suma producto, y las dos cifras están a la vista antes de aplicar.

**Lo que no hay que hacer con un mapa de manchones es borrarlos.** Si la reparación que quita los fragmentos mínimos se lleva una parte grande del lote, te avisamos aparte del cuadro de costos: esa superficie se queda sin prescripción y el equipo no aplica nada ahí.

### Cómo quedó el lote {#como-quedo}

Después de aplicar una reparación aparece el mapa con el resultado. Las cifras de la tabla pueden dar todas razonables y el lote quedar partido igual, y eso en una tabla no se ve. Mirá el mapa antes de seguir: desde esa pantalla todavía podés deshacer.

## Modo experto {#modo-experto}

Es para quien sabe lo que hace y necesita salirse del camino normal. Se activa desde el menú y se desactiva cuando quieras. Al recargar la página vuelve a estar apagado.

**Qué te deja hacer.**
- Seguir pese a un bloqueo.
- Cambiar umbrales, como el 10% del balance de producto.

**Qué cambia.** Aparece un marco negro y el aviso «Registrando decisiones». Cada decisión pide una justificación escrita, y ponés un responsable (se guarda solo en el informe).

**Qué nunca cambia.** La bitácora no se apaga. Las huellas de los archivos se calculan siempre. El recuadro «Probá parado» sigue en la exportación.

**Si no lo usás, también queda documentado.** El informe dice «Modo experto: no usado». Y registra igual lo que decidiste: advertencias confirmadas, reparaciones aplicadas, rechazadas o deshechas.

Si saltaste un bloqueo, el informe lo muestra arriba de todo.

## Llevarlo al equipo {#llevarlo-al-equipo}

- **Pendrive.** Usá uno que tu monitor lea; revisá en su manual el formato que pide (muchos piden FAT32). La app crea la carpeta y los nombres que pide ese equipo. Expulsalo desde el sistema antes de sacarlo.
- **MicroSD.** Es el caso de los drones. Se guarda en la carpeta que indica el perfil.
- **Compartir.** En el celular se abre el menú de compartir, para mandarlo por mail o a otra app.
- **Descargar.** Baja un .zip con todo. Según el navegador, la app puede guardar directo en el pendrive; si no, descargá y copiá.

### Equipos ISOBUS: la carpeta TASKDATA {#isoxml}

Si tu equipo acepta ISO-XML, además del shapefile sale una carpeta **TASKDATA** con un archivo `TASKDATA.XML` adentro. Las dos cosas van juntas al pendrive: el shapefile entra por la carpeta que lee el monitor, el TASKDATA por el controlador de tareas ISOBUS. Usá el que tu terminal pida; que esté el otro no molesta.

Lo bueno del ISO-XML es que es norma, no formato de una marca: lo leen las computadoras de implemento de cualquier fabricante.

Tres casos en los que **no** sale, y el informe te dice cuál fue:

- **La prescripción tiene más de 254 zonas.** No es un límite nuestro: el formato numera las zonas con un solo byte. Las reparaciones que juntan o agrandan zonas lo bajan.
- **La dosis está en semillas por metro.** Para ese formato habría que convertirla a milímetros entre semillas, y eso cambia lo que el mapa significa. Esa decisión es tuya, no nuestra.
- **El archivo lleva dos productos.** Por ahora el ISO-XML sale con uno solo. El shapefile lleva los dos.

En los tres casos el shapefile sale igual.

## Probá parado {#proba-parado}

Esto se hace con el mapa de prueba, que sale solo si lo pedís: en Exportar, marcá
«Generar también el mapa de prueba». Va a la raíz y nunca a la carpeta de la
prescripción, porque son cinco polígonos de juguete y ahí adentro alguien los puede
aplicar creyendo que son la receta.

Con el equipo parado, cargalo en el monitor y confirmá cinco cosas:

1. Lee el archivo.
2. La columna y la unidad son las correctas.
3. Los valores que muestra son los esperados.
4. Corta en cero y fuera de la zona.
5. Acepta multiparte.

Esta lista se puede imprimir.

## Errores frecuentes {#errores-frecuentes}

- **El monitor no ve el archivo.** Revisá la carpeta, el nombre y que estén los cuatro archivos juntos.
- **El total da miles de litros.** Casi siempre es la unidad: la columna estaba en mL/ha y se leyó como L/ha.
- **El mapa tiene más polígonos de los que acepta el monitor.** Por ejemplo, el Cuffia AG9500 acepta 50. En Reparaciones ves qué cuesta cada opción.
- **El monitor aplica donde no debería.** Falta definir la dosis fuera de zona.
- **Algunos monitores no cortan la sección donde esperás.** Es otro motivo para probar parado.

- **El límite y la prescripción no coinciden.** Casi siempre es un sistema de coordenadas mal declarado, ejes invertidos o un límite de otro lote.
- **El mapa queda corrido unos 100 m.** Puede ser el datum: un archivo en Campo Inchauspe leído como WGS84. Pedí el archivo en WGS84 o POSGAR 2007.
- **Hay dosis sobre una laguna o una casa.** Cargá el límite con las exclusiones y revisá el hallazgo antes de aplicar.
- **El KML o el GeoJSON no carga.** Revisá que tenga polígonos (no solo puntos o líneas) y que las coordenadas estén en grados.

## Privacidad {#privacidad}

Todo se procesa en tu dispositivo. No hay cuentas, ni analítica, ni historial. El informe lo guardás vos.

Lo que **queda guardado** acá es solo lo que elegiste para vos: el idioma, el tema y los perfiles de equipo que hayas guardado. Nada más.

Mientras tenés un trabajo abierto, la app **anota en qué etapa vas** —el equipo, la columna, la unidad, los totales— para que saltar a otra aplicación no te lo reinicie. Eso se escribe recién cuando la app deja de estar en pantalla y **se borra apenas volvés**. Mientras la estás usando no hay nada escrito de ese trabajo, y al terminarlo tampoco queda nada.

**Tu prescripción nunca se guarda**, en ninguna forma: ni el archivo, ni el mapa, ni el límite, ni la bitácora, ni tu nombre. Por eso, si el teléfono cerró la app, al volver tenés el equipo y los números donde estaban y el archivo lo elegís de nuevo.

## Qué no hace {#limites}

No define dosis, no asesora y no calibra la máquina. No reemplaza a tu agrónomo ni la prueba parado. Un equipo con sello «Documentado» no está probado: tomá el resultado como borrador hasta verificarlo.

No verifica distancias de resguardo ni normas de aplicación. Solo ve las exclusiones que vos cargaste.

## Verificar tu monitor {#verificar-monitor}

Si lo probaste, nos sirve más que cualquier aporte.

1. Hacé la prueba parado con el mapa de prueba.
2. Sacá una foto o una captura de la pantalla del monitor.
3. Anotá la versión del firmware o de la app, y la fecha.
4. Mandalo con la plantilla del repositorio.

No muestres nombres de campos ni de clientes en las fotos. Con dos verificaciones independientes, el equipo pasa a Confirmado.

## Preguntas frecuentes {#preguntas}

**¿Tiene costo?** No. Se sostiene con aportes voluntarios.

**¿Funciona sin internet?** Sí. Instalala desde el navegador y queda disponible sin conexión.

**¿Se actualiza sola si la tengo instalada?** Sí, y vos decidís cuándo. Cuando hay una versión nueva, la app la baja en segundo plano y te avisa con una cinta arriba. Apretás «Actualizar» y entra al instante, incluso sin señal, porque ya está bajada. Si no la apretás, entra sola la próxima vez que abrís la app desde cero. Nunca te la cambiamos en el medio de un trabajo.

**¿Guardan mis mapas?** No. No salen de tu dispositivo.

**¿Mi monitor no está en la lista?** Todavía no. Escribinos y lo sumamos.

## Glosario {#glosario}

- **Shapefile.** Formato de mapa formado por varios archivos (.shp, .shx, .dbf, .prj) que viajan juntos.
- **Sistema de coordenadas.** La referencia que ubica el mapa en el terreno. Pedimos WGS84.
- **Multiparte.** Un solo objeto formado por varios manchones separados.
- **Dosis fuera de zona.** Lo que aplica el equipo donde el mapa no tiene dato.
- **Balance de producto.** Hectáreas por dosis, sumadas, para saber cuánto vas a usar.
- **Incremento.** El escalón mínimo de dosis que el monitor puede aplicar.
- **Vértice.** Cada punto que forma el borde de un polígono.
- **Huella.** Un código que identifica un archivo. Si el archivo cambia, la huella cambia.
