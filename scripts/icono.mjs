/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Genera los íconos de la app instalable (PWA).

   PNG escrito a mano con `fflate`, que ya es dependencia: no se agrega ninguna
   biblioteca de imágenes para dibujar nueve cuadrados. El formato es simple —
   IHDR, IDAT comprimido con zlib e IEND, cada trozo con su CRC32— y así el ícono
   se puede regenerar en cualquier máquina sin instalar nada más.

   Es el logo de la app (Gon, 07-12-2026, D-167): nueve celdas con la rampa de
   dosis de `design/tokens.css`, que es lo que la app dibuja en la vista previa de
   un lote. No es el logo de Espinal, que es otra cosa y vive en
   `assets/espinal/`: este dice qué hace la herramienta.

   La cabecera muestra el mismo archivo que la pestaña, así que el ícono y el logo
   no pueden separarse.

   Uso: node scripts/icono.mjs
*/

import { writeFileSync } from 'node:fs';
import { zlibSync } from 'fflate';

const FONDO = [0x0f, 0x13, 0x17]; // --bg del tema oscuro: el ícono se ve en las dos
/* La rampa es la de `design/tokens.css`, YlGn de ColorBrewer. Estaba con la
   YlGnBu vieja, que terminaba en azul: el azul está reservado al agua (P-13). */
const RAMPA = [
  [0xf7, 0xfc, 0xb9], // --dose-1
  [0xad, 0xdd, 0x8e], // --dose-2
  [0x31, 0xa3, 0x54], // --dose-3
];

/** Qué color va en cada celda de la grilla de 3 x 3. */
const CELDAS = [0, 1, 2, 1, 2, 0, 2, 0, 1];

function dibujar(lado) {
  const margen = Math.round(lado * 0.14);
  const util = lado - margen * 2;
  const celda = Math.floor(util / 3);
  const hueco = Math.max(1, Math.round(lado * 0.02));

  const px = new Uint8Array(lado * lado * 3);
  for (let i = 0; i < lado * lado; i++) {
    px[i * 3] = FONDO[0];
    px[i * 3 + 1] = FONDO[1];
    px[i * 3 + 2] = FONDO[2];
  }

  for (let f = 0; f < 3; f++) {
    for (let c = 0; c < 3; c++) {
      const color = RAMPA[CELDAS[f * 3 + c]];
      const x0 = margen + c * celda;
      const y0 = margen + f * celda;
      for (let y = y0; y < y0 + celda - hueco; y++) {
        for (let x = x0; x < x0 + celda - hueco; x++) {
          const i = (y * lado + x) * 3;
          px[i] = color[0];
          px[i + 1] = color[1];
          px[i + 2] = color[2];
        }
      }
    }
  }
  return px;
}

/* --- PNG --- */

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u32 = (n) => Uint8Array.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);

function trozo(tipo, datos) {
  const nombre = new TextEncoder().encode(tipo);
  const cuerpo = new Uint8Array(nombre.length + datos.length);
  cuerpo.set(nombre, 0);
  cuerpo.set(datos, nombre.length);
  return [u32(datos.length), cuerpo, u32(crc32(cuerpo))];
}

function png(lado, px) {
  const ihdr = new Uint8Array(13);
  ihdr.set(u32(lado), 0);
  ihdr.set(u32(lado), 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 2; // color verdadero, sin alfa
  // 10, 11 y 12 quedan en cero: compresión, filtro e intercalado estándar

  // cada fila lleva adelante su byte de filtro, acá siempre 0 (sin filtrar)
  const filas = new Uint8Array(lado * (lado * 3 + 1));
  for (let y = 0; y < lado; y++) {
    filas[y * (lado * 3 + 1)] = 0;
    filas.set(px.subarray(y * lado * 3, (y + 1) * lado * 3), y * (lado * 3 + 1) + 1);
  }

  const partes = [
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    ...trozo('IHDR', ihdr),
    ...trozo('IDAT', zlibSync(filas, { level: 9 })),
    ...trozo('IEND', new Uint8Array(0)),
  ];
  const total = partes.reduce((a, p) => a + p.length, 0);
  const salida = new Uint8Array(total);
  let i = 0;
  for (const p of partes) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
}

for (const lado of [192, 512]) {
  const archivo = `public/icono-${lado}.png`;
  writeFileSync(archivo, png(lado, dibujar(lado)));
  console.log(`escrito ${archivo}`);
}
