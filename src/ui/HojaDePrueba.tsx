/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* La hoja «Probá parado», para imprimir y llevar al equipo (docs/01 §9, docs/04 M5).

   Es la única parte de la salida que se imprime y se escribe a mano, así que está
   pensada para eso: en blanco y negro, con un croquis de las cinco figuras para
   saber cuál es cuál caminando, y con los casilleros vacíos para tildar y las
   líneas para firmar. La imprime el navegador, no `pdf-lib`: así sale con la
   tipografía de la app y sin bajar nada.

   No se ve en pantalla. Al imprimir, la regla de `base.css` deja solo esta hoja. */

import { CLAVE_FIGURA, type T } from '../report/etiquetas';
import { GRILLA, type Figura } from '../io/mapa-de-prueba';
import { dosis as fDosis } from '../i18n/formato';
import type { Idioma } from '../i18n/index';

export type DatosHoja = {
  /** Nombre del equipo, o null si no se eligió. */
  equipo: string | null;
  archivo: string;
  /** Uno por columna de dosis, con el nombre que quedó en el archivo. */
  productos: readonly { columna: string; unidad: string; fueraDeZona: number | null }[];
  figuras: readonly Figura[];
  /** Huella del .shp de salida: ata la hoja a los archivos que se llevaron. */
  huella: string | null;
};

export function HojaDePrueba({
  d,
  t,
  idioma,
}: {
  d: DatosHoja;
  t: T;
  idioma: Idioma;
}) {
  return (
    <section class="hoja-prueba" aria-hidden="true">
      <header>
        <h1>{t('testT')}</h1>
        <p>{t('hoja.sub')}</p>
      </header>

      <table class="hoja-datos">
        <tbody>
          <tr>
            <th scope="row">{t('rep.equipo')}</th>
            <td>{d.equipo ?? '—'}</td>
          </tr>
          <tr>
            <th scope="row">{t('rep.entrada')}</th>
            <td>{d.archivo}</td>
          </tr>
          {d.productos.map((p, n) => {
            const rotulo = (clave: 'fCol' | 'fUnit' | 'fZone') =>
              d.productos.length > 1 ? `${t('dProdN', { n: n + 1 })} · ${t(clave)}` : t(clave);
            return [
              <tr key={`c${n}`}>
                <th scope="row">{rotulo('fCol')}</th>
                <td>
                  <strong>{p.columna}</strong>
                </td>
              </tr>,
              <tr key={`u${n}`}>
                <th scope="row">{rotulo('fUnit')}</th>
                <td>
                  <strong>{p.unidad}</strong>
                </td>
              </tr>,
              <tr key={`z${n}`}>
                <th scope="row">{rotulo('fZone')}</th>
                <td>
                  <strong>
                    {p.fueraDeZona === null ? t('rep.enMonitor') : fDosis(p.fueraDeZona, idioma)}
                  </strong>
                </td>
              </tr>,
            ];
          })}
        </tbody>
      </table>

      {/* Sin mapa de prueba no hay figuras que tildar, asi que la seccion entera
          no va: un croquis vacio con una tabla sin filas es peor que nada. */}
      {d.figuras.length > 0 ? (
        <>
      <h2>{t('hoja.figuras')}</h2>
      <div class="hoja-croquis">
        <Croquis figuras={d.figuras} t={t} idioma={idioma} />
        <table class="hoja-figuras">
          <thead>
            <tr>
              <th scope="col">{t('hoja.fig')}</th>
              <th scope="col">{t('hoja.espera')}</th>
              <th scope="col">{t('hoja.que')}</th>
              <th scope="col">{t('hoja.ok')}</th>
            </tr>
          </thead>
          <tbody>
            {d.figuras.map((f, n) => (
              <tr key={f.n}>
                <td>{f.n}</td>
                <td class="cifra">
                  {fDosis(f.dosis, idioma)} {d.productos[0]?.unidad}
                </td>
                <td>{t(CLAVE_FIGURA[n] ?? 'hoja.que')}</td>
                <td class="hoja-casillero" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        </>
      ) : null}

      <h2>{t('hoja.pasos')}</h2>
      <ol class="hoja-pasos">
        {(['c1', 'c2', 'c3', 'c4', 'c5'] as const).map((clave) => (
          <li key={clave}>
            <span class="hoja-casillero" />
            <span>{t(clave)}</span>
          </li>
        ))}
      </ol>

      <h2>{t('hoja.notas')}</h2>
      <div class="hoja-lineas">
        <span />
        <span />
        <span />
      </div>

      <div class="hoja-firma">
        <p>
          {t('hoja.reviso')}: <span class="hoja-raya" />
        </p>
        <p>
          {t('hoja.cuando')}: <span class="hoja-raya" />
        </p>
      </div>

      {d.huella ? <p class="hoja-huella">{t('rep.huella', { h: d.huella })}</p> : null}
    </section>
  );
}

/* El croquis. Las figuras están en una grilla de 3 x 2 de cuadrados de 100 m, y acá
   se dibujan a escala. La fila 0 va abajo porque es la del sur: en el mapa la y
   crece hacia el norte y en la pantalla crece hacia abajo, así que se da vuelta. */
function Croquis({
  figuras,
  t,
  idioma,
}: {
  figuras: readonly Figura[];
  t: T;
  idioma: Idioma;
}) {
  const { lado, paso } = GRILLA;
  const ancho = paso * 2 + lado;
  const alto = paso + lado;
  const margen = 14;

  return (
    <svg
      class="hoja-svg"
      viewBox={`${-margen} ${-margen} ${ancho + margen * 2} ${alto + margen * 2}`}
      width="300"
      height="210"
      role="img"
      aria-label={t('hoja.figuras')}
    >
      {/* Norte arriba. Una raya y una N: en blanco y negro se sigue leyendo. */}
      <g class="hoja-norte">
        <line x1={ancho} y1={-2} x2={ancho} y2={-18} />
        <text x={ancho} y={-22}>
          N
        </text>
      </g>

      {figuras.map((f) => {
        const y = (1 - f.fila) * paso;
        return (
          <g key={f.n}>
            {/* El número va en CADA parte: dos cuadrados con el mismo número es lo
                que hace ver de un vistazo que son un solo objeto. Con el número en
                una sola parte, la otra parece una figura más, sin rótulo. */}
            {Array.from({ length: f.partes }, (_, parte) => {
              const x = (f.columna + parte) * paso;
              return (
                <g key={parte}>
                  <rect x={x} y={y} width={lado} height={lado} class="hoja-fig" />
                  {/* Arriba a la izquierda y abajo al centro: así no se superponen
                      con el hueco de la figura 5, que ocupa el medio. */}
                  <text x={x + 8} y={y + 32} class="hoja-n">
                    {f.n}
                  </text>
                  <text x={x + lado / 2} y={y + lado - 8} class="hoja-dosis">
                    {fDosis(f.dosis, idioma)}
                  </text>
                </g>
              );
            })}
            {f.hueco ? (
              <rect
                x={f.columna * paso + 30}
                y={y + 30}
                width={40}
                height={40}
                class="hoja-hueco"
              />
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
