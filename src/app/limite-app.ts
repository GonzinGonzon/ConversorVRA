/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Puente entre el límite del lote y el estado del flujo.

   Resuelve dos cosas que la interfaz no tiene por qué saber:
   - cómo pasa un archivo a un `EstadoLimite` listo para auditar;
   - cómo se traduce la respuesta de L02 a lotes y exclusiones.

   Los huecos de un polígono ya son exclusiones sin preguntar (docs/06 §5.2). */

import { leerLimite, type Entrada } from '../io/limite/leer-limite';
import { pareceGrados, type LimiteLeido, type PoligonoLimite } from '../io/limite/modelo';
import { medirRelacion, prepararMedicion, queSeSuperponen } from '../engine/limite/medir';
import { sinHuecosEnElContorno } from '../engine/limite/recortar';
import type { EstadoLimite, RespuestaL02 } from '../engine/contexto';
import { CONFIG } from '../config/app';
import type { Mapa } from '../engine/mapa';
import type { Crs } from '../io/prj';
import { enGrados, enMetros } from '../io/a-wgs84';

/** El DOMParser del navegador. Se pasa desde acá para que el motor no dependa
    de él y las pruebas puedan correr sin montar la app (D-62). */
export const crearDocumento = (xml: string): Document =>
  new DOMParser().parseFromString(xml, 'application/xml');

export async function leerDesdeArchivos(
  archivos: readonly File[],
  crsDeclarado?: Crs,
): Promise<LimiteLeido> {
  const entradas: Entrada[] = [];
  for (const f of archivos) {
    entradas.push({ nombre: f.name, datos: new Uint8Array(await f.arrayBuffer()) });
  }
  return leerLimite(entradas, {
    crearDocumento,
    ...(crsDeclarado ? { crsDeclarado } : {}),
  });
}

/** Cuando no hay que preguntar nada: un solo polígono sin huecos es el lote. */
export const esSimple = (l: LimiteLeido): boolean =>
  l.poligonos.length === 1 && (l.poligonos[0]?.huecos.length ?? 0) === 0;

/** Respuesta implícita para el caso simple, y para arrancar la pregunta. */
export function respuestaInicial(l: LimiteLeido): RespuestaL02 {
  const clases = new Map<number, 'lote' | 'exclusion'>();
  for (const p of l.poligonos) clases.set(p.n, 'lote');
  return { clases, elegidos: new Set(l.poligonos.map((p) => p.n)) };
}

/** Qué polígonos del límite se superponen con la prescripción (docs/06 §5.2).

    `null` = no se pudo saber (todavía no hay prescripción, o hay un solo polígono).
    Un conjunto vacío = se midió y ninguno se superpone, que es un dato: puede ser el
    límite de otro lote, o el CRS mal declarado, y L04 lo va a decir.

    La app NO elige el lote por su cuenta: preselecciona y la persona confirma. Pero
    tampoco puede dejar marcados todos los lotes de un archivo con muchos, porque
    entonces «hectáreas del lote» y «hectáreas sin polígono» cuentan campos que no
    son de este trabajo. */
export function sugerenciaL02(l: LimiteLeido, mapa: Mapa | null): Set<number> | null {
  if (!mapa || mapa.registros.length === 0) return null;
  if (l.poligonos.length < 2) return null;
  const registros = enGrados(mapa.registros, mapa.crs);
  if (!registros) return null;
  try {
    const tocan = queSeSuperponen(registros, l.poligonos, CONFIG.superposicionParaElegir);
    const elegidos = new Set<number>();
    l.poligonos.forEach((p, i) => {
      if (tocan[i]) elegidos.add(p.n);
    });
    return elegidos;
  } catch {
    return null;
  }
}

/** La respuesta con la que arranca la pregunta L02: todos lotes, y elegidos los que
    se superponen con la prescripción si se pudo medir. */
export function respuestaSugerida(
  l: LimiteLeido,
  sugeridos: ReadonlySet<number> | null,
): RespuestaL02 {
  const base = respuestaInicial(l);
  if (!sugeridos || sugeridos.size === 0) return base;
  return { clases: base.clases, elegidos: new Set(sugeridos) };
}

/** Separa en lotes y exclusiones. Los huecos van siempre a exclusiones. */
export function resolver(
  l: LimiteLeido,
  r: RespuestaL02,
): { lotes: PoligonoLimite[]; exclusiones: PoligonoLimite[] } {
  const lotes: PoligonoLimite[] = [];
  const exclusiones: PoligonoLimite[] = [];

  for (const p of l.poligonos) {
    const clase = r.clases.get(p.n) ?? 'lote';
    if (clase === 'exclusion') {
      exclusiones.push(p);
      continue;
    }
    if (!r.elegidos.has(p.n)) continue; // es lote, pero no de este trabajo
    lotes.push(p);
    // un hueco del lote ya es una exclusión, sin preguntar
    for (const h of p.huecos) {
      exclusiones.push({ n: p.n, exterior: h, huecos: [], nombre: p.nombre });
    }
  }
  return { lotes, exclusiones };
}

/** Arma el estado con las mediciones hechas, si se pueden hacer.

    `sinHuecos` es la reparación de L08 ya aplicada: se saca acá, antes de medir,
    para que las hectáreas del lote del informe sean las que de verdad se van a
    escribir. Se pasa en cada rearmado porque `resolver` siempre parte de `leido`. */
export function estadoDe(
  l: LimiteLeido,
  respuesta: RespuestaL02 | null,
  mapa: Mapa | null,
  sinHuecos = false,
): EstadoLimite {
  if (!respuesta) {
    return {
      clase: 'cargado',
      leido: l,
      respuesta: null,
      lotes: [],
      exclusiones: [],
      medida: null,
      sinHuecos: false,
    };
  }
  const resuelto = resolver(l, respuesta);
  /* Las exclusiones quedan como están: `resolver` ya puso cada hueco ahí, así que
     sacarlo del contorno no pierde el obstáculo (L06 lo sigue viendo). */
  const lotes = sinHuecos ? sinHuecosEnElContorno(resuelto.lotes) : resuelto.lotes;
  const { exclusiones } = resuelto;

  let medida = null;
  if (mapa && !enMetros(mapa.crs) && mapa.registros.length > 0 && (lotes.length > 0 || exclusiones.length > 0)) {
    try {
      medida = medirRelacion(
        prepararMedicion(mapa.registros, lotes, exclusiones),
        mapa.registros.map((r) => r.numero),
      );
    } catch {
      /* Una geometría que el recortador no pueda procesar deja las reglas de
         relación sin medir, pero no tumba la auditoría (docs/06 §8). */
      medida = null;
    }
  }
  return { clase: 'cargado', leido: l, respuesta, lotes, exclusiones, medida, sinHuecos };
}

/** El mismo límite, con la reparación de L08 puesta o sacada.

    Lo usan aplicar y deshacer. Rehace lotes, exclusiones y mediciones desde el
    archivo leído, igual que deshacer una reparación rehace el mapa desde el
    original: así no queda un límite a medias. */
export function limiteCon(l: EstadoLimite, mapa: Mapa | null, sinHuecos: boolean): EstadoLimite {
  if (l.clase !== 'cargado' || !l.respuesta) return l;
  return estadoDe(l.leido, l.respuesta, mapa, sinHuecos);
}

/** Superficie de cada polígono, para rotular la pregunta L02. */
export { pareceGrados };
