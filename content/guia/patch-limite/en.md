---
lang: en
tipo: guide patch (field boundary)
version: 0.2.2
aplica-a: content/guia/en.md
nota: First translation, pending native review (P-17). New section with id `limite-del-lote` (the 16th), to insert after `cargar-el-archivo`. Three small edits to existing sections. Section ids are the same in the three languages. KMZ depends on P-28.
---

## NEW SECTION (insert after `cargar-el-archivo`)

## Field boundary (optional) {#limite-del-lote}

The field boundary is the outline of the field where you will apply. Loading it is optional. Without it, the rest of the review works the same.

**What it checks**

- That the boundary and the prescription are in the same place. If they do not match, it may be another field, a wrongly declared coordinate system or swapped axes.
- That there is no rate outside the field.
- That there is no rate over exclusions: ponds, houses, woodland, power lines.
- How many hectares you treat out of the hectares in the field.

**Formats we accept**

- **Shapefile:** the .shp and the .prj, loose or inside a .zip. The .shx and the .dbf are not needed for the review.
- **KML:** a .kml or a .kmz. Coordinates are read as longitude and latitude (WGS84).
- **GeoJSON:** a .geojson or a .json. It is read as longitude and latitude (WGS84); if the file declares another system, we respect it.

The prescription, for now, is accepted only as a shapefile.

**How to load it**

- In the File step, in the "Field boundary (optional)" box. The same ways work as for the prescription: choose files, drag and drop or upload a .zip.
- If you forgot, you can add it later from Review, with "Add the boundary".
- The files never leave your device. If a KML has links to images or to other files on the internet, we do not download them.

**What we read from the file.** Only the polygons. Points, lines and links are ignored, and we tell you how many there were.

**If you drew a route instead of a polygon.** We offer to turn it into a polygon and show you the resulting area. You confirm it.

**Polygons inside others.** If the file has a polygon inside another, we ask whether it is an exclusion (for example, a pond) or a separate field. If it has several fields, you choose the ones for this job. Your answers are logged.

**If the boundary has problems.** A boundary with errors does not stop the prescription. You can fix it and load it again, or continue without a boundary. If you continue without it, it is noted in the log and at the very top of the report.

**If the prescription leaves the field.** We show how many hectares and how much product fall outside. Clipping to the boundary or removing the rate over an exclusion changes hectares and rates: you see the before and after with its cost and you confirm it. Nothing is applied on its own.

**What goes in the report.** If you loaded it, the summary and the results. If not, the report says "Not loaded" and lists the checks that were not done.

**What it does not do.** It does not draw boundaries for you. It does not check buffer distances or regulations: it only sees the exclusions you loaded.

## EDITS TO EXISTING SECTIONS

### `que-necesitas` (add one bullet at the end of the list)

- Optional: the field boundary, as a shapefile, KML or GeoJSON.

### `errores-frecuentes` (add four bullets)

- **The boundary and the prescription do not match.** It is almost always a wrongly declared coordinate system, swapped axes or a boundary from another field.
- **The map is shifted by about 100 m.** It may be the datum: a file in Campo Inchauspe read as WGS84. Ask for the file in WGS84 or POSGAR 2007.
- **There is rate over a pond or a house.** Load the boundary with the exclusions and check the finding before applying.
- **The KML or the GeoJSON does not load.** Check that it has polygons (not only points or lines) and that the coordinates are in degrees.

### `limites` (add one sentence)

It does not check buffer distances or application regulations. It only sees the exclusions you loaded.
