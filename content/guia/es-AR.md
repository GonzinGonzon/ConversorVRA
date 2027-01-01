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
   cargar, si querés, tres datos del trabajo que ningún archivo trae: el ancho de
   trabajo, el escalón de tu controlador de caudal y de cuándo es el dato con el
   que dibujaste la prescripción. Con cada uno la app revisa una cosa más. Si los
   dejás vacíos no pasa nada: esas tres quedan sin revisar y el informe lo dice.

   La fecha del dato no cambia nada del archivo, solo te lo pone adelante. Una
   prescripción no dice de cuándo es el dato con el que se dibujó, así que se
   aplica en noviembre un mapa de agosto sin que nadie lo note. Cuánto es mucho
   depende del cultivo y de qué mediste, así que te damos la cifra y la decisión
   es tuya.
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
- **Probar con un ejemplo.** Desde la portada, «Probar con un ejemplo» carga un mapa de muestra y te deja en el paso 1 con el archivo ya leído: solo elegís el equipo y seguís para adelante. Cuando después arranques un trabajo de verdad, el ejemplo se va solo: nunca se mezcla con lo tuyo.

**Si falta algo.** Sin .shp, .shx o .dbf no se puede leer el mapa. Sin .prj no adivinamos el sistema de coordenadas: pedile el archivo a quien armó el mapa o indicá cuál es. Lo que indiques queda registrado en el informe.

**Si la tabla y el mapa no tienen la misma cantidad.** No se puede saber qué dosis es de cada polígono, así que la app lo bloquea: exportá el shapefile otra vez desde tu SIG. Y si hay polígonos marcados como borrados que siguen en el archivo, te los muestra en el mapa y pide que lo confirmes, porque se cuentan y se exportan con su dosis.

Por ahora aceptamos shapefile. Los archivos no salen de tu dispositivo.

**Si te aparece «Seguís donde estabas».** Es que el teléfono cerró la app mientras estabas en otra cosa. El equipo y los datos que habías cargado vuelven puestos; el archivo no, porque no se guarda nunca. Elegilo de nuevo y seguís desde donde ibas.

## Límite del lote (opcional) {#limite-del-lote}

**El límite tiene que estar en el mismo sistema de coordenadas que la prescripción.** Es el error que más caro sale y el más difícil de ver: si la prescripción viene en grados y el límite en UTM (metros), los metros se leen como grados, el lote cae en otro lugar del planeta y todo da «fuera del lote». Pasó con archivos reales: 0 ha adentro, 21 ha afuera y un lote de 36 mil millones de hectáreas, sin ningún cartel de error. Ahora lo revisamos y, si no coinciden, ese límite no se usa ni se exporta. Te ofrecemos un botón para poner el límite en el sistema de la prescripción; mueve el límite, nunca la prescripción, y queda anotado en el registro. Lo mismo si el lote da una superficie imposible, por si el .prj miente o falta.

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

**Si el límite tiene problemas.** Un límite con errores no frena la prescripción: sale igual, sin el límite, y Exportar y el informe te lo dicen. Podés arreglarlo y volver a cargarlo, o seguir así. Si lo que molesta son los huecos, los sacás en Reparaciones y quedan como exclusiones.

**Si la prescripción sale del lote.** Te mostramos cuántas hectáreas y cuánto producto quedan afuera. Recortar al límite o quitar la dosis sobre una exclusión cambia hectáreas y dosis: ves el antes y el después con su costo y lo confirmás vos. Nada se aplica solo.

**Qué queda en el informe.** Si lo cargaste, el resumen y los resultados. Si no, el informe dice «No cargado» y lista las verificaciones que no se hicieron.

**Qué no hace.** No arma límites por vos. No verifica distancias de resguardo ni normas: solo ve las exclusiones que cargaste.

## Qué vas a aplicar {#tarea}

En el paso 1, entre el tipo de equipo y el modelo, declarás la tarea: pulverizar, fertilizar o sembrar. No la deducimos de la unidad que elijas, y el motivo es que deducirla salía mal: fertilizar líquido se mide en L/ha igual que pulverizar, y sembrar se mide en kg/ha igual que fertilizar.

La tarea decide tres cosas:

- **Qué unidades se ofrecen** en el paso 3. Solo las de esa tarea, no todas juntas.
- **Si te preguntamos por el caldo.** Sembrando o fertilizando no hay mezcla que preparar, así que la columna es el producto y la pregunta no se hace.
- **Si el equipo tiene prescripción documentada para esa tarea.** Si no, te lo marcamos en la tarjeta del modelo al elegirlo, y queda como advertencia a confirmar en Revisión.

