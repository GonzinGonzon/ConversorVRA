---
lang: en
tipo: guía completa
version: 0.2
nota: Section ids (in braces) are identical across the three languages. Do not change them. First translation; review by a native speaker pending.
---

## How it works {#como-funciona}

You load the map and pick your equipment. The app checks it against what that equipment asks for and shows you what needs fixing.

If a change alters hectares or rates, you see its cost before it is applied. None of that happens on its own.

At the end you take away two things: the file for the equipment and a report. If you
are going to test it parked, tick the box on Export and a test map comes out too.

1. Equipment: pick ground, drone or plane, what you are applying (spraying, fertilising or seeding), and the model.
2. File: load the prescription.
3. Data: confirm the column, the unit and what the rate represents. Here you can
   also enter, if you want, three things about the job that no file carries: the
   working width, your rate controller's step, and when the data you drew the
   prescription from was taken. Each one lets the app check one more thing. Leave
   them empty and nothing happens: those three go unchecked and the report says so.

   The data date changes nothing about the file, it just puts it in front of you.
   A prescription does not say how old the data behind it is, so an August map
   gets applied in November without anyone noticing. How much is too much depends
   on the crop and on what you measured, so we give you the figure and the call is
   yours.
4. Review: read what we found.
5. Repairs: accept or reject each proposal.
6. Export: choose where you take it.
7. Done: download the report.

## What you need {#que-necesitas}

- A prescription as a shapefile: the .shp, .shx, .dbf and .prj files, or a .zip that contains them.
- The model of the equipment you will apply with.
- A USB drive, a microSD card or your phone, to carry the file.
- The unit of the rate, and whether it is liters of mix or of product.

- Optional: the field boundary, as a shapefile, KML or GeoJSON.

## How to load the file {#cargar-el-archivo}

There are several ways. Use whichever is closest at hand.

- **Choose files.** Tap "Choose files" and select all four at once. On a phone, press and hold the first one, then tap the others.
- **Drag and drop.** On a computer, drag the files or the folder onto the box.
- **Upload a .zip.** If the map came compressed, load the .zip as it is. We open it on your device.
- **From your phone.** The system picker shows your downloads, your Drive and the files that arrived by email or WhatsApp.
- **From a USB drive or a microSD card.** Plug it in and pick the files from there. If your phone does not detect it, copy the files to Downloads and load them from there.
- **Try a sample.** From the home screen, "Try a sample" loads a sample map and leaves you on step 1 with the file already read: you just pick the equipment and keep going forward. When you later start a real job, the sample clears itself: it never gets mixed in with yours.

**If something is missing.** Without the .shp, .shx or .dbf the map cannot be read. Without the .prj we do not guess the coordinate system: ask whoever made the map for the file, or state which one it is. What you state is recorded in the report.

**If the table and the map do not have the same count.** There is no way to know which rate belongs to each polygon, so the app blocks it: export the shapefile from your GIS again. And if some polygons are marked as deleted but still in the file, it shows them on the map and asks you to confirm, because they count and are exported with their rate.

For now we accept shapefiles. The files never leave your device.

**If you see "You're back where you left off".** It means the phone closed the app while you were doing something else. The equipment and the data you had entered come back in place; the file does not, because it is never stored. Choose it again and carry on from where you were.

## Field boundary (optional) {#limite-del-lote}

**The boundary must be in the same coordinate system as the prescription.** This is the costliest mistake and the hardest to see: if the prescription is in degrees and the boundary in UTM (metres), the metres are read as degrees, the field lands somewhere else on the planet and everything reads as "outside the field". It happened with real files: 0 ha inside, 21 ha outside and a field of 36 thousand million hectares, with no error message at all. We now check it and, if they do not match, that boundary is neither used nor exported. We offer a button to put the boundary in the prescription's system; it moves the boundary, never the prescription, and it is recorded in the log. The same when the field area is impossible, in case the .prj lies or is missing.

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

**If the boundary has problems.** A boundary with errors does not stop the prescription: it is exported anyway, without the boundary, and Export and the report say so. You can fix it and load it again, or carry on like that. If the problem is the holes, you take them out in Repairs and they are kept as exclusions.

**If the prescription leaves the field.** We show how many hectares and how much product fall outside. Clipping to the boundary or removing the rate over an exclusion changes hectares and rates: you see the before and after with its cost and you confirm it. Nothing is applied on its own.

**What goes in the report.** If you loaded it, the summary and the results. If not, the report says "Not loaded" and lists the checks that were not done.

**What it does not do.** It does not draw boundaries for you. It does not check buffer distances or regulations: it only sees the exclusions you loaded.

## What you are applying {#tarea}

