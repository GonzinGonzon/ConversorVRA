/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El motor: corre las reglas y ordena lo que encontraron.

   Dos cosas que hace a propósito:
   - Junta las reglas que no se pudieron correr en un solo aviso. Una regla que no
     corrió no es una regla que pasó, y el informe tiene que decirlo.
   - Ordena por severidad, no por el orden en que están escritas las reglas: lo que
     frena el paso va primero. */

import { REGLAS } from './reglas';
import { REGLAS_LIMITE } from './reglas-limite';
import { enMetros } from '../io/a-wgs84';
import type { Contexto, Hallazgo, Motivo, NoVerificable, Regla, Salida, Severidad } from './contexto';

export type Auditoria = {
  hallazgos: Hallazgo[];
  noVerificables: NoVerificable[];
  /** Reglas que corrieron sin encontrar nada. Van al informe, no a la pantalla. */
  limpias: string[];
  /** Reglas que no corrieron porque no aplican (sin equipo elegido, por ejemplo). */
  reglasCorridas: string[];
};

const ORDEN: Record<Severidad, number> = { bloquea: 0, advierte: 1, informa: 2, listo: 3 };

/** Cada motivo tiene su propio texto: el de perfil y el del limite no se mezclan. */
const CLAVE_MOTIVO = {
  'sin-dato-de-perfil': 'noVerifD',
  'sin-limite': 'noEvalSin',
  'falta-L02': 'noEvalL02',
  'sin-superficie': 'noEvalSinSup',
  'solapes-calculandose': 'noEvalCalc',
  'solapes-sin-comparar': 'noEvalSolapes',
  'limite-midiendose': 'noEvalMide',
  'limite-sin-medir': 'noEvalNoMide',
  'falta-ancho': 'noEvalAncho',
  'falta-fecha': 'noEvalFecha',
  'falta-incremento': 'noEvalPaso',
  'falta-tarea': 'noEvalTarea',
  'falta-wgs84': 'noEvalMetros',
  'limite-descartado': 'noEvalDesc',
} as const;

/* Estos ya tienen su propia advertencia (G07b y L04b). Repetirlos en «No evaluadas» sería
   decir lo mismo dos veces en la misma pantalla (D-263). */
const YA_AVISADO: ReadonlySet<Motivo> = new Set(['solapes-sin-comparar', 'limite-sin-medir']);

function agruparPorMotivo(lista: readonly NoVerificable[]): [Motivo, NoVerificable[]][] {
  const mapa = new Map<Motivo, NoVerificable[]>();
  for (const x of lista) {
    const ya = mapa.get(x.motivo);
    if (ya) ya.push(x);
    else mapa.set(x.motivo, [x]);
  }
  return [...mapa.entries()];
}

/* Una regla `porProducto` corre una vez por cada producto de la operación.

   El id del PRIMER producto no lleva sufijo, así que con un solo producto —el
   caso de siempre— no cambia absolutamente nada: los mismos ids, las mismas
   confirmaciones guardadas, los mismos salteos. A partir del segundo el id lleva
   «#2», «#3»: `confirmadas` y `salteados` se guardan por id, y dos hallazgos de
   la misma regla para productos distintos no pueden pisarse. */
const conProducto = (c: Contexto, i: number): Contexto => {
  const p = c.productos[i];
  if (!p) return c;
  return { ...c, ...p, resumen: c.resumenes[i] ?? null, indiceProducto: i };
};

function marcar(s: Salida, i: number, columna: string, varios: boolean): Salida {
  if (i === 0 && !varios) return s;
  const suf = i === 0 ? '' : `#${i + 1}`;
  return {
    hallazgos: s.hallazgos.map((h) => ({
      ...h,
      id: `${h.id}${suf}`,
      ...(varios ? { producto: columna } : {}),
    })),
    noVerificables: s.noVerificables.map((x) => ({ ...x, id: `${x.id}${suf}` })),
  };
}

/** Todas las reglas: las de la prescripcion y las del limite. */
export const TODAS: readonly Regla[] = [...REGLAS, ...REGLAS_LIMITE];

