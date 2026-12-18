/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Pedir que agreguen un equipo, o contar cómo salió (pedido de Gon, 09-12-2026).

   Lo que faltaba. El paso 7 pregunta «¿te funcionó en el equipo?» (D-145, D-160),
   pero recién al final de una exportación completa: quien entra a revisar un archivo
   que le mandaron no lo ve nunca, y quien busca su monitor, no lo encuentra, se arma
   el perfil solo con M9 y se va, se va **sin que nadie se entere de que ese monitor
   existe**. Son los dos casos que más le importan a Espinal, y eran los dos que no
   tenían puerta.

   Es un `mailto:`, como el del paso 7: abre el cliente de correo de la persona con el
   texto escrito y lo manda ella. La app no envía nada por su cuenta (regla 1). Y no
   hay otra forma: sin servidor no hay nada que cuente usos ni descargas, porque el
   archivo de salida se arma en el navegador y nunca pasa por ningún lado. Estos
   mails son la única señal de uso que existe, y por eso tienen que estar a mano.

   **No lleva nada del archivo ni del lote.** Lo que viaja son los datos del equipo
   que la persona declaró en el paso 1 —marca, modelos, tipo, unidad, carpeta,
   firmware y su nota—, que describen una máquina y no el campo de nadie. Ni el
   nombre del archivo, ni las columnas, ni las dosis, ni las coordenadas, ni la
   superficie. Si no declaró nada, el mail va con los campos en blanco para que los
   complete.

   Va en el idioma de la pantalla, como el mail del paso 7 y al contrario que la
   propuesta de verificación: esa alimenta la plantilla del repositorio, que es una
   sola y en español, y esto lo lee una persona. */

import type { Clave, Variables } from '../i18n/index';
import type { DatosDeclarados } from './desde-archivo';
import { CORREO_DE_REPORTES } from '../config/espinal';

type T = (clave: Clave, vars?: Variables) => string;

export type Pedido = {
  /** Lo que la persona declaró en «Mi equipo no está en la lista», o `null` si
      todavía no declaró nada: el mail igual sirve, con los campos vacíos. */
  declarado: DatosDeclarados | null;
  app: { nombre: string; version: string };
};

/** Las etiquetas del mail son las mismas que las de la pantalla donde se declaran
    esos datos: si cambia el nombre de un campo, cambia en los dos lados. */
const CAMPOS: readonly { clave: Clave; de: (d: DatosDeclarados) => string }[] = [
  { clave: 'propioMarca', de: (d) => d.marca },
  { clave: 'propioModelos', de: (d) => d.modelos.replace(/\n/g, ', ') },
  { clave: 'propioUnidad', de: (d) => d.unidad },
  { clave: 'propioCarpeta', de: (d) => d.carpeta },
  { clave: 'fb.mail.firmware', de: (d) => d.firmware },
  { clave: 'propioNota', de: (d) => d.nota },
];

/** El cuerpo del mail. Un campo sin declarar se nombra igual, en blanco: así la
    persona ve qué hace falta sin que la app lo invente. */
export function pedidoComoTexto(p: Pedido, t: T): string {
  const d = p.declarado;
  return [
    ...CAMPOS.map(({ clave, de }) => {
      const v = d ? de(d).trim() : '';
      return `${t(clave)}: ${v || t('propioSinElegir')}`;
    }),
    '',
    t('ped.contame'),
    '',
    '',
    `— ${p.app.nombre} ${p.app.version}`,
  ].join('\n');
}

/** El `mailto:` entero. A la dirección de contacto de Espinal y no a una personal
    (D-170), que es lo que `tests/pedir-equipo.test.ts` fija. */
export function pedidoComoMailto(p: Pedido, t: T): string {
  const equipo = p.declarado?.marca.trim();
  return (
    `mailto:${CORREO_DE_REPORTES}` +
    `?subject=${encodeURIComponent(`${p.app.nombre} — ${t('ped.asunto')}${equipo ? ` — ${equipo}` : ''}`)}` +
    `&body=${encodeURIComponent(pedidoComoTexto(p, t))}`
  );
}
