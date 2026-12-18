# Conversor de prescripciones

**Español** · [English](README.en.md) · [Português](README.pt-BR.md)

Web app gratuita e instalable que **convierte una prescripción de aplicación variable
para el equipo que la va a aplicar**, y te dice qué puede fallar antes de que salgas
al lote.

**Todo se procesa en tu dispositivo.** Sin cuentas, sin historial, sin analítica, sin
servidor. El archivo de tu lote no sale del navegador.

Una herramienta de **Espinal** · territorio en datos.

## Para qué es

Una prescripción de dosis variable casi nunca se arma en el monitor. Sale de un SIG
—QGIS, ArcGIS—, de un mapa de rinde, de una zonificación, del informe de un asesor.
Y ahí empieza el problema: **el archivo que sale del SIG no es el archivo que el
monitor espera.**

Cada marca pide lo suyo, y el SIG no tiene cómo saberlo, porque no sabe a qué equipo
va. Un Trimble FMX busca la prescripción en la carpeta `AgGPS/Prescriptions`. Otro
equipo quiere la columna de dosis con un nombre exacto, o el nombre del archivo
corto, o los litros por hectárea y no los metros cúbicos.

Lo que pasa entonces es una de tres: el monitor no abre el archivo; lo abre y no
encuentra la dosis; o —la peor— lo abre, encuentra algo y aplica otra cosa. Las tres
se descubren con la máquina encendida y alguien esperando.

**Esta herramienta convierte y revisa.** Cargás el shapefile, elegís el equipo, y
sale el archivo con la carpeta, el nombre, la columna y la unidad que ese equipo
pide, más un informe de auditoría. Si el archivo te lo mandaron
y solo querés saber si va a andar en tu monitor, lo revisa sin convertir nada.

Antes de dejarte exportar revisa 35 cosas: el sistema de coordenadas, los nombres de
los campos, los vértices de cada polígono, las unidades, las dosis fuera del rango
del equipo, el balance de producto y el límite del lote. Once de esas 35 miran el
límite, así que corren solo si lo cargás, y dos piden un dato que no sale de ningún
perfil —el ancho de trabajo y el escalón del controlador de caudal— porque dependen
del implemento y de la máquina, no del modelo de monitor. Lo que no se puede verificar
porque el perfil del equipo no declara el dato **no cuenta como aprobado**: se
informa aparte. Y ninguna reparación que cambie una superficie o una dosis se aplica
sola: se muestra el antes, el después y el cambio, y la aplicás vos.

Se usa donde hace falta: **instalada y sin conexión.** Al lado de la máquina casi
nunca hay señal.

## Lo que no hace

- **No define dosis, productos ni momentos de aplicación.** Eso lo decide el
  productor o su asesor. Esta herramienta traduce y audita lo que ya decidiste; no
  aconseja.
- **No reemplaza la prueba parado en el monitor.** Por eso exporta la hoja «Probá
  parado»: el archivo puede estar impecable y el equipo igual hacer algo distinto.
- **No adivina el sistema de coordenadas.** Si el `.prj` falta o no se entiende, te
  lo pregunta; nunca lo supone.
- **No inventa datos de equipos.** Cada campo de cada perfil lleva su fuente, y un
  perfil nunca arranca «Verificado».

## Estado

En construcción. Están hechos:

- **M0 (base):** repositorio, licencia, tipografías dentro de la app, tres idiomas
  con prueba de paridad, política de seguridad de contenido y CI.
- **M1 (cáscara y flujo):** los 7 pasos, portada, cajón de guía y guía completa,
  aportes, bloque de Espinal, y las pasadas como indicador de avance.
- **M2 (lectura de archivos):** lee shapefile de verdad, suelto o en .zip, detecta
  qué archivo falta, lee el sistema de coordenadas sin adivinarlo nunca, calcula
  superficies geodésicas y huellas SHA-256, y dibuja la vista previa con la rampa
  de dosis, norte y escala. El lector de shapefile es propio, sin dependencias.

- **M3 (motor de auditoría):** las reglas de auditoría, cada una con prueba
  de un caso que bloquea y otro que pasa. Los perfiles de equipos viven en
  `data/perfiles/` con su fuente y su estado de verificación, y se validan al
  cargarse. Una regla que no se puede verificar porque el perfil no declara el dato
  **no cuenta como aprobada**: se informa aparte.

- **M4 (reparaciones, bitácora y modo experto):** cada reparación se calcula sobre
  una copia y muestra el antes, el después y el cambio de las seis cifras del
  presupuesto de error **antes** de aplicarse. Si es técnica o no **se mide**, no se
  declara. La bitácora encadena huellas SHA-256, así que editar o quitar una entrada
  se nota. Apagar el modo experto devuelve los bloqueos salteados y lo registra.

- **El límite del lote (M1b a M4b):** opcional. Se carga en shapefile, KML, KMZ o
  GeoJSON, se clasifica por contención y no por orientación, y se mide contra la
  prescripción en una proyección métrica local. Sin límite, las reglas que lo
  necesitan quedan **no evaluadas**, no aprobadas.

- **M5 (exportación e informe):** escribe la prescripción con la carpeta, el nombre y
  la columna que pide cada equipo, el informe en PDF y JSON, y la hoja imprimible
  «Probá parado». El mapa de prueba de cinco figuras sale solo si se pide, y a la
  raíz: adentro de la carpeta de la receta se confunde con la prescripción. Mismas
  entradas y mismo perfil dan las mismas huellas.

- **M6 (verificación):** los sellos bajan solos si el firmware declarado no es el
  probado o si la prueba quedó vieja, el perfil lleva huella, el paso 1 dice qué no
  se va a poder verificar con ese equipo, y el paso 7 arma la propuesta de
  verificación para mandar al repositorio.

