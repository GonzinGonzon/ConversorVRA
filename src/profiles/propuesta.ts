/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La propuesta de verificación de un perfil (docs/01 §8, docs/04 M6).

   Quien hace la prueba parado llena la hoja impresa y después manda una propuesta al
   repositorio, que Gon revisa. Esto arma el texto de esa propuesta ya completado con
   lo que la app sí sabe —qué perfil, qué versión, qué huella, qué firmware declaró la
   persona— y deja en blanco lo que solo se puede llenar mirando el monitor.

   Tres decisiones que importan:

   - **No lleva nada del archivo auditado.** Ni el nombre, ni la columna, ni las
     dosis, ni las coordenadas. La propuesta habla del equipo, no del lote de nadie.
     Lo único que viaja es la huella del mapa de prueba, que la app generó y que no
     se puede volver a leer desde la huella.
   - **Se escribe en español**, como el repositorio y como la plantilla de
     `.github/ISSUE_TEMPLATE/verificacion.yml`, aunque la pantalla esté en otro
     idioma. Tres versiones de la plantilla se desincronizarían, y la propuesta la
     lee una persona sola. La pantalla sí avisa en el idioma elegido.
   - **Los cinco textos de las pruebas salen de `i18n/es-AR.json`**, los mismos que
     la hoja impresa: si cambian, cambian en los dos lados.

   Nada de esto se manda a ningún lado: se baja como archivo y la persona decide. */

import esAR from '../../i18n/es-AR.json';
import type { Perfil } from './esquema';

export type DatosPropuesta = {
  perfil: Perfil;
  /** SHA-256 del perfil (`huellaDePerfil`). Ata la propuesta a estos datos exactos. */
  huellaDelPerfil: string;
  /** Firmware o app que declaró la persona en el paso 1. */
  firmwareDeclarado: string | null;
  app: { nombre: string; version: string };
  /** Huella del .shp del mapa de prueba que se llevó al monitor, si se exportó. */
  huellaDelMapaDePrueba: string | null;
  /** Día en formato aaaa-mm-dd. Lo pasa quien llama, para poder fijarlo. */
  fecha: string;
};

/** Las cinco pruebas de docs/01 §8, en el orden en que están en la hoja impresa. */
const PRUEBAS: readonly string[] = [esAR.c1, esAR.c2, esAR.c3, esAR.c4, esAR.c5];

export const nombreDeLaPropuesta = (d: DatosPropuesta): string =>
  `verificacion_${d.perfil.id}_${d.fecha}.md`;

export function propuestaComoMarkdown(d: DatosPropuesta): string {
  const p = d.perfil;
  const l: string[] = [];

  l.push(`# Propuesta de verificación: ${p.marca} ${p.modelos.join(' / ')}`);
  l.push('');
  l.push(
    `Generada en el dispositivo por ${d.app.nombre} ${d.app.version} el ${d.fecha}. ` +
      'No contiene ningún dato del archivo auditado: solo el perfil del equipo y lo ' +
      'que se vio en la pantalla del monitor.',
  );
  l.push('');

  l.push('## Equipo');
  l.push('');
  l.push(`- Perfil: \`${p.id}\`, versión ${p.version}`);
  l.push(`- Huella del perfil: \`${d.huellaDelPerfil}\``);
  l.push(`- Estado que declara hoy el perfil: ${p.verificacion.estado}`);
  l.push(`- Firmware o app del equipo: ${d.firmwareDeclarado ?? 'no declarado'}`);
  if (p.verificacion.versionProbada) {
    l.push(`- Versión con la que se había probado: ${p.verificacion.versionProbada}`);
  }
  l.push('');

  l.push('## Las cinco pruebas');
  l.push('');
  l.push(
    'Mapa de prueba generado por la app: cinco figuras con dosis cero, media y alta, ' +
      'un objeto multiparte y un hueco sin dato (docs/01 §8).',
  );
  if (d.huellaDelMapaDePrueba) {
    l.push('');
    l.push(`Huella del \`.shp\` del mapa de prueba: \`${d.huellaDelMapaDePrueba}\``);
  }
  l.push('');
  l.push('| # | Qué prueba | ¿Pasó? | Qué se vio en el monitor |');
  l.push('|---|---|---|---|');
  PRUEBAS.forEach((texto, i) => l.push(`| ${i + 1} | ${texto} | | |`));
  l.push('');

  l.push('## Evidencia');
  l.push('');
  l.push('- [ ] Adjunto foto o captura de la pantalla del monitor.');
  l.push('- Versión de firmware o app con la que se probó:');
  l.push('- Fecha de la prueba:');
  l.push('- Quién probó (nombre o alias):');
  l.push('- Marca y modelo exactos del equipo:');
  l.push('');
  l.push(
    'En las fotos no se muestran nombres de campos ni de clientes (docs/01 §8). ' +
      'Un perfil pasa a «Verificado» con una prueba con evidencia, y a «Confirmado» ' +
      'con dos pruebas de personas y máquinas distintas.',
  );
  l.push('');

  l.push('## Notas');
  l.push('');
  l.push('<!-- Lo que no entró arriba: pasos que hubo que hacer en el monitor,');
  l.push('     mensajes de error, carpetas que el equipo no leyó. -->');
  l.push('');

  return l.join('\n');
}