In step 1, between the equipment type and the model, you declare the task: spraying, fertilizing or seeding. We do not infer it from the unit you pick, because inferring it went wrong: liquid fertilizing is measured in L/ha just like spraying, and seeding in kg/ha just like fertilizing.

The task decides three things:

- **Which units are offered** in step 3. Only the ones for that task, not all of them at once.
- **Whether we ask about tank mix.** Seeding or fertilizing there is nothing to mix, so the column is the product and the question is not asked.
- **Whether the equipment has a documented prescription for that task.** If it does not, we flag it on the model card as you pick it, and it becomes a warning to confirm in Review.

That flag does not say the equipment cannot do the task. It says something more precise: **we found nothing documenting that it reads a rate map for that task**.

The difference is real. A DJI Agras T100 spreads seed and solid fertilizer, as DJI says on its own spec page. But in its manual the phrase "variable rate" appears exactly once, inside the spraying section, and the operation chapter has no spreading part. So: the machine seeds, and we have nothing to build it a seeding prescription it would actually read. Same with XAG, which documents variable rate for "pesticides, fertilizers or growth regulator" and never names seed.

That is why it warns instead of blocking. If you have tried it and it worked, write to us and we will add it with your case as the source.

## The prescription data {#datos}

- **Rate column.** The one with the amount per hectare. It must be numeric, with no blanks or negatives.
- **Unit.** The one in the column: L/ha, mL/ha or g/ha for spraying, kg/ha for fertilizing, seeds per hectare or per metre for planting. A mistake here changes every total.
- **Mix or product.** Whether the rate is liters of spray mix (as in many drones) or of product. The total depends on it.
- **Rate outside the zone.** What the equipment applies where the map has no data: zero, or the lowest rate in your map. If you leave it unset, it has to be set on the monitor.
- **Expected total.** Optional. If you enter it, we warn you when the calculation differs by more than 10%.

Example with invented numbers, 500 ha field: zone A, 80 ha at 3 L/ha is 240 L. Zone B, 120 ha at 1.5 L/ha is 180 L. Total: 200 ha treated and 420 L.

## Colors and marks {#colores-y-marcas}

**Status bands.** Every finding carries a band, an icon and a text. Color is never alone.

- Red, Blocks: you cannot continue until it is resolved.
- Yellow, Warns: you can continue, but you must confirm it before exporting.
- Blue, Informs: just so you know.
- Green, Ready: all in order.

The colors resemble those of agrochemical labels because those are the ones you already know. Here they say nothing about toxicity.

**When the app is thinking.** With large files, looking for polygons that overlap each other takes a few seconds. While it runs, a yellow band at the top says "We are calculating" and the continue and export buttons are off: one check is still missing, so the file is not fully reviewed and we do not let you move on as if it were. While it runs, the band shows how far along it is, as a percentage. It stays pinned at the top, so it does not disappear when you scroll down the page. When it finishes, the band turns green and disappears on its own. You can keep entering data meanwhile; the calculation runs apart and does not freeze the screen. If the calculation cannot be done for some polygons, Review shows it as a warning and you have to confirm it to export. It does not mean they are wrong, it means they could not be checked. "Show on the map" shows you which ones: check them in your GIS.

**Verification seals.** They sit next to the equipment name and are shaped like a seal, so they are not mistaken for the bands.

- Documented: sources exist, the parked test is missing.
- Verified: tested on a real monitor.
- Confirmed: two tests by different people on different machines.
- Disputed: sources contradict each other. We show both versions.
- Outdated: there is newer firmware than the one tested, or the test is old.

## Repairs {#reparaciones}

- **Technical.** They change the file, but not the area or the rate: reproject to WGS84, group zones with the same rate, merge overlapping ones with the same rate. You still press the button, and they go into the report. The only thing the app does on its own is shorten or rename the column and the file on export, if your equipment requires it, and it tells you.
- **With a cost.** They change hectares, product or rate: simplify the outline, reduce to three rates, resample or grow to the working width, clip to the field boundary. They never apply on their own. You see before and after, and you confirm.

Resampling is the one that handles a change of platform. If a prescription drawn with 4 m cells for a drone is going to be applied by a 24 m boom, the boom cannot deliver a different rate inside its own width: it averages the cells itself, and what gets applied stops being what the map says. Resampling rebuilds the map on a grid of your working width: each cell ends up with a single rate and neighbouring cells with the same rate merge, so you get clean zones and not a visible grid. The loose specks disappear because they stop existing, not because they are deleted. The area grows a little, because a cell also covers what had no prescription inside it, and you see that in the cost table before confirming. If you have the field boundary loaded, the result is clipped against it and the edge of the work stays the field's.