- **M7 (publicación):** instalable y funciona sin conexión (manifiesto y service
  worker propios, sin bibliotecas), términos de uso dentro de la app en los tres
  idiomas, y política de seguridad en `SECURITY.md`.

- **M8 (varios productos):** siembra y fertilización en el mismo archivo, con dosis
  que no están correlacionadas. Cada producto lleva su columna, su unidad y su total,
  y ninguna cifra de uno se mezcla con la del otro.

- **M9 (conversor confiable):** el datum decide si reproyectar sirve de algo
  medido contra `proj4`, que solo cambia el datum si el `.prj` trae los
  parámetros y sin ellos devuelve el punto donde estaba. La unidad se convierte con el
  antes y el después a la vista, y la cuenta sale del mismo factor con el que se
  calcula el total. El perfil de un equipo que no está en la lista se arma **desde un
  archivo que ya anduvo en él**, leyendo lo que el equipo aceptó y nunca como límite.
  Y la misma prescripción se exporta para varios equipos en una pasada, sin recargar
  nada y con la bitácora entera.

Falta lo que no decide el código: las fuentes de los datos que los perfiles todavía
no declaran y la verificación en equipos reales.

## Comandos

```bash
npm install          # instalar (versiones exactas, npm ci en la CI)
npm run dev          # servidor de desarrollo
npm run build        # paquete de producción en dist/
npm test             # pruebas, incluida la paridad de los tres idiomas
npm run typecheck    # tipos
npm run licencias    # revisión de licencias de las dependencias
npm run red          # cero orígenes externos en dist/ (correr después de build)
npm run verificar    # todo lo anterior, en orden
node scripts/icono.mjs   # regenera los íconos de la app instalable
```

## Pruebas

Las pruebas viven en `tests/`, una por tema, y se corren con **vitest**:

```bash
npm test                 # todas, una vez
npm test reglas          # solo las que tienen «reglas» en el nombre del archivo
npm run test:watch       # se vuelven a correr solas al guardar un archivo
```

Están en `tests/*.test.ts`, en el mismo idioma que el código, y **cada una explica
arriba qué fija y por qué**: no son una lista de comprobaciones sino el registro de
lo que no tiene que volver a pasar. Varias nombran el error que les dio origen.

Los datos que usan los arma el código, no hay archivos de clientes en el
repositorio: la geometría sale de `tests/fixtures/limites.ts` y los shapefile se
escriben con el escritor del propio proyecto, así que una prueba que falla se puede
reproducir sin tener el archivo de nadie.

### Probar con tus propios archivos

`archivos-locales/` es para eso. Poné ahí un shapefile —o el `.zip`— y:

```bash
npm test archivos-locales
```

Imprime una ficha por archivo: coordenadas, con qué codificación se leyó el texto,
geometrías, superficie y columnas. Con la carpeta vacía la prueba se saltea.

**Lo que pongas ahí no se versiona nunca** (está en `.gitignore`). Las instrucciones
completas, y qué revisa y qué no, en `archivos-locales/LEEME.md`.

## Instalación y uso sin conexión

Es una PWA: desde el menú del navegador, «Instalar» o «Agregar a la pantalla de
inicio». Después abre sin conexión, que es donde se usa: al lado de la máquina.

El service worker guarda **la app**, no los archivos de nadie. Se genera en el build
con la lista exacta de archivos (`vite.config.ts`), y solo responde pedidos GET del
mismo origen.

## Documentos

| Qué | Dónde |
|---|---|
| Guía de uso, los tres idiomas | `content/guia/` |
| Términos de uso, los tres idiomas | `content/legal/` |
| Cómo agregar un perfil de equipo | `data/perfiles/LEEME.md` |
| Perfiles de equipos | `data/perfiles/` |
| Probar con tus propios archivos | `archivos-locales/LEEME.md` |
| Seguridad | `SECURITY.md` |

Los documentos de diseño del proyecto —producto, interfaz, plan y registro de
decisiones— no se publican. Lo que hace falta para entender, compilar y modificar el
programa está acá, que es lo que pide la AGPL.

## Licencias

Copyright (C) 2026 Gonzalo Amieva García

Este programa es software libre: podés redistribuirlo y modificarlo bajo los términos
de la GNU Affero General Public License publicada por la Free Software Foundation, en
su versión 3. Se distribuye con la esperanza de que sea útil, pero **SIN NINGUNA
GARANTÍA**; ni siquiera la garantía implícita de COMERCIABILIDAD o APTITUD PARA UN
PROPÓSITO PARTICULAR. Mirá la GNU Affero General Public License para más detalles. El
texto completo está en `LICENSE`, y si no, en <https://www.gnu.org/licenses/>.

Contacto: contacto@espinal.com.ar

- **Código:** AGPL-3.0-only (`LICENSE`), con licencia comercial opcional. Quien ofrezca
  una versión modificada como servicio tiene que ofrecer su fuente a los usuarios.
- **Datos de perfiles de equipos:** CC BY 4.0.
- **Tipografías:** Barlow Condensed y Atkinson Hyperlegible Next, las dos bajo
  SIL Open Font License 1.1 (`public/licencias/`).

## Contribuir

Lo más valioso es una **verificación de monitor**: probar un archivo exportado en un
equipo real y contar qué pasó. La app arma la propuesta sola, en el paso 7: trae el
equipo, la versión del perfil y lo que viste en la pantalla, y no lleva nada de tu
archivo ni de tu lote.

Para eso, y para cualquier otra cosa, están los issues del repositorio. Para un
problema de seguridad, `SECURITY.md`.
