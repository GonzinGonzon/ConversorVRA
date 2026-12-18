/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Cajón de guía. En escritorio es un cajón lateral; en celular, una hoja inferior
   (lo decide el CSS). Dos pestañas: la ayuda del paso en el que estás y la guía
   completa, que se lee de content/guia/*.md. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { cargarGuia, type Seccion } from '../app/guia';
import { CLAVE_AYUDA, SECCION_GUIA, type Paso } from '../app/flujo';
import { GuiaCompleta } from './Guia';
import { CLAVE_SELLO, CLAVE_SELLO_DESC, Sello, type EstadoSello } from './Sello';
import type { Clave, Idioma, Variables } from '../i18n/index';

type T = (c: Clave, v?: Variables) => string;

const ESTADOS: readonly EstadoSello[] = [
  'documentado',
  'verificado',
  'confirmado',
  'discrepante',
  'desactualizado',
];

const NIVELES = [
  ['bloquea', 'lvB', 'lvBD'],
  ['advierte', 'lvW', 'lvWD'],
  ['informa', 'lvI', 'lvID'],
  ['listo', 'lvO', 'lvOD'],
] as const;

const GLOSARIO = [
  ['gl1T', 'gl1D'],
  ['gl2T', 'gl2D'],
  ['gl3T', 'gl3D'],
  ['gl4T', 'gl4D'],
] as const;

export function CajonGuia({
  abierta,
  cerrar,
  paso,
  t,
  idioma,
  modoExperto,
  alternarExperto,
}: {
  abierta: boolean;
  cerrar: () => void;
  paso: Paso;
  t: T;
  idioma: Idioma;
  modoExperto: boolean;
  alternarExperto: () => void;
}) {
  const [pestana, setPestana] = useState<'paso' | 'completa'>('paso');
  const caja = useRef<HTMLDivElement>(null);
  const [secciones, setSecciones] = useState<Seccion[]>([]);

  useEffect(() => {
    if (!abierta || pestana !== 'completa') return;
    let vigente = true;
    void cargarGuia(idioma).then((s) => {
      if (vigente) setSecciones(s);
    });
    return () => {
      vigente = false;
    };
  }, [abierta, pestana, idioma]);

  /* Al abrirse se lleva el foco. Sin esto, el que lo abre desde un botón en el
     medio de la página se queda mirando donde estaba y la hoja aparece abajo,
     fuera de la vista (Gon, 17-12-2026). Con el foco adentro el navegador la
     trae a la vista y el lector de pantalla aterriza en el diálogo. */
  useEffect(() => {
    if (abierta) caja.current?.focus();
  }, [abierta]);

  // Escape cierra el cajón
  useEffect(() => {
    if (!abierta) return;
    const alTeclear = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') cerrar();
    };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [abierta, cerrar]);

  if (!abierta) return null;

  return (
    <div class="cajon" ref={caja} tabIndex={-1} role="dialog" aria-label={t('gT')} aria-modal="false">
      <div class="cajon-cabecera">
        <strong>{t('gT')}</strong>
        <button type="button" onClick={cerrar} aria-label={t('gClose')}>
          {t('gClose')}
        </button>
      </div>

      <div class="cajon-pestanas" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={pestana === 'paso'}
          onClick={() => setPestana('paso')}
        >
          {t('step')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={pestana === 'completa'}
          onClick={() => setPestana('completa')}
        >
          {t('gT')}
        </button>
      </div>

      <div class="cajon-cuerpo">
        {pestana === 'paso' ? (
          <>
            <p>{t(CLAVE_AYUDA[paso])}</p>

            {/* En celular el modo experto vive acá, no en la cabecera (docs/02). */}
            <div class="experto-cajon solo-celular">
              <button type="button" aria-pressed={modoExperto} onClick={alternarExperto}>
                {t('expert')}
              </button>
              <p class="apoyo">{t('exp.explainer')}</p>
            </div>

            <h3>{t('gColors')}</h3>
            <ul class="niveles">
              {NIVELES.map(([sev, nom, des]) => (
                <li key={sev}>
                  <span class="punto" data-sev={sev} aria-hidden="true" />
                  <strong>{t(nom)}</strong> {t(des)}
                </li>
              ))}
            </ul>

            <h3>{t('gMarks')}</h3>
            <ul class="marcas">
              {ESTADOS.map((s) => (
                <li key={s}>
                  <Sello estado={s} texto={t(CLAVE_SELLO[s])} />
                  <span class="apoyo">{t(CLAVE_SELLO_DESC[s])}</span>
                </li>
              ))}
            </ul>

            <h3>{t('gGloss')}</h3>
            <dl class="glosario">
              {GLOSARIO.map(([k, d]) => (
                <div key={k}>
                  <dt>{t(k)}</dt>
                  <dd>{t(d)}</dd>
                </div>
              ))}
            </dl>

            <p class="apoyo">
              <button
                type="button"
                class="enlace"
                onClick={() => {
                  setPestana('completa');
                  queueMicrotask(() =>
                    document.getElementById(SECCION_GUIA[paso])?.scrollIntoView(),
                  );
                }}
              >
                {t('gT')}
              </button>
            </p>
          </>
        ) : (
          <GuiaCompleta secciones={secciones} titulo={t('gT')} />
        )}
      </div>
    </div>
  );
}
