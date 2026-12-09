# Prescription converter

[Español](README.md) · **English** · [Português](README.pt-BR.md)

Free, installable web app that **converts a variable-rate prescription for the
equipment that is going to apply it**, and tells you what can go wrong before you
drive out to the field.

**Everything is processed on your device.** No accounts, no history, no analytics,
no server. Your field's file never leaves the browser.

A tool by **Espinal** · territorio en datos.

## What it is for

A variable-rate prescription is almost never built on the monitor. It comes out of a
GIS — QGIS, ArcGIS — or out of a yield map, a zoning layer, an agronomist's report.
And that is where the trouble starts: **the file the GIS writes is not the file the
monitor expects.**

Every brand wants its own thing, and the GIS has no way of knowing, because it does
not know which machine the file is for. A Trimble FMX looks for the prescription in
the `AgGPS/Prescriptions` folder. Another machine wants the rate column named
exactly so, or the file name kept short, or litres per hectare instead of cubic
metres.

What happens next is one of three things: the monitor does not open the file; it
opens it and cannot find the rate; or — the worst one — it opens it, finds
something, and applies something else. All three are discovered with the engine
running and someone waiting.

**This tool converts and reviews.** You load the shapefile, pick the equipment, and
out comes the file with the folder, the name, the column and the unit that machine
asks for, plus a test map and an audit report. If somebody sent you the file and you
only want to know whether it will work on your monitor, it reviews it without
converting anything.

Before it lets you export, it checks 15 things: the coordinate reference system, the
field names, the vertices of each polygon, the units, rates outside the machine's
range, the product balance, and the field boundary. Whatever cannot be checked
because the equipment profile does not declare the data **does not count as
passed**: it is reported separately. And no repair that changes an area or a rate is
applied on its own: you see the before, the after and the difference, and you apply
it yourself.

It is used where it is needed: **installed and offline.** Next to the machine there
is hardly ever a signal.

## What it does not do

- **It does not decide rates, products or timing.** That is for the grower or their
  agronomist. This tool translates and audits what you already decided; it does not
  advise.
- **It does not replace testing on the monitor itself.** That is why it exports the
  "Test it parked" sheet: the file can be flawless and the machine can still do
  something different.
- **It never guesses the coordinate reference system.** If the `.prj` is missing or
  cannot be understood, it asks you; it never assumes.
- **It does not invent equipment data.** Every field of every profile carries its
  source, and a profile never starts out as "Verified".

## Status

Under construction, and usable: reading shapefiles, the 15 audit rules, the optional
field boundary, repairs with their error budget, the tamper-evident log, export with
the test map and the PDF/JSON report, equipment verification, offline install,
several products in one file, and datum and unit conversion are all done. What is
missing is not code: the sources for the profile fields that are still undeclared,
and verification on real equipment.

The Spanish README has the milestone-by-milestone breakdown.

## Commands

```bash
npm install          # install (exact versions; npm ci in CI)
npm run dev          # development server
npm run build        # production bundle in dist/
npm test             # tests, including parity of the three languages
npm run typecheck    # types
npm run licencias    # dependency licence review
npm run red          # zero external origins in dist/ (run after build)
npm run verificar    # all of the above, in order
node scripts/icono.mjs   # regenerates the installable app's icons
```

## Tests

The tests live in `tests/`, one file per subject, and run with **vitest**:

```bash
npm test                 # all of them, once
npm test reglas          # only the files with "reglas" in the name
npm run test:watch       # re-run on every save
```

They are in `tests/*.test.ts`, in the same language as the code, and **each one
explains at the top what it pins down and why**: they are not a checklist but a
record of what must not happen again. Several name the bug that gave rise to them.

The data they use is built by the code. There are no client files in the repository:
the geometry comes from `tests/fixtures/limites.ts` and the shapefiles are written by
the project's own writer, so a failing test can be reproduced without anybody's
file.

### Testing with your own files

That is what `archivos-locales/` is for. Put a shapefile — or the `.zip` — in there
and run:

```bash
npm test archivos-locales
```

It prints one record per file: coordinates, which encoding the text was read with,
geometries, area and columns. With the folder empty the test is skipped.

**Whatever you put there is never versioned** (it is in `.gitignore`). The full
instructions, and what it checks and what it cannot, are in
`archivos-locales/LEEME.md` (Spanish).

## Install and offline use

It is a PWA: from the browser menu, "Install" or "Add to Home Screen". After that it
opens with no connection, which is where it gets used: next to the machine.

The service worker stores **the app**, not anybody's files. It is generated at build
time with the exact file list (`vite.config.ts`), and it only answers same-origin GET
requests.

## Documents

| What | Where |
|---|---|
| User guide, all three languages | `content/guia/` |
| Terms of use, all three languages | `content/legal/` |
| How to add an equipment profile | `data/perfiles/LEEME.md` |
| Equipment profiles | `data/perfiles/` |
| Testing with your own files | `archivos-locales/LEEME.md` |
| Security | `SECURITY.md` |

The project's design documents — product, interface, plan and decision log — are not
published. What you need in order to understand, build and modify the program is
here, which is what the AGPL requires.

## Licences

- **Code:** AGPL-3.0-only (`LICENSE`), with an optional commercial licence. Anyone
  offering a modified version as a service has to offer its source to its users.
- **Equipment profile data:** CC BY 4.0.
- **Fonts:** Barlow Condensed and Atkinson Hyperlegible Next, both under the SIL Open
  Font License 1.1 (`public/licencias/`).

## Contributing

The most valuable thing is a **monitor verification**: run an exported file on real
equipment and tell us what happened. The app builds the report for you, at step 7:
it carries the equipment, the profile version and what you saw on the screen, and
nothing from your file or your field.

For that, and for anything else, use the repository's issues. For a security problem,
see `SECURITY.md`.