export function auditar(c: Contexto, reglas: readonly Regla[] = TODAS): Auditoria {
  const hallazgos: Hallazgo[] = [];
  const noVerificables: NoVerificable[] = [];
  const limpias: string[] = [];
  const reglasCorridas: string[] = [];

  for (const regla of reglas) {
    /* Una regla que necesita el limite y no lo tiene no se corre: queda no
       evaluada con el motivo, y el informe la lista en «Verificaciones no
       realizadas». No se da por aprobada (D-46). */
    if (regla.requiere?.includes('limite') && c.limite.clase !== 'cargado') {
      reglasCorridas.push(regla.id);
      noVerificables.push({
        id: regla.id,
        motivo: c.limite.clase === 'descartado' ? 'limite-descartado' : 'sin-limite',
      });
      continue;
    }
    if (regla.mideEnElTerreno && enMetros(c.mapa.crs)) {
      reglasCorridas.push(regla.id);
      noVerificables.push({ id: regla.id, motivo: 'falta-wgs84' });
      continue;
    }
    const cuantos = regla.porProducto ? Math.max(1, c.productos.length) : 1;
    const varios = regla.porProducto === true && c.productos.length > 1;

    for (let i = 0; i < cuantos; i++) {
      const cp = regla.porProducto ? conProducto(c, i) : c;
      const salida = marcar(regla.evaluar(cp), i, cp.columna, varios);
      const id = i === 0 ? regla.id : `${regla.id}#${i + 1}`;
      reglasCorridas.push(id);
      hallazgos.push(...salida.hallazgos);
      noVerificables.push(...salida.noVerificables);
      if (salida.hallazgos.length === 0 && salida.noVerificables.length === 0) {
        limpias.push(id);
      }
    }
  }

  hallazgos.sort((a, b) => ORDEN[a.sev] - ORDEN[b.sev]);

  /* Una línea por motivo con todo lo que no se pudo verificar, para no llenar la
     pantalla. Se agrupa por motivo porque no es lo mismo «falta un dato del
     perfil» que «no cargaste el límite»: la persona hace cosas distintas. */
  for (const [motivo, lista] of agruparPorMotivo(noVerificables)) {
    if (YA_AVISADO.has(motivo)) continue;
    hallazgos.push({
      id: `no-verificable-${motivo}`,
      sev: 'informa',
      titulo: 'noVerifT',
      detalle: CLAVE_MOTIVO[motivo],
      vars: { n: lista.length, v: lista.map((x) => x.id).join(', ') },
      seConfirma: false,
    });
  }

  return { hallazgos, noVerificables, limpias, reglasCorridas };
}

export const bloqueos = (h: readonly Hallazgo[]) => h.filter((x) => x.sev === 'bloquea');

/** Los bloqueos que todavía frenan el paso: los salteados en modo experto ya no.

    El hallazgo NO se saca de la auditoría ni del informe. Saltearlo es una
    decisión, no una desaparición: el informe lo sigue mostrando como bloqueo y la
    bitácora dice quién lo salteó y por qué (regla 11). Lo único que cambia es que
    el flujo deja seguir, que es para lo que existe el modo experto.

    Los que llevan `noSeSaltea` frenan siempre. */
export const bloqueosQueFrenan = (
  h: readonly Hallazgo[],
  salteados: ReadonlySet<string>,
): Hallazgo[] => bloqueos(h).filter((x) => x.noSeSaltea || !salteados.has(x.id));

/* Qué reglas empeoran si se aplica una reparación (caso F-R17 de docs/06 §8).

   El ejemplo del anexo: recortar al límite parte manchones y puede subir la
   cantidad de polígonos por encima del máximo del perfil, o sea arreglar L05 y
   romper P04. Eso se muestra ANTES de confirmar, no después de aplicar. */
export function reglasQueEmpeoran(antes: Contexto, despues: Contexto): Hallazgo[] {
  const previo = auditar(antes);
  const nuevo = auditar(despues);

  const gravedad: Record<Severidad, number> = { listo: 0, informa: 1, advierte: 2, bloquea: 3 };
  const antesPorId = new Map(previo.hallazgos.map((h) => [h.id, h]));
  /* Lo que no se podía revisar con el mapa en metros no lo empeora reproyectar: ya
     estaba, y recién ahora se ve. L09 es la excepción y es real: el límite estaba en
     los mismos metros y deja de coincidir (D-257). */
  const sinRevisar = new Set(
    previo.noVerificables.filter((x) => x.motivo === 'falta-wgs84' && x.id !== 'L09').map((x) => x.id),
  );

  return nuevo.hallazgos.filter((h) => {
    if (h.id.startsWith('no-verificable')) return false;
    // la regla son los tres primeros: «G07b» y «A03#2» son de G07 y de A03
    if (sinRevisar.has(h.id.slice(0, 3))) return false;
    const viejo = antesPorId.get(h.id);
    const nivelViejo = viejo ? gravedad[viejo.sev] : 0;
    return gravedad[h.sev] > nivelViejo;
  });
}

export const porConfirmar = (h: readonly Hallazgo[], confirmadas: ReadonlySet<string>) =>
  h.filter((x) => x.seConfirma && !confirmadas.has(x.id));

/** Para el informe: qué se revisó, qué no se pudo y qué salió bien.

    Cada regla cuenta una sola vez, para que las tres sumen las revisadas. La que
    encontró algo y además no pudo terminar va con las no evaluadas: contarla con las
    otras diría que se miró todo (D-263). */
export function resumenParaElInforme(a: Auditoria): {
  revisadas: number;
  conHallazgo: number;
  noVerificables: number;
  limpias: number;
} {
  const sinTerminar = new Set(a.noVerificables.map((x) => x.id));
  const limpias = new Set(a.limpias);
  return {
    revisadas: a.reglasCorridas.length,
    conHallazgo: a.reglasCorridas.filter((id) => !sinTerminar.has(id) && !limpias.has(id)).length,
    noVerificables: sinTerminar.size,
    limpias: limpias.size,
  };
}
