---
title: Perfiles semilla y hallazgos de la investigación
status: datos de partida; ninguno está verificado en un monitor
version: 0.2
fecha: 2026-11-18
relacionados: [el esquema del perfil, en `src/profiles/esquema.ts`]
tags: [perfiles, monitores, formatos, fuentes]
---

# Perfiles semilla

Datos de partida para los perfiles de `data/perfiles/`. Vienen de la investigación de la conversación (guías de formatos por monitor, manuales y foros). **Ninguno fue probado en un monitor real.** Reglas:

- Todo dato lleva fuente y estado. Lo que no tiene fuente queda vacío, no se completa.
- Un perfil nunca arranca como «Verificado» ni «Confirmado». El estado inicial es «Documentado» o «Discrepante».
- Las fuentes citadas son hechos de formato (carpetas, límites, requisitos), sin copiar textos ni capturas de los proveedores.
- Esquema del perfil: `src/profiles/esquema.ts`, que es el que valida cada uno.

## Perfiles para v0.1

| Perfil | Salida | Dónde va | Requisitos | Límite o regla | Estado inicial | Qué falta |
|---|---|---|---|---|---|---|
| **Trimble FMX / TMX-2050** | Shapefile | Carpeta `AgGPS/Prescriptions` | Desbloqueo de dosis variable en el monitor; factor de escala 1 | Sin límite relevado | **Discrepante**: para GFX/PIQ algunas fuentes indican `AgData/Prescriptions` | Confirmar el modelo exacto del monitor de Fraga (P-16) |
| **DJI Agras T100** | Shapefile (EPSG:4326) según fuentes de T10, T20P y T30 | Tarjeta microSD | App y firmware al día. Para T10, T20P y T30 se citó firmware 01.00.0602 y app 5.5.3 | Sin dato específico del T100 | **Discrepante**: un usuario (2024) reporta que el T40 solo acepta .djitiles generados por DJI Terra | Todo lo del T100 (P-15) |
| **Monitor local** | A definir | A definir | A definir | A definir | Sin perfil | Elegir el monitor (P-02). Sugerencia: Plantium S-BOX |

## Otros perfiles ya investigados (para v0.2 y v0.3)