Ese aviso no dice que el equipo no pueda hacer la tarea. Dice algo más preciso: **no encontramos documentado que lea un mapa de dosis para esa tarea**.

La diferencia es real. Un DJI Agras T100 esparce semilla y fertilizante sólido, lo dice DJI en su propia ficha. Pero en su manual la palabra «variable rate» aparece una sola vez, dentro de la sección de pulverización, y el capítulo de operación no tiene apartado de esparcido. O sea: el equipo siembra, y nosotros no tenemos con qué armarle una prescripción de siembra que vaya a leer. Lo mismo con XAG, que documenta la dosis variable para «pesticides, fertilizers or growth regulator» y no nombra la semilla.

Por eso el aviso avisa y no bloquea. Si lo probaste y anduvo, escribinos y lo sumamos con tu caso como fuente.

## Los datos de la prescripción {#datos}

- **Columna de dosis.** La que tiene la cantidad por hectárea. Tiene que ser numérica, sin vacíos ni negativos.
- **Unidad.** La de la columna: L/ha, mL/ha o g/ha al pulverizar, kg/ha al fertilizar, semillas por hectárea o por metro al sembrar. Un error acá cambia todos los totales.
- **Mezcla o producto.** Si la dosis son litros de caldo (como en muchos drones) o de producto. El total depende de eso.
- **Dosis fuera de zona.** Lo que aplica el equipo donde el mapa no tiene dato: cero, o la mínima de tu mapa. Si la dejás sin definir, hay que ponerla en el monitor.
- **Total esperado.** Es opcional. Si lo cargás, avisamos cuando el cálculo difiere en más de 10%.

Ejemplo con números inventados, lote de 500 ha: zona A, 80 ha a 3 L/ha son 240 L. Zona B, 120 ha a 1,5 L/ha son 180 L. Total: 200 ha tratadas y 420 L.

## Colores y marcas {#colores-y-marcas}

**Bandas de estado.** Cada hallazgo lleva una banda, un ícono y un texto. El color nunca va solo.

- Rojo, Bloquea: no se puede seguir hasta resolverlo.
- Amarillo, Advierte: se puede seguir, pero hay que confirmarlo antes de exportar.
- Azul, Informa: solo para que lo sepas.
- Verde, Listo: está en orden.

Los colores se parecen a los de las etiquetas de agroquímicos porque son los que ya conocés. Acá no hablan de toxicidad.

**Cuándo la app está pensando.** Con archivos grandes, buscar los polígonos que se pisan entre sí lleva unos segundos. Mientras dura, aparece arriba una banda amarilla que dice «Estamos calculando» y los botones de seguir y de exportar quedan apagados: todavía falta una verificación, así que el archivo no está revisado del todo y no te dejamos avanzar como si lo estuviera. Mientras calcula, la banda muestra por dónde va, en porcentaje. Queda pegada arriba de todo, así que no se te pierde aunque bajes en la página. Cuando termina, la banda se pone verde y se va sola. Podés seguir cargando datos mientras tanto; la cuenta corre aparte y no traba la pantalla. Si con algunos polígonos la cuenta no se puede hacer, Revisión lo pone como advertencia y hay que confirmarla para exportar. No quiere decir que estén mal, quiere decir que no se pudo mirar. Con «Ver en el mapa» sabés cuáles son: revisalos en tu SIG.

**Sellos de verificación.** Van junto al nombre del equipo y tienen forma de sello, para no confundirlos con las bandas.

- Documentado: hay fuentes, falta la prueba parado.
- Verificado: se probó en un monitor real.
- Confirmado: dos pruebas de personas y máquinas distintas.
- Discrepante: las fuentes se contradicen. Mostramos las dos versiones.
- Desactualizado: hay firmware más nuevo que el probado, o la prueba es vieja.

## Reparaciones {#reparaciones}

- **Técnicas.** Cambian el archivo, pero no la superficie ni la dosis: reproyectar a WGS84, agrupar las zonas de igual dosis, unir los superpuestos con la misma dosis. También llevan tu botón, y quedan en el informe. Lo único que la app hace sola es acortar o renombrar la columna y el archivo al exportar, si tu equipo lo pide, y te lo avisa.
- **Con costo.** Cambian hectáreas, producto o dosis: simplificar el contorno, reducir a tres dosis, remuestrear o agrandar al ancho de trabajo, recortar al límite del lote. Nunca se aplican solas. Ves el antes y el después, y confirmás.

