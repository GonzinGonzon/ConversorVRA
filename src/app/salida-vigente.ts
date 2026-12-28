/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lo exportado vale mientras no cambie nada de lo que lo hizo (D-260).

   La salida se guarda para no rehacerla si la entrega se cancela o se elige otro
   destino, y para volver a bajar el informe en el cierre. Pero nadie controlaba que
   siguiera siendo de lo que hay en pantalla: se exportaba para un equipo, se elegía
   otro en el paso 1, y «Exportar de nuevo» entregaba los archivos del primero.

   No se borra desde cada botón que cambia algo: son decenas, y el que se olvide
   vuelve a entregar un archivo viejo sin que nadie lo note. La salida recuerda con
   qué se hizo, y acá se compara. */

import type { Estado } from './flujo';
import type { Idioma } from '../i18n/index';

/** Lo que se puede cambiar sin que cambie un solo byte de lo exportado.

    La lista es de lo que NO cuenta, y no al revés, a propósito: un campo nuevo del
    estado hace vencer la salida hasta que alguien compruebe que no hace falta.
    Olvidarse de agregarlo cuesta exportar una vez de más; al revés costaría llevar
    al lote un archivo que no es. */
export const NO_CAMBIAN_LO_EXPORTADO = [
  // dónde está la persona en el recorrido
  'pantalla',
  'volverA',
  'alcanzado',
  // avisos de la lectura; lo leído es `lectura`, que sí cuenta
  'esEjemplo',
  'retomada',
  'errorArchivo',
  'leyendo',
  /* Lo que se escribe y el interruptor del modo experto no llegan al informe: llega
     lo que se decidió con ellos, que está en la bitácora. */
  'justificacion',
  'modoExperto',
  // avisos de lo que se cayó; lo que quedó está en `mapa` y `confirmadas`
  'seCayeron',
  'caidas',
  // a dónde va, que es justo para lo que la salida se guarda
  'destino',
  // el resultado mismo
  'exportado',
  'salida',
  'entrega',
  'salidaVencida',
] as const satisfies readonly (keyof Estado)[];

type NoCuenta = (typeof NO_CAMBIAN_LO_EXPORTADO)[number];
const noCuentan: ReadonlySet<string> = new Set(NO_CAMBIAN_LO_EXPORTADO);

/** Con qué se hizo una salida. Va sin la salida anterior, o cada exportación
    arrastraría en memoria a todas las de antes. */
export type HechaCon = { idioma: Idioma; estado: Omit<Estado, NoCuenta> };

export const hechaCon = (e: Estado, idioma: Idioma): HechaCon => ({
  idioma,
  estado: Object.fromEntries(
    Object.entries(e).filter(([campo]) => !noCuentan.has(campo)),
  ) as Omit<Estado, NoCuenta>,
});

/** El estado, sin lo exportado si ya no es de lo que hay en pantalla.

    Se comparan los objetos por identidad y no por contenido: el estado no se edita
    en el lugar, así que un cambio siempre es un objeto nuevo. Volver a escribir el
    mismo número no la hace vencer.

    Devuelve el mismo objeto si no hay nada que sacar: quien lo use de clave (la
    auditoría lo hace) no tiene que volver a calcular. */
export function alDia(e: Estado, idioma: Idioma): Estado {
  if (!e.salida) return e;
  const antes = e.salida.hechaCon;
  const sigue =
    antes.idioma === idioma &&
    (Object.keys(antes.estado) as (keyof HechaCon['estado'])[]).every((campo) =>
      Object.is(antes.estado[campo], e[campo]),
    );
  return sigue ? e : { ...e, salida: null, entrega: null, exportado: false, salidaVencida: true };
}
