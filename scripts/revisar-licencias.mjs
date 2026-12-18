/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* P-06: revision de la licencia de cada dependencia y su compatibilidad con AGPL-3.0.
   No usa ninguna dependencia: lee el arbol real con `npm ls` y el package.json de
   cada paquete instalado. Escribe docs/07-licencias-de-dependencias.md y falla si
   aparece una licencia que no este clasificada como compatible. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/* Clasificacion. "permisiva" = se puede incorporar en un programa AGPL-3.0.
   Las copyleft fuertes compatibles tambien entran. Lo que no este aca se reporta
   como SIN CLASIFICAR y hace fallar la revision: hay que decidirlo a mano. */
const COMPATIBLES = {
  MIT: 'permisiva',
  ISC: 'permisiva',
  '0BSD': 'permisiva',
  'BSD-2-Clause': 'permisiva',
  'BSD-3-Clause': 'permisiva',
  'Apache-2.0': 'permisiva (compatible con GPLv3 y AGPLv3)',
  'OFL-1.1': 'tipografias (SIL Open Font License)',
  'CC0-1.0': 'permisiva (dominio publico)',
  Unlicense: 'permisiva (dominio publico)',
  'BlueOak-1.0.0': 'permisiva',
  'AGPL-3.0-only': 'la licencia de este proyecto',
  'Python-2.0': 'permisiva',
  'MPL-2.0': 'copyleft debil; su seccion 3.3 permite distribuir bajo GPL/LGPL/AGPL',
  'LGPL-3.0-or-later': 'compatible con AGPL-3.0',
  'LGPL-2.1-or-later': 'compatible con AGPL-3.0 (se puede pasar a GPLv3)',
  'GPL-3.0-or-later': 'compatible con AGPL-3.0',
  'Zlib': 'permisiva',
  'WTFPL': 'permisiva',
  'BSD': 'permisiva (declaracion sin version; verificar el archivo)',
};

/* Paquetes cuyo package.json declara mal la licencia. NO se agregan las siglas
   equivocadas a la tabla de compatibles: eso normalizaria el error y maniana
   taparia una licencia de verdad desconocida. Cada correccion dice que declara el
   paquete, que dice su archivo de licencia y cuando se verifico leyendolo. */
const CORRECCIONES = {
  'splaytree-ts': {
    declara: 'BDS-3-Clause',
    real: 'BSD-3-Clause',
    verificado: '2026-11-19',
    nota: 'error de tipeo en el package.json; el archivo LICENSE es BSD 3-Clause completo',
  },
};

/* Incompatibles conocidas. Si aparece una, la revision falla con el motivo. */
const INCOMPATIBLES = {
  'EPL-1.0': 'incompatible con GPL/AGPL (el plan de construccion pide evitarla)',
  'EPL-2.0': 'incompatible salvo excepcion GPL declarada; revisar caso por caso',
  'CDDL-1.0': 'incompatible con GPL/AGPL',
  'SSPL-1.0': 'no es libre segun la FSF',
  'BUSL-1.1': 'no es libre: licencia de uso restringido',
  'CC-BY-NC-4.0': 'prohibe el uso comercial',
};

/* Se recorre node_modules, no el arbol que declara npm: `npm ls --all` lista
   tambien dependencias opcionales que NO estan instaladas (binarios de otras
   plataformas, peers opcionales), y esas no tienen licencia que revisar.
   Lo que importa es lo que de verdad esta en el disco. */
function paquetesInstalados(dir, salida = new Map()) {
  if (!existsSync(dir)) return salida;
  for (const n of readdirSync(dir)) {
    if (n === '.bin' || n === '.package-lock.json') continue;
    const p = join(dir, n);
    if (!statSync(p).isDirectory()) continue;
    if (n.startsWith('@')) {
      paquetesInstalados(p, salida);
      continue;
    }
    const pj = join(p, 'package.json');
    if (existsSync(pj)) {
      const j = JSON.parse(readFileSync(pj, 'utf8'));
      const clave = `${j.name}@${j.version}`;
      if (!salida.has(clave)) salida.set(clave, { nombre: j.name, version: j.version, ruta: p, prod: false });
    }
    paquetesInstalados(join(p, 'node_modules'), salida);
  }
  return salida;
}

const paquetes = paquetesInstalados('node_modules');

/* Marcar las que llegan al navegador: el arbol de produccion, sin las de desarrollo. */
const prod = JSON.parse(
  execFileSync('npm', ['ls', '--all', '--omit=dev', '--json'], { encoding: 'utf8', shell: true }),
);
(function marcar(nodo) {
  for (const [nombre, hijo] of Object.entries(nodo.dependencies ?? {})) {
    for (const [, p] of paquetes) if (p.nombre === nombre) p.prod = true;
    marcar(hijo);
  }
})(prod);

/** Licencia declarada en el package.json instalado, y si hay archivo de licencia. */
function datos(p) {
  let licencia = 'SIN DECLARAR';
  const pj = join(p.ruta, 'package.json');
  if (existsSync(pj)) {
    const j = JSON.parse(readFileSync(pj, 'utf8'));
    if (typeof j.license === 'string') licencia = j.license;
    else if (j.license?.type) licencia = j.license.type;
    else if (Array.isArray(j.licenses)) licencia = j.licenses.map((l) => l.type ?? l).join(' OR ');
  }
  const archivo = readdirSync(p.ruta).find((n) => /^(LICEN[CS]E|COPYING)/i.test(n)) ?? null;
  return { ...p, licencia, archivo };
}