El remuestreo es el que resuelve el cambio de plataforma. Si una prescripción dibujada con celdas de 4 m para un dron la va a aplicar un equipo de 24 m de botalón, el barral no puede dar una dosis distinta dentro de su propio ancho: la promedia solo, y lo aplicado deja de ser lo que dice el mapa. Al remuestrear, el mapa se rehace sobre una grilla de tu ancho de trabajo: cada celda queda con una sola dosis y las vecinas de igual dosis se unen, así que salen zonas limpias y no una grilla a la vista. Los pedacitos sueltos desaparecen porque dejan de existir, no porque se borren. La superficie crece un poco, porque una celda cubre también lo que adentro de ella no tenía prescripción, y eso lo ves en el cuadro de costos antes de confirmar. Si tenés el límite del lote cargado, el resultado se recorta contra él y el borde del trabajo sigue siendo el del lote.

Qué dosis queda en cada celda lo elegís vos, y hay tres tarjetas, cada una con su costo a la vista:

- **La mayor.** Sube el producto total. Para un herbicida, donde quedarse corto cuesta más que pasarse.
- **La menor.** Lo baja. Para un insumo caro, o un producto que no querés que llegue a donde no corresponde.
- **La que más cubre.** La dosis que ocupa más superficie dentro de la celda. Es la que conserva mejor la forma del mapa y la que conviene casi siempre.

Ninguna de las tres inventa una dosis: el valor que sale ya estaba en tu mapa. Si traía tres clases, sigue trayendo tres.

Reducir a tres dosis funciona igual: junta las parecidas en tres grupos y elegís si cada grupo queda con su dosis mayor, con la menor o con la que más cubre. Nunca con un promedio.

Cualquier reparación se puede deshacer. Y si después de reparar cambiás un dato con el que se calculó —la columna, el equipo, el archivo, el ancho, el límite—, la reparación se saca sola, el mapa vuelve a ser el del archivo y la app te avisa: si la necesitás, aplicala de nuevo. Lo mismo con un aviso que ya habías confirmado: si cambia lo que dice, te lo vuelve a preguntar.

Si cambiás algo después de exportar, volvé a exportar: los archivos que ya sacaste no tienen ese cambio, y la app te lo avisa.

### Mapas de manchones {#manchones}

**Mirá la fila «Dosis distintas» en el cuadro de costos.** Te dice cuántos valores de dosis quedan después de reparar. Muchos monitores tienen un tope de clases, así que es la cifra que decide si el archivo le va a entrar al equipo.

Para eso está **agrandar los manchones al ancho de trabajo**. Cada zona más angosta que tu ancho crece hasta alcanzarlo, centrada en el mismo lugar, y las que quedan pisándose con la misma dosis se funden en una. Las que ya eran más anchas no se tocan. Si quedan pisándose dos de dosis distinta, la app te lo marca antes de aplicarla: ahí no hay una dosis definida.

El motivo es simple: un equipo no coloca menos que su franja. Pasar con 7 m de ancho por encima de un manchón de 4 m trata 7 m, no 4. Antes de agrandar, el archivo decía una cosa y la máquina iba a hacer otra; después dice lo que de verdad va a pasar. Suma superficie y suma producto, y las dos cifras están a la vista antes de aplicar.

**Acá no se borra nada.** Los pedacitos que deja el recorte contra el límite no se eliminan: toman la dosis de la zona grande más cercana y se funden con ella. La superficie se conserva entera y lo que baja es la cantidad de objetos, que era el problema de llevarlos al monitor. Un pedacito no es basura, es lote.

### Cómo quedó el lote {#como-quedo}

Después de aplicar una reparación aparece el mapa con el resultado. Las cifras de la tabla pueden dar todas razonables y el lote quedar partido igual, y eso en una tabla no se ve. Mirá el mapa antes de seguir: desde esa pantalla todavía podés deshacer.

## Modo experto {#modo-experto}

Es para quien sabe lo que hace y necesita salirse del camino normal. Se activa desde el menú y se desactiva cuando quieras. Al recargar la página vuelve a estar apagado.