Which rate wins in each cell is your call, and there are three cards, each showing what it costs:

- **The highest.** Total product goes up. For a herbicide, where falling short costs more than overshooting.
- **The lowest.** It goes down. For a costly input, or a product you do not want reaching where it should not.
- **The one that covers most.** The rate taking up the most area inside the cell. It preserves the shape of the map best and is almost always the one to pick.

None of the three invents a rate: the value that comes out was already in your map. If it had three classes, it still has three.

Reducing to three rates works the same way: it joins similar rates into three groups and you choose whether each group takes its highest rate, its lowest, or the one that covers most. Never an average.

Any repair can be undone. And if after repairing you change something it was calculated with —the column, the equipment, the file, the width, the boundary—, the repair is removed, the map is the one in the file again, and the app tells you: if you need it, apply it again. The same goes for a warning you had already confirmed: if what it says changes, it asks you again.

If you change something after exporting, export again: the files you already saved do not include that change, and the app tells you so.

### Patch maps {#manchones}

**Look at the «Distinct rates» row in the cost table.** It tells you how many rate values are left after repairing. Many monitors have a class limit, so it is the figure that decides whether the file will fit the equipment.

That is what **growing the patches to the working width** is for. Every zone narrower than your width grows until it reaches it, centred on the same spot, and those that end up overlapping with the same rate are merged into one. The ones already wider are left alone. If two with different rates end up overlapping, the app flags it before you apply it: there the rate is not defined.

The reason is simple: equipment cannot place less than its swath. Passing with a 7 m width over a 4 m patch treats 7 m, not 4. Before growing, the file said one thing and the machine was going to do another; afterwards it says what will actually happen. It adds area and adds product, and both figures are in plain sight before you apply.

**Nothing is deleted here.** The specks left by clipping against the boundary are not removed: they take the rate of the nearest large zone and merge into it. The area is kept whole and what drops is the object count, which was the problem with taking them to the monitor. A speck is not rubbish, it is field.

### How the field turned out {#como-quedo}

After you apply a repair, the map with the result appears. The table figures can all look reasonable and the field still come out broken, and that does not show in a table. Look at the map before moving on: from that screen you can still undo.

## Expert mode {#modo-experto}

It is for people who know what they are doing and need to leave the normal path. You turn it on from the menu and off whenever you want. When you reload the page it is off again.

**What it lets you do.**
- Continue past a blocker. The exception is a map in metres: it always has to be converted to WGS84.
- Export the field boundary even if it has a problem.

**What changes.** A black frame appears with the notice "Recording decisions". Every decision goes into the log and the report, with the reason if you write one.

**What never changes.** The log is never turned off. File fingerprints are always calculated. The "Test it parked" box stays in the export step.

**If you do not use it, that is documented too.** The report says "Expert mode: not used". And it still records what you decided: warnings confirmed, repairs applied, rejected or undone.

If you skipped a blocker, the report shows it at the very top.

## Taking it to the equipment {#llevarlo-al-equipo}

- **USB drive.** Use one your monitor can read; check its manual for the format it asks for (many ask for FAT32). The app creates the folder and file names that equipment asks for. Eject it from the system before pulling it out.
- **microSD.** This is the drone case. It is saved in the folder the profile indicates.
- **Share.** On a phone the share menu opens, so you can send it by email or to another app.
- **Download.** Downloads a .zip with everything. Depending on the browser, the app can save straight to the USB drive; if not, download and copy.

### ISOBUS equipment: the TASKDATA folder {#isoxml}

If your equipment accepts ISO-XML, a **TASKDATA** folder with a `TASKDATA.XML` file inside comes out alongside the shapefile. They are two routes for the same prescription: the shapefile goes in through the folder the monitor reads, the TASKDATA through the ISOBUS task controller. Use the one your terminal and your implement ask for. Some terminals read the TASKDATA on their own: if you are going to use the shapefile, do not copy it.

ISO-XML is a standard, not one brand's format. But the standard allows zones to be drawn in two ways, as polygons or as a grid, and here they come out as polygons. In the guides for two terminals we checked, the map is always a grid (a `.bin` file). Before relying on the TASKDATA, test it parked.

Four cases where it does **not** come out, and the report tells you which one it was:

- **The prescription has more than 254 zones.** That is not our limit: the format numbers zones with a single byte. The repairs that merge or grow zones bring it down.
- **The rate is in seeds per metre.** For that format it would have to become millimetres between seeds, and that changes what the map means. That decision is yours, not ours.
- **The file carries two products.** For now ISO-XML comes out with one. The shapefile carries both.
- **A rate does not fit the format.** It is too large, or so small that there it would become zero.

