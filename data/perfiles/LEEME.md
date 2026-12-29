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

## Estado de los perfiles de v0.1

| Perfil | Estado | Qué falta |
|---|---|---|
| Trimble FMX / TMX-2050 | discrepante | El modelo exacto del monitor de Fraga (P-16) |
| DJI Agras T100 | discrepante | Todo lo específico del T100 (P-15) |
| Monitor local | **sin perfil** | Elegir el monitor (P-02) |

Los otros cinco (Cuffia, Müller, TopXGun, Case IH AFS Pro 700 y DJI Agras T70P) están
investigados pero
no son de v0.1. El Pro 700 entró el 16-12-2026 con la carpeta y el medio documentados y
los atributos de dosis vacíos, que es lo que no tiene fuente. El T70P entró el mismo día,
con las carpetas de la serie T y sin copiarle nada al T100.
El Fusion Pro entró el 29-12-2026 desde una guía de carga: unidad por tarea, elección de
columna y fertilizante en números enteros. No tiene fuente del límite de polígonos.
Cuffia está acá porque es el caso de ejemplo del proyecto: 312 polígonos contra
un límite de 50.

## Datos que cambian según la tarea o el equipo

- **Unidad de la dosis.** Si es una sola, `atributos.unidad`: vale para las tareas de
  `operaciones` y para ninguna otra. Si cambia, `atributos.unidadPorTarea`, por ejemplo
  `{ "siembra": "sem/m", "fertilizacion": "kg/ha" }`. Va una de las dos, no ambas. La
  tarea sin unidad queda sin verificar.
- **Dosis en números enteros.** `atributos.dosisEntera` solo si una fuente dice que ese
  equipo los pide: `true` para todas las tareas, o la lista de las que los piden, por
  ejemplo `["fertilizacion"]`. Sin el dato salen dos decimales como mínimo.

## Cómo agregar un dato

Con su fuente en el mismo cambio: tipo (`manual`, `guia-de-formatos`, `foro`,
`prueba-propia`), nombre, enlace y fecha. Subí la `version` del perfil.

Un dato que el perfil no declara no es un agujero silencioso: el paso 1 lista qué reglas
quedan sin correr por cada campo que falta, y el informe las repite una por una.
