/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Las marcas de verificación de un perfil (docs/01 §8, docs/04 M6).

   **El sello no baja solo.** Una prueba parado hecha con un firmware queda como
   está mientras no haya un antecedente que la contradiga; lo que la app hace es
   dejar documentada la versión con la que se probó y la que declara la persona
   (decisión de Gon, 30-11-2026). Subirlo tampoco: eso exige evidencia y se revisa
   en el repositorio (regla 6 del proyecto).

   Antes la app bajaba el sello a «Desactualizado» cuando la versión declarada no
   era la probada, o cuando la prueba tenía más de dos años. Las dos cosas eran
   suposiciones: que el firmware nuevo rompe lo que andaba, y que el tiempo solo
   invalida una prueba. Ninguna de las dos es un antecedente.

   «Desactualizado» sigue existiendo como estado del perfil: lo pone quien revisa
   una verificación cuando hay con qué sostenerlo.

   Lo que sí se dice, sin interpretar: con qué versión se probó, cuándo, y si la
   que declara la persona es otra. */

import { huella } from '../io/huella';
import type { EstadoSello } from '../ui/Sello';
import type { Perfil } from './esquema';

export type SelloVisible = {
  /** El estado que declara el perfil. La app no lo cambia. */
  estado: EstadoSello;
  /** Versión con la que se probó, si la declara. */
  probada: string | null;
  /** Versión que declaró la persona, si la declaró. */
  declarada: string | null;
  /** Meses enteros desde la prueba. null si el perfil no tiene fecha. */
  meses: number | null;
  /** La declarada no es la probada. Se documenta, no baja el sello. */
  otraVersion: boolean;
};

export function selloVisible(
  p: Perfil,
  op: { firmware?: string | null; hoy?: Date } = {},
): SelloVisible {
  const v = p.verificacion;
  const probada = v.versionProbada ?? p.firmwareProbado ?? null;
  const declarada = limpiar(op.firmware);
  return {
    estado: v.estado,
    probada,
    declarada,
    meses: mesesDesde(v.fecha, op.hoy ?? new Date()),
    otraVersion: Boolean(declarada && probada && !mismaVersion(declarada, probada)),
  };
}

const limpiar = (s: string | null | undefined): string | null => {
  const x = (s ?? '').trim();
  return x.length > 0 ? x : null;
};

/** Dos versiones son la misma si se escriben igual, sin mirar espacios ni mayúsculas.
    No se intenta decidir cuál es más nueva: «01.00.0602», «v30» y «8.8.4» no se
    ordenan con la misma regla, y una comparación mal hecha diría cualquier cosa. */
const mismaVersion = (a: string, b: string): boolean => normal(a) === normal(b);

const normal = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Meses enteros entre la fecha de la prueba y hoy, para poder decir «hace tanto».
    Acepta «2026», «2026-04» y «2026-04-18», y toma siempre el último instante que
    esa precisión permite: nunca envejece una prueba más de lo que corresponde. */
export function mesesDesde(fecha: string | undefined, hoy: Date): number | null {
  const f = finDe(fecha);
  if (!f) return null;
  const meses = (hoy.getFullYear() - f.anio) * 12 + (hoy.getMonth() + 1 - f.mes);
  const porDia = hoy.getDate() < f.dia ? 1 : 0;
  return Math.max(0, meses - porDia);
}

function finDe(fecha: string | undefined): { anio: number; mes: number; dia: number } | null {
  if (!fecha) return null;
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(fecha.trim());
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = m[2] ? Number(m[2]) : 12;
  if (mes < 1 || mes > 12) return null;
  const dia = m[3] ? Number(m[3]) : diasDelMes(anio, mes);
  return { anio, mes, dia };
}

const diasDelMes = (anio: number, mes: number): number => new Date(anio, mes, 0).getDate();

/* ---------- huella del perfil (docs/01 §4: número y huella) ---------- */

/** SHA-256 del perfil con las claves ordenadas.

    Ordenar las claves tiene un motivo: la huella tiene que cambiar cuando cambia un
    dato y NO cuando alguien reordena el archivo. Es lo que ata una propuesta de
    verificación a los datos exactos que se probaron. */
export async function huellaDePerfil(p: Perfil): Promise<string> {
  return huella(new TextEncoder().encode(JSON.stringify(ordenado(p))));
}

function ordenado(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(ordenado);
  if (x === null || typeof x !== 'object') return x;
  const e = Object.entries(x as Record<string, unknown>).filter(([, v]) => v !== undefined);
  e.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(e.map(([k, v]) => [k, ordenado(v)]));
}
