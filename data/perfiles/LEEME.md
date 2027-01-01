# Perfiles de equipos

Un archivo por perfil. Los datos salen de `data/perfiles-semilla/perfiles-semilla.md`
y de ningún otro lado.

**Datos bajo CC BY 4.0** (D-05).

Una verificación llega como issue del repositorio: la app arma la propuesta sola en
el paso 7, con el equipo, la versión del perfil, su huella y qué se vio en la
pantalla. Quien revisa comprueba que el dato nuevo tenga fuente y que el sello no
suba más de lo que la prueba sostiene. Con **dos pruebas independientes** que
coinciden, el perfil pasa a «Confirmado».

## Reglas que no se rompen

1. **Todo dato lleva fuente.** Si no hay fuente, el campo **no se pone**. No se
   completa con un valor razonable, ni se copia de un modelo parecido de la misma
   marca. Un campo ausente hace que la regla que lo necesita informe «no se pudo
   verificar», que es la verdad.
2. **Ningún perfil arranca como «Verificado» ni «Confirmado».** Eso exige la prueba
   parado en un monitor real, con foto o captura, versión de firmware, fecha y quién
   probó. El estado inicial es `documentado` o `discrepante`.
3. **`discrepante` lleva explicación.** Si dos fuentes se contradicen, el perfil dice
   en qué, y la app muestra las dos versiones.
4. **No se copian textos ni capturas de los manuales.** Solo hechos de formato:
   carpetas, límites, requisitos.

`npm test` falla si un perfil rompe alguna de estas reglas.

## Estado de los perfiles

Comparados contra las fuentes publicadas el 30-12-2026; los dos John Deere, el 01-01-2027. «Discrepante» quiere decir que
las fuentes no coinciden en algo que cambia el archivo; el perfil dice en qué, y la app
lo muestra en el paso 1.

| Perfil | Estado | Qué falta |
|---|---|---|
| Abelardo Cuffia AG9500 | documentado | Versión de software de la prueba, columna y tope de tamaño |
| Agrotax Fusion Pro | documentado | Tope de polígonos |
| DJI Agras T100 | documentado | Un documento de DJI con la carpeta y el formato |
| DJI Agras T70P | discrepante | Probar un `.shp` con dosis: la guía habla de `.tiff` |
| TopXGun | discrepante | Lo mismo, y qué modelos admiten dosis variable |
| XAG | documentado | Un archivo exportado de verdad: hoy la app no escribe su formato |
| Case IH AFS Pro 700 | discrepante | Probar el TASKDATA con polígonos: la guía habla de `.bin` |
| Müller-Elektronik Touch 800 / 1200 | documentado | Tope de polígonos, y un manual del Touch 1200 |
| Trimble FMX / TMX-2050 | discrepante | La carpeta del TMX-2050 |
| John Deere Gen 4 / G5 | documentado | Tope de polígonos, y qué pantallas traen prescripciones |
| John Deere GreenStar 3 2630 | documentado | La unidad de siembra en métrico y qué hace con la dosis cero |

El AG9500 es el caso de ejemplo del proyecto: 312 polígonos contra un límite de 50.

## Datos que cambian según la tarea o el equipo

- **Unidad de la dosis.** Si es una sola, `atributos.unidad`: vale para las tareas de
  `operaciones` y para ninguna otra. Si cambia, `atributos.unidadPorTarea`, por ejemplo
  `{ "siembra": "sem/m", "fertilizacion": "kg/ha" }`. Va una de las dos, no ambas. La
  tarea sin unidad queda sin verificar. Si el equipo acepta más de una unidad
  para la misma tarea, no se declara ninguna: declarar una frenaría la otra.
- **Dosis en números enteros.** `atributos.dosisEntera` solo si una fuente dice que ese
  equipo los pide: `true` para todas las tareas, o la lista de las que los piden, por
  ejemplo `["fertilizacion"]`. Sin el dato salen dos decimales como mínimo.

## Cómo agregar un dato

Con su fuente en el mismo cambio: tipo (`manual`, `guia-de-formatos`, `foro`,
`prueba-propia`), nombre, enlace y fecha. Subí la `version` del perfil.

Un dato que el perfil no declara no es un agujero silencioso: el paso 1 lista qué reglas
quedan sin correr por cada campo que falta, y el informe las repite una por una.
