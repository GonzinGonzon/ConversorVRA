/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La pantalla de términos de uso (docs/04 M7).

   Es una pantalla y no un documento aparte porque tiene que estar a mano desde el
   pie, sin salir de la app y sin conexión. El texto vive en content/legal/ y se
   dibuja con el mismo componente que la guía. */

import { useEffect, useState } from 'preact/hooks';
import { cargarLegal } from '../app/legal';
import { GuiaCompleta } from './Guia';
import type { Seccion } from '../app/guia';
import type { Props } from '../app/pantallas/tipos';

export function Terminos({ t, idioma, ir, e }: Props) {
  const [secciones, setSecciones] = useState<Seccion[]>([]);

  useEffect(() => {
    let vigente = true;
    void cargarLegal(idioma).then((s) => {
      if (vigente) setSecciones(s);
    });
    return () => {
      vigente = false;
    };
  }, [idioma]);

  return (
    <>
      <GuiaCompleta secciones={secciones} titulo={t('legalT')} />
      <div class="fila">
        <button type="button" onClick={() => ir(e.volverA)}>
          {t('back')}
        </button>
      </div>
    </>
  );
}