In all four cases the shapefile comes out as usual.

## Test it parked {#proba-parado}

This is done with the test map, which only comes out if you ask for it: on Export,
tick «Also generate the test map». It goes in the root and never in the prescription
folder, because these are five toy polygons and in there somebody could apply them
thinking they are the recipe.

With the equipment stopped, load it on the monitor and confirm five things:

1. It reads the file.
2. The column and the unit are the right ones.
3. The values it shows are the expected ones.
4. It cuts off at zero and outside the zone.
5. It accepts multipart.

This list can be printed.

## Common mistakes {#errores-frecuentes}

- **The monitor does not see the file.** Check the folder, the name and that all four files are together.
- **The column comes out with another name.** If the equipment expects one, the app writes it with that name on export, with the same rates. The report and the test sheet say how it was written.
- **The total comes out in thousands of liters.** Almost always it is the unit: the column was in mL/ha and was read as L/ha.
- **The map has more polygons than the monitor accepts.** For example, the Cuffia AG9500 accepts 50. In Repairs you see what each option costs.
- **The monitor applies where it should not.** The rate outside the zone is not defined.
- **Some monitors do not cut the section where you expect.** Another reason to test it parked.

- **The boundary and the prescription do not match.** It is almost always a wrongly declared coordinate system, swapped axes or a boundary from another field.
- **The map is in UTM or Gauss-Krüger.** Those systems are in metres and monitors read degrees, so the app blocks it. In Repairs, "Reproject to WGS84" converts it to degrees without changing the area or the rate. While it is in metres, anything measured on the ground is left unchecked; it is checked as soon as you convert it. If the app cannot convert that system, it tells you: export it in WGS84 from the program where you made it.
- **The map is shifted by about 100 m.** It may be the datum: a file in Campo Inchauspe read as WGS84. Ask for the file in WGS84, POSGAR 2007 or SIRGAS 2000.
- **There is rate over a pond or a house.** Load the boundary with the exclusions and check the finding before applying.
- **The KML or the GeoJSON does not load.** Check that it has polygons (not only points or lines) and that the coordinates are in degrees.

## Privacy {#privacidad}

Everything is processed on your device. There are no accounts, no analytics and no history. You keep the report.

What **stays stored** here is only what you chose for yourself: the language, the theme and any equipment profiles you saved. Nothing else.

While you have a job open, the app **notes which stage you are at** — the equipment, the column, the unit, the totals — so that switching to another application does not restart it. That is written only once the app leaves the screen, and it **is erased as soon as you come back**. While you are using it nothing about that job is written, and when you finish nothing is left either.

**Your prescription is never stored**, in any form: not the file, not the map, not the boundary, not the log, not your name. So if the phone closed the app, when you return the equipment and the numbers are where they were and you choose the file again.

## What it does not do {#limites}

It does not set rates, does not advise and does not calibrate the machine. It does not replace your agronomist or the parked test. An equipment with a "Documented" seal is not tested: treat the result as a draft until it is verified.

It does not check buffer distances or application regulations. It only sees the exclusions you loaded.

## Verify your monitor {#verificar-monitor}

If you tested it, that helps us more than any contribution.

1. Do the parked test with the test map.
2. Take a photo or a screenshot of the monitor screen.
3. Note the firmware or app version, and the date.
4. Send it with the template in the repository.

Do not show field or client names in the photos. With two independent verifications, the equipment becomes Confirmed.

## Frequently asked questions {#preguntas}

**Does it cost anything?** No. It is sustained by voluntary contributions.

**Does it work offline?** Yes. Install it from the browser and it stays available without a connection.

**Does it update itself once installed?** Yes, and you decide when. When there is a new version, the app downloads it in the background and tells you with a ribbon at the top. You press "Update" and it applies instantly, even with no signal, because it is already downloaded. If you do not press it, it applies by itself the next time you open the app from scratch. We never swap it on you in the middle of a job.

**Do you keep my maps?** No. They never leave your device.

**Is my monitor not on the list?** Not yet. Write to us and we will add it.

## Glossary {#glosario}

- **Shapefile.** A map format made of several files (.shp, .shx, .dbf, .prj) that travel together.
- **Coordinate system.** The reference that places the map on the ground. We ask for WGS84.
- **Multipart.** A single object made of several separate patches.
- **Rate outside the zone.** What the equipment applies where the map has no data.
- **Product balance.** Hectares per rate, added up, to know how much you will use.
- **Increment.** The smallest rate step the monitor can apply.
- **Vertex.** Each point that forms the edge of a polygon.
- **Fingerprint.** A code that identifies a file. If the file changes, the fingerprint changes.