| Perfil | Hallazgo | Estado inicial |
|---|---|---|
| Abelardo Cuffia AG9500 | Máximo 50 polígonos por prescripción. Carpeta de destino por confirmar. (AG Fusion y FGS: máximo 100) | Documentado |
| Agrotax Fusion Pro (Abelardo Cuffia) | **(perfil armado, 29-12-2026)** Shapefile suelto en la raíz del pendrive o la tarjeta SD. El equipo deja elegir la columna y tiene un factor de conversión. Semilla en sem/m, fertilizante en kg/ha y en números enteros. La guía tiene la portada del Fusion Pro y nombra al FGS Black adentro. **El máximo de 100 de la fila de arriba no se le cargó**: es de «AG Fusion y FGS», no tiene documento y nada dice que valga para este modelo | Documentado |
| Müller Touch 800 y 1200 | Carpeta `SHP`. Requiere licencia ISOBUS-TC | Documentado |
| TopXGun | Carpeta `TopXGun` con Shapefile; Rx con .tif. App 8.8.4 o superior y firmware 15.05.12 o superior | Documentado |
| Plantium S-BOX | Shapefile genérico en la raíz del pendrive; el monitor deja elegir la columna de cada atributo | Documentado |
| Case Pro 600 y 700 | **Pro 700 (perfil armado, 16-12-2026):** carpeta `Shapefile` creada en la raíz del pendrive, con S mayúscula y sin «s» final; adentro `.shp`, `.shx` y `.dbf`, el `.prj` opcional. Lee del pendrive y no de tarjeta SD. Acepta shapefile o `.CN1` en ISO-XML; con software viejo el shapefile tiene que ir adentro de un `.cn1`. La misma fuente cubre el New Holland Intelliview 4. **No hay fuente del nombre de la columna de dosis ni de la unidad**: solo un posteo de foro con `Tgt_Rate_L`, `Target_Rat` y `Target_Rat_1` exportados desde SMS, que el propio autor no sabe interpretar, así que no se carga. Pro 1200: `Shapefile` o ISO-XML. Un reporte de foro: sección sin cortar en el Pro 700 | **Discrepante**: la página del Pro 700 dice versión 30 o superior y la tabla comparativa dice que «Import 2» es de la 32 o superior |
| DJI Agras T70P | **(perfil armado, 16-12-2026)** Pix4D lo nombra entre los modelos con aplicación variable y entre los de la generación actual que vuelan varios polígonos seguidos en una misión. La exportación VRA arma una carpeta `DJI` con `ShapeFile` (el límite) y `Rx` (un .tiff con las dosis); va en microSD y se importa desde el control con origen «Other» y unidad «ha». El nombre oficial es **T70P**, no «T70». **No se copió nada del T100**: ni EPSG:4326, ni L/ha, ni que el cero sea «no aplicar», ni que el límite no admita huecos, porque eso lo verificó Gon en un T100 y no en este equipo. El manual oficial (dl.djicdn.com, T70P_User_Manual_v1.0_en.pdf) pesa más de 10 MB y quedó sin leer: es la próxima fuente | Documentado |
| John Deere GreenStar 2600 | Requiere convertir a .fdShape con JD Rx Converter (versión 2009, solo Norteamérica y Australia); carpeta `GRX`; máximo 30 archivos por tarjeta | Documentado |
| John Deere GS3 2630 y Gen 4 | Carpeta `Rx`; WGS84 sin proyectar en el 2630 | Documentado |
| Raven Viper 4 | Sin carpeta obligatoria; WGS84; mismo nombre base para .shp, .shx y .dbf; límite por vértices. Reporte de foro: falla con muchos vértices | Documentado |
| Topcon X35 (fw 5.02.33 o superior) y X40 | Carpeta `VRC` en mayúsculas | Documentado |
| Stara Topper 5500 | Carpeta `Dados/Mapas` en el pendrive; alternativa por nube con la Telemetría Stara (gratuita) | Documentado |
| ControlAgro CAS 4500 y 5100 | CAS 4500 requiere software MHS (.SFV). CAS 5100: formato «Stara (Shapefile)» que pide separación entre surcos en cm | Documentado |
| TIM CS Oro | Requiere proMAP con código de activación del fabricante; salida .srm | Documentado |
| Precision Planting 20/20 Gen 2 y 3 | Carpeta `SendTo2020`; nombres de hasta 63 caracteres | Documentado |
| CLAAS Cebis / CEMIS | ISO-XML (TASKDATA) o shapefile; en una prueba el shapefile requirió una tarea creada antes | Documentado |
| AGCO C2100 y C3000 | TASKDATA en la raíz | Documentado |
| XAG, ABZ y Hylio | XAG: JSON propio (app One 5.8 o superior). ABZ: remuestreo a 8 m. Hylio: solo GeoJSON de límites; dosis en la app | Documentado |

## Ejemplo de perfil (forma, no datos finales)

```yaml
id: trimble-fmx-tmx2050
version: 0.0.1
marca: Trimble
modelos: [FMX, TMX-2050]
tipo: monitor
operaciones: []        # sin dato
salida:
  formato: shapefile
  carpeta: AgGPS/Prescriptions
geometria:
  crs: sin-dato
  multiparte: sin-dato
  limite: null          # sin dato: no inventar
atributos:
  factor_escala: 1
requisitos_externos:
  - desbloqueo de dosis variable
fuentes:
  - tipo: guia-de-formatos
    nota: el GFX/PIQ aparece con otra carpeta en otras fuentes
verificacion:
  estado: discrepante
  pruebas: []
```

## Fuentes principales

- VRAFY, guía de formatos de pantallas: https://vrafy.helpjuice.com/prescription-formatting/common-display-prescription-formatting-guide
- Pix4D, exportación a monitores: https://support.pix4d.com/hc/en-us/articles/360038644731
- Pix4D, DJI Agras: https://support.pix4d.com/hc/en-us/articles/360019956578
- Pix4D, TopXGun: https://support.pix4d.com/hc/topxgun-article-pix4dfields
- Pix4D, ABZ: https://support.pix4d.com/hc/how-to-export-prescriptions-for-abz-spraying-drones-pix4dfields
- John Deere, Rx Converter (guía de usuario): https://www.deere.com/assets/pdfs/region-1/stellarsupport/jdrx_userguide.pdf
- Müller, ISOBUS-TC: https://www.dammann-technik.de/upload/me-ba-isobus-tc-touch-v2006-en.pdf
- GeoPard, exportación: https://docs.geopard.tech/geopard-tutorials/product-tour-web-app/export-download

#perfiles #monitores #formatos #shapefile #trimble #dji-agras #prescripcion-vra
