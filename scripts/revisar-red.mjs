/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Revisa que el paquete construido no traiga ningun origen externo salvo los
   enlaces declarados en scripts/origenes-permitidos.json.
   Criterio de aceptacion de M0: la app carga sin ningun pedido externo. */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const DIST = 'dist';
const { permitidos } = JSON.parse(readFileSync('scripts/origenes-permitidos.json', 'utf8'));

/* Las fuentes de los perfiles también aparecen en el paquete: cada dato de un
   equipo cita de dónde sale, y esa cita se le muestra a la persona. No son pedidos
   que haga la app. En vez de copiarlas a mano a la lista, se leen de los propios
   perfiles: así agregar un perfil no obliga a tocar la lista, y un origen que no
   esté en ningún perfil sigue haciendo fallar la revisión. */
function origenesDeLosPerfiles() {
  const dir = 'data/perfiles';
  if (!existsSync(dir)) return [];
  const salida = new Set();
  for (const n of readdirSync(dir)) {
    if (!n.endsWith('.json')) continue;
    const perfil = JSON.parse(readFileSync(join(dir, n), 'utf8'));
    for (const f of perfil.fuentes ?? []) {
      if (!f.enlace) continue;
      try {
        salida.add(new URL(f.enlace).origin);
      } catch {
        console.log(`  AVISO  ${n}: la fuente «${f.nombre}» tiene un enlace que no se entiende`);
      }
    }
  }
  return [...salida];
}

const deFuentes = origenesDeLosPerfiles();

/* Identificadores de espacio de nombres XML. No son direcciones a las que se pide
   nada: son cadenas fijas que exige el estandar (SVG, XHTML). Se excluyen aparte
   de los enlaces permitidos para no confundir las dos cosas. */
const NAMESPACES = ['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml', 'http://www.w3.org/1999/xlink'];
const esNamespace = (o) => NAMESPACES.some((n) => n.startsWith(o));

function archivos(dir) {
  const salida = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) salida.push(...archivos(p));
    // los .map son para depurar, no se cargan en produccion
    else if (['.html', '.js', '.css'].includes(extname(p))) salida.push(p);
  }
  return salida;
}

let fallas = 0;
const encontrados = new Map();

for (const f of archivos(DIST)) {
  const texto = readFileSync(f, 'utf8');
  for (const m of texto.matchAll(/https?:\/\/[A-Za-z0-9.-]+/g)) {
    const origen = m[0];
    if (esNamespace(origen)) continue;
    if (!encontrados.has(origen)) encontrados.set(origen, new Set());
    encontrados.get(origen).add(f);
  }
}

console.log('Origenes externos en el paquete construido:\n');
for (const [origen, archivosConEl] of [...encontrados].sort()) {
  const esEnlace = permitidos.some((p) => origen.startsWith(p));
  const esFuente = deFuentes.some((p) => origen.startsWith(p));
  const ok = esEnlace || esFuente;
  if (!ok) fallas++;
  const que = esFuente ? 'fuente de perfil' : esEnlace ? 'enlace declarado' : 'NO PERMITIDO';
  console.log(`  ${que.padEnd(18)}${origen}`);
  if (!ok) for (const a of archivosConEl) console.log(`                 en ${a}`);
}
if (encontrados.size === 0) console.log('  (ninguno)');

// url(...) en el CSS: toda tipografia e imagen tiene que ser relativa
for (const f of archivos(DIST).filter((x) => x.endsWith('.css'))) {
  for (const m of readFileSync(f, 'utf8').matchAll(/url\((['"]?)([^'")]+)\1\)/g)) {
    const u = m[2];
    if (/^(https?:)?\/\//.test(u)) {
      console.log(`\nNO PERMITIDO  url() absoluta en ${f}: ${u}`);
      fallas++;
    }
  }
}

console.log(`\n${fallas === 0 ? 'OK: ningun origen externo sin declarar.' : `FALLA: ${fallas} origen(es) sin declarar.`}`);
process.exit(fallas === 0 ? 0 : 1);