**Qué te deja hacer.**
- Seguir pese a un bloqueo. La excepción es un mapa en metros: hay que pasarlo a WGS84 sí o sí.
- Exportar el límite del lote aunque tenga un problema.

**Qué cambia.** Aparece un marco negro y el aviso «Registrando decisiones». Cada decisión queda en la bitácora y en el informe, con el motivo si lo escribís.

**Qué nunca cambia.** La bitácora no se apaga. Las huellas de los archivos se calculan siempre. El recuadro «Probá parado» sigue en la exportación.

**Si no lo usás, también queda documentado.** El informe dice «Modo experto: no usado». Y registra igual lo que decidiste: advertencias confirmadas, reparaciones aplicadas, rechazadas o deshechas.

Si saltaste un bloqueo, el informe lo muestra arriba de todo.

## Llevarlo al equipo {#llevarlo-al-equipo}

- **Pendrive.** Usá uno que tu monitor lea; revisá en su manual el formato que pide (muchos piden FAT32). La app crea la carpeta y los nombres que pide ese equipo. Expulsalo desde el sistema antes de sacarlo.
- **MicroSD.** Es el caso de los drones. Se guarda en la carpeta que indica el perfil.
- **Compartir.** En el celular se abre el menú de compartir, para mandarlo por mail o a otra app.
- **Descargar.** Baja un .zip con todo. Según el navegador, la app puede guardar directo en el pendrive; si no, descargá y copiá.

### Equipos ISOBUS: la carpeta TASKDATA {#isoxml}

Si tu equipo acepta ISO-XML, además del shapefile sale una carpeta **TASKDATA** con un archivo `TASKDATA.XML` adentro. Son dos caminos para la misma prescripción: el shapefile entra por la carpeta que lee el monitor, el TASKDATA por el controlador de tareas ISOBUS. Usá el que pidan tu terminal y tu implemento. Hay terminales que leen el TASKDATA solas: si vas a usar el shapefile, no lo copies.

El ISO-XML es una norma, no el formato de una marca. Pero la norma permite dibujar las zonas de dos maneras, con polígonos o con una grilla, y acá salen con polígonos. En las guías de dos terminales que revisamos, el mapa es siempre una grilla (un archivo `.bin`). Antes de contar con el TASKDATA, probalo parado.

Cuatro casos en los que **no** sale, y el informe te dice cuál fue:

- **La prescripción tiene más de 254 zonas.** No es un límite nuestro: el formato numera las zonas con un solo byte. Las reparaciones que juntan o agrandan zonas lo bajan.
- **La dosis está en semillas por metro.** Para ese formato habría que convertirla a milímetros entre semillas, y eso cambia lo que el mapa significa. Esa decisión es tuya, no nuestra.
- **El archivo lleva dos productos.** Por ahora el ISO-XML sale con uno solo. El shapefile lleva los dos.
- **Una dosis no entra en el formato.** Es muy grande, o tan chica que ahí quedaría en cero.

En los cuatro casos el shapefile sale igual.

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
- **La columna sale con otro nombre.** Si el equipo espera uno, la app la escribe con ese al exportar, con las mismas dosis. El informe y la hoja de prueba dicen cómo quedó.
- **El total da miles de litros.** Casi siempre es la unidad: la columna estaba en mL/ha y se leyó como L/ha.
- **El mapa tiene más polígonos de los que acepta el monitor.** Por ejemplo, el Cuffia AG9500 acepta 50. En Reparaciones ves qué cuesta cada opción.
- **El monitor aplica donde no debería.** Falta definir la dosis fuera de zona.
- **Algunos monitores no cortan la sección donde esperás.** Es otro motivo para probar parado.

- **El límite y la prescripción no coinciden.** Casi siempre es un sistema de coordenadas mal declarado, ejes invertidos o un límite de otro lote.
- **El mapa está en UTM o en Gauss-Krüger.** Esos sistemas están en metros y los monitores leen grados, así que la app lo bloquea. En Reparaciones, «Reproyectar a WGS84» lo pasa a grados sin cambiar la superficie ni la dosis. Mientras esté en metros, lo que mide en el terreno queda sin revisar; se revisa apenas lo pasás. Si la app no puede convertir ese sistema, te lo dice: exportalo en WGS84 desde el programa donde lo armaste.
- **El mapa queda corrido unos 100 m.** Puede ser el datum: un archivo en Campo Inchauspe leído como WGS84. Pedí el archivo en WGS84, POSGAR 2007 o SIRGAS 2000.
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