/** Una expresion SPDX tipo "(MIT OR Apache-2.0)" se acepta si alguna rama sirve. */
function clasificar(expr) {
  const partes = expr.replace(/[()]/g, '').split(/\s+(?:OR|AND)\s+/i).map((s) => s.trim());
  for (const p of partes) if (COMPATIBLES[p]) return { ok: true, motivo: COMPATIBLES[p], spdx: p };
  for (const p of partes) if (INCOMPATIBLES[p]) return { ok: false, motivo: INCOMPATIBLES[p], spdx: p };
  return { ok: false, motivo: 'SIN CLASIFICAR: decidir a mano', spdx: expr };
}

const filas = [...paquetes.values()]
  .map(datos)
  .map((p) => {
    const c = CORRECCIONES[p.nombre];
    if (c && p.licencia === c.declara) {
      return {
        ...p,
        licencia: c.real,
        ...clasificar(c.real),
        motivo: `${clasificar(c.real).motivo} — el paquete declara «${c.declara}», corregido leyendo su archivo de licencia el ${c.verificado}`,
      };
    }
    return { ...p, ...clasificar(p.licencia) };
  })
  .sort((a, b) => a.nombre.localeCompare(b.nombre));

const corregidos = filas.filter((f) => CORRECCIONES[f.nombre]);

/** Una linea por correccion, para que quede a la vista en el informe. */
function listaDeCorregidos() {
  if (corregidos.length === 0) return '';
  return corregidos
    .map((f) => {
      const c = CORRECCIONES[f.nombre];
      return `  - \`${f.nombre}\`: declara \`${c.declara}\`, su archivo de licencia dice \`${c.real}\`. ${c.nota}. Verificado el ${c.verificado}.`;
    })
    .join('\n');
}

const problemas = filas.filter((f) => !f.ok);
const sinArchivo = filas.filter((f) => f.ok && !f.archivo);

const hoy = new Date().toISOString().slice(0, 10);
const md = `---
title: Licencias de las dependencias (P-06)
status: generado por scripts/revisar-licencias.mjs; no editar a mano
fecha: ${hoy}
tags: [licencias, agpl, dependencias, P-06]
---

# Licencias de las dependencias

Resuelve el pendiente **P-06** de \`docs/05-decisiones-y-pendientes.md\`. Se regenera con
\`npm run licencias\`, que **falla** si aparece una licencia sin clasificar o incompatible
con AGPL-3.0. La clasificacion esta en el propio script, no en una dependencia de terceros.

- Paquetes en el arbol: **${filas.length}**
- De tiempo de ejecucion (llegan al navegador): **${filas.filter((f) => f.prod).length}**
- Sin clasificar o incompatibles: **${problemas.length}**
- Con licencia declarada pero sin archivo de licencia en el paquete: **${sinArchivo.length}**
- Con la licencia corregida a mano tras leer su archivo: **${corregidos.length}**
${listaDeCorregidos()}

> Esto no es asesoramiento legal. Es la licencia que declara cada paquete, leida del
> \`package.json\` instalado. Antes de publicar (M7) conviene que lo mire alguien con criterio legal.

## Dependencias de tiempo de ejecucion

| Paquete | Version | Licencia | Clasificacion | Archivo |
|---|---|---|---|---|
${filas
  .filter((f) => f.prod)
  .map((f) => `| ${f.nombre} | ${f.version} | ${f.licencia} | ${f.motivo} | ${f.archivo ?? 'no'} |`)
  .join('\n')}

## Dependencias de desarrollo

No llegan al navegador: solo construyen y prueban.

| Paquete | Version | Licencia | Clasificacion | Archivo |
|---|---|---|---|---|
${filas
  .filter((f) => !f.prod)
  .map((f) => `| ${f.nombre} | ${f.version} | ${f.licencia} | ${f.motivo} | ${f.archivo ?? 'no'} |`)
  .join('\n')}

${
  problemas.length
    ? `## Por revisar a mano\n\n${problemas.map((f) => `- **${f.nombre}@${f.version}**: \`${f.licencia}\` — ${f.motivo}`).join('\n')}\n`
    : '## Por revisar a mano\n\nNinguna.\n'
}
#licencias #agpl #dependencias #prescripcion-vra
`;

/* El documento se regenera donde la carpeta existe. El repositorio publico no
   lleva docs/ (ahi viven los documentos de diseno del proyecto, que no se
   publican), y la revision de licencias tiene que andar igual: es parte de
   `npm run verificar`, y hacerla fallar por una carpeta ausente deja sin
   verificacion todo lo demas. */
const DESTINO = 'docs/07-licencias-de-dependencias.md';
let escrito = false;
if (existsSync('docs')) {
  writeFileSync(DESTINO, md, 'utf8');
  escrito = true;
}

console.log(`Paquetes revisados: ${filas.length} (${filas.filter((f) => f.prod).length} de tiempo de ejecucion)`);
for (const f of problemas) console.log(`  PROBLEMA  ${f.nombre}@${f.version}: ${f.licencia} — ${f.motivo}`);
console.log(escrito ? `Resultado en ${DESTINO}` : 'Sin docs/: no se escribio el documento.');
console.log(problemas.length === 0 ? 'OK: todas compatibles con AGPL-3.0.' : `FALLA: ${problemas.length} por revisar.`);
process.exit(problemas.length === 0 ? 0 : 1);
