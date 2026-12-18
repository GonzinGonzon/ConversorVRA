/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Los términos de uso (content/legal/*.md).

   Se leen con el MISMO parser que la guía: títulos de nivel 2 con id, párrafos,
   listas y negrita. Nada de insertar HTML crudo, así la política de seguridad de
   contenido sigue siendo estricta.

   Los ids de sección son iguales en los tres idiomas y una prueba lo verifica: si
   alguien agrega una sección en castellano y se olvida de las otras dos, falla. */

import { parsear, type Seccion } from './guia';
import type { Idioma } from '../i18n/index';

const cache = new Map<Idioma, Seccion[]>();

export async function cargarLegal(idioma: Idioma): Promise<Seccion[]> {
  const ya = cache.get(idioma);
  if (ya) return ya;
  const mod =
    idioma === 'en'
      ? await import('../../content/legal/en.md?raw')
      : idioma === 'pt-BR'
        ? await import('../../content/legal/pt-BR.md?raw')
        : await import('../../content/legal/es-AR.md?raw');
  const secciones = parsear(mod.default);
  cache.set(idioma, secciones);
  return secciones;
}
