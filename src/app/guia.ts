/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Carga y parseo de la guia completa (content/guia/*.md, 15 secciones con ids
   estables). El parseo devuelve una estructura, no HTML: se dibuja con componentes,
   asi no hace falta insertar HTML crudo y la politica de seguridad de contenido
   sigue siendo estricta. La guia solo usa titulos de nivel 2 con id, parrafos,
   listas con guion, listas numeradas y negrita. Nada mas. */
import type { Idioma } from '../i18n/index';

export type Trozo = { t: 'texto'; v: string } | { t: 'fuerte'; v: string };

export type Bloque =
  | { t: 'parrafo'; trozos: Trozo[] }
  | { t: 'lista'; numerada: boolean; items: Trozo[][] };

export type Seccion = { id: string; titulo: string; bloques: Bloque[] };

const cache = new Map<Idioma, Seccion[]>();

export async function cargarGuia(idioma: Idioma): Promise<Seccion[]> {
  const ya = cache.get(idioma);
  if (ya) return ya;
  const mod =
    idioma === 'en'
      ? await import('../../content/guia/en.md?raw')
      : idioma === 'pt-BR'
        ? await import('../../content/guia/pt-BR.md?raw')
        : await import('../../content/guia/es-AR.md?raw');
  const secciones = parsear(mod.default);
  cache.set(idioma, secciones);
  return secciones;
}

/** Negrita con dos asteriscos. Lo demas es texto tal cual. */
export function trozos(linea: string): Trozo[] {
  const salida: Trozo[] = [];
  let resto = linea;
  const re = /\*\*([^*]+)\*\*/;
  let m = re.exec(resto);
  while (m) {
    if (m.index > 0) salida.push({ t: 'texto', v: resto.slice(0, m.index) });
    salida.push({ t: 'fuerte', v: m[1] as string });
    resto = resto.slice(m.index + m[0].length);
    m = re.exec(resto);
  }
  if (resto) salida.push({ t: 'texto', v: resto });
  return salida;
}

export function parsear(texto: string): Seccion[] {
  // sacar el frontmatter
  const cuerpo = texto.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const lineas = cuerpo.split(/\r?\n/);

  const secciones: Seccion[] = [];
  let actual: Seccion | null = null;
  let lista: { t: 'lista'; numerada: boolean; items: Trozo[][] } | null = null;

  const cerrarLista = () => {
    if (lista && actual) actual.bloques.push(lista);
    lista = null;
  };

  for (const linea of lineas) {
    const l = linea.trim();

    const enc = /^##\s+(.+?)\s*\{#([\w-]+)\}\s*$/.exec(l);
    if (enc) {
      cerrarLista();
      actual = { id: enc[2] as string, titulo: enc[1] as string, bloques: [] };
      secciones.push(actual);
      continue;
    }
    if (!actual) continue;

    if (l === '') {
      cerrarLista();
      continue;
    }

    const guion = /^[-*]\s+(.+)$/.exec(l);
    const numero = /^\d+\.\s+(.+)$/.exec(l);
    if (guion || numero) {
      const numerada = Boolean(numero);
      if (!lista || lista.numerada !== numerada) {
        cerrarLista();
        lista = { t: 'lista', numerada, items: [] };
      }
      lista.items.push(trozos((guion ?? numero)![1] as string));
      continue;
    }

    cerrarLista();
    const ultimo = actual.bloques.at(-1);
    if (ultimo && ultimo.t === 'parrafo') {
      // linea suelta dentro del mismo parrafo
      ultimo.trozos.push({ t: 'texto', v: ' ' }, ...trozos(l));
    } else {
      actual.bloques.push({ t: 'parrafo', trozos: trozos(l) });
    }
  }
  cerrarLista();
  return secciones;
}
