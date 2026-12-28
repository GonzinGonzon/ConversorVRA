/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Vista previa del mapa: cuadrícula, sin mapa de fondo, con la rampa de dosis,
   norte y escala (docs/02, «Varios dispositivos y uso en campo»).

   No hay pedido a ningún servicio de mapas: se dibujan los polígonos del archivo y
   nada más. Funciona sin conexión, que es el punto.

   La rampa es ColorBrewer YlGn de tres clases (design/tokens.css), confirmada por
   Gon en D-114. */

import type { Lectura } from '../io/leer';
import type { Anillo, Registro } from '../io/shp';
import { cajaDe } from '../io/geometria';
import { enGrados } from '../io/a-wgs84';
import type { Crs } from '../io/prj';
import type { PoligonoLimite } from '../io/limite/modelo';
import type { Clave, Idioma, Variables } from '../i18n/index';
import { dosis as fDosis, entero, hectareas, porcentaje } from '../i18n/formato';

type T = (c: Clave, v?: Variables) => string;

/** Clase de dosis de cada registro: 1, 2 o 3. Sin dato = null. */
export function clasificar(valores: readonly (number | null)[], cortes: readonly number[]): (1 | 2 | 3 | null)[] {
  return valores.map((v) => {
    if (v === null || v === undefined) return null;
    if (cortes.length === 0) return 2;
    if (v <= (cortes[0] as number)) return 1;
    if (cortes.length < 2 || v <= (cortes[1] as number)) return 2;
    return 3;
  });
}

/** Cortes de las tres clases. Con tres valores distintos o menos, cada uno es una
    clase. Con más, cuantiles, y la leyenda lo dice. */
export function cortesDe(distintos: readonly number[]): { cortes: number[]; metodo: 'valores' | 'cuantiles' } {
  if (distintos.length <= 3) {
    return { cortes: distintos.slice(0, 2) as number[], metodo: 'valores' };
  }
  const orden = [...distintos].sort((a, b) => a - b);
  const q = (p: number) => orden[Math.min(orden.length - 1, Math.floor(p * orden.length))] as number;
  return { cortes: [q(1 / 3), q(2 / 3)], metodo: 'cuantiles' };
}

const ALTO = 300;

export function VistaPrevia({
  lectura,
  clases,
  porDosis,
  unidad,
  metodo,
  t,
  idioma,
  limite: limiteDado,
  registros: registrosDados,
  crs,
  marcados,
  puntos: puntosDados,
}: {
  lectura: Lectura;
  clases: readonly (1 | 2 | 3 | null)[];
  porDosis: readonly { dosis: number; hectareas: number }[];
  unidad: string;
  metodo: 'valores' | 'cuantiles';
  t: T;
  idioma: Idioma;
  /** El límite del lote, si está cargado. Se dibuja como capa, no con color:
      el semáforo queda reservado a la severidad (docs/06 §9). */
  limite?: {
    lotes: readonly PoligonoLimite[];
    exclusiones: readonly PoligonoLimite[];
    crs: Crs;
  };
  /** En qué sistema están los `registros`. Por defecto, el del archivo. */
  crs?: Crs | undefined;
  /** Los polígonos a dibujar. Por defecto los del archivo; la revisión pasa los del
      mapa de trabajo, que después de una reparación ya no son los mismos. */
  registros?: readonly Registro[];
  /** Números de registro a marcar: los que nombra un hallazgo (pedido de Gon,
      30-11-2026). Se marcan con un trazo grueso y punteado, y el texto de al lado
      dice cuántos son: el marcado nunca va solo con color. */
  marcados?: ReadonlySet<number>;
  /** Puntos exactos a señalar, en grados. Para G04: dónde se cruza el contorno.
      «Los tramos 156 y 158 se cruzan» no se encuentra a ojo en el mapa. */
  puntos?: readonly (readonly [number, number])[];
}) {
  /* Se dibuja en grados aunque el mapa o el límite sigan en metros: si no, el lote sale
     deformado, y una capa en metros no cae encima de la otra (D-257). */
  const sistema = crs ?? lectura.crs;
  const propios = registrosDados ?? lectura.shp.registros;
  const registros = enGrados(propios, sistema) ?? propios;
  const limite = limiteDado
    ? {
        lotes: limiteDado.lotes.map((p) => poligonoEnGrados(p, limiteDado.crs)),
        exclusiones: limiteDado.exclusiones.map((p) => poligonoEnGrados(p, limiteDado.crs)),
      }
    : undefined;
  const puntos = puntosDados ? anillosEnGrados([puntosDados], sistema)[0] : undefined;
  const caja = cajaConLimite(
    registros === lectura.shp.registros ? lectura.caja : cajaDe(registros),
    limite,
  );
  if (!caja) return null;

  /* Proyección simple para dibujar: longitud corregida por el coseno de la latitud
     del centro, para que el lote no salga estirado. No se usa para medir: las
     hectáreas salen de la fórmula geodésica, no de estos píxeles. */
  const latMedia = ((caja.minY + caja.maxY) / 2) * (Math.PI / 180);
  const kx = Math.cos(latMedia);
  const anchoGrados = (caja.maxX - caja.minX) * kx;
  const altoGrados = caja.maxY - caja.minY;
  const escala = altoGrados > 0 ? ALTO / altoGrados : 1;
  const ancho = Math.max(1, Math.round(anchoGrados * escala));

  const aX = (lon: number) => (lon - caja.minX) * kx * escala;
  const aY = (lat: number) => ALTO - (lat - caja.minY) * escala;

  const camino = (r: Registro): string =>
    r.anillos
      .map((anillo) => anillo.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${aX(x).toFixed(1)} ${aY(y).toFixed(1)}`).join('') + 'Z')
      .join('');

  // barra de escala: se elige un número redondo de metros que entre en el ancho
  const metrosPorGrado = 111320 * kx;
  const anchoMetros = (caja.maxX - caja.minX) * metrosPorGrado;
  const objetivo = anchoMetros / 4;
  const redondos = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000];
  const metros = redondos.reduce((a, b) => (Math.abs(b - objetivo) < Math.abs(a - objetivo) ? b : a), redondos[0] as number);
  /* Qué fracción del ancho del mapa mide la barra. Antes esto se pasaba como
     píxeles de CSS, pero son unidades del viewBox: coincidían solo mientras el
     dibujo se dibujaba a escala 1. Con el lote más ancho que la columna —lo
     normal en un celular— la barra salía más larga que los metros que declaraba.
     Como fracción es exacta, porque el marco tiene la misma forma que el dibujo. */
  const reglaFr = ancho > 0 ? ((metros / metrosPorGrado) * kx * escala) / ancho : 0.25;

  return (
    <div class="previa">
      <div
        class="previa-lienzo"
        style={`--mapa-rel:${(ancho / ALTO).toFixed(4)};--regla-fr:${reglaFr.toFixed(4)}`}
      >
        <svg
          viewBox={`0 0 ${ancho} ${ALTO}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={t('legendT')}
        >
          <defs>
            <pattern id="cuadricula" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M20 0H0V20" fill="none" stroke="var(--line)" stroke-width="0.5" />
            </pattern>
            {/* Las capas se distinguen por trama, no por color: así se leen en
                blanco y negro y sin ver bien el color (docs/06 §9). */}
            <pattern id="trama-excl" width="6" height="6" patternUnits="userSpaceOnUse">
              <path d="M0 6L6 0" stroke="var(--ink)" stroke-width="1" />
            </pattern>
            <pattern id="trama-fuera" width="6" height="6" patternUnits="userSpaceOnUse">
              <path d="M0 6L6 0M0 0L6 6" stroke="var(--ink)" stroke-width="0.8" />
            </pattern>
          </defs>
          <rect width={ancho} height={ALTO} fill="url(#cuadricula)" />

          {/* Las exclusiones van debajo de la prescripción para que se vea qué
              polígono las pisa. */}
          {(limite?.exclusiones ?? []).map((p, i) => (
            <path
              key={`excl-${i}`}
              d={caminoDeLimite(p, aX, aY)}
              fill="url(#trama-excl)"
              stroke="var(--ink)"
              stroke-width="1"
              fill-rule="evenodd"
            />
          ))}
          {registros.map((r, i) => {
            const c = clases[i];
            return (
              <path
                key={r.numero}
                d={camino(r)}
                fill={c ? `var(--dose-${c})` : 'transparent'}
                stroke="var(--dose-edge)"
                stroke-width="0.6"
                fill-rule="evenodd"
              />
            );
          })}

          {/* Los polígonos que nombra el hallazgo, arriba de todo. Dos trazos: uno
              claro y ancho abajo y uno oscuro punteado encima, para que se vean
              tanto sobre un manchón oscuro como sobre el fondo. */}
          {marcados && marcados.size > 0
            ? registros
                .filter((r) => marcados.has(r.numero))
                .map((r) => (
                  <g key={`marca-${r.numero}`}>
                    <path d={camino(r)} fill="none" stroke="var(--panel)" stroke-width="5" fill-rule="evenodd" />
                    <path
                      d={camino(r)}
                      fill="none"
                      stroke="var(--ink)"
                      stroke-width="2"
                      stroke-dasharray="4 3"
                      fill-rule="evenodd"
                    />
                  </g>
                ))
            : null}

          {/* El límite va arriba de todo, en línea punteada: tiene que verse por
              encima de los manchones sin taparlos. */}
          {(limite?.lotes ?? []).map((p, i) => (
            <path
              key={`lote-${i}`}
              d={caminoDeLimite(p, aX, aY)}
              fill="none"
              stroke="var(--ink)"
              stroke-width="2"
              stroke-dasharray="6 4"
              fill-rule="evenodd"
            />
          ))}
          {/* Dónde está el problema. Una cruz dentro de un círculo: se ve sobre
              cualquier color y se sigue viendo impresa en blanco y negro. */}
          {(puntos ?? []).map(([lon, lat], i) => {
            const x = aX(lon);
            const y = aY(lat);
            return (
              <g key={`punto-${i}`} class="previa-punto">
                <circle cx={x} cy={y} r="7" fill="var(--panel)" stroke="var(--ink)" stroke-width="1.5" />
                <path
                  d={`M${x - 4} ${y - 4}L${x + 4} ${y + 4}M${x - 4} ${y + 4}L${x + 4} ${y - 4}`}
                  stroke="var(--ink)"
                  stroke-width="1.5"
                />
              </g>
            );
          })}
        </svg>

        <span class="previa-norte" aria-hidden="true">
          <svg viewBox="0 0 16 28" width="14" height="24">
            <path d="M8 2 L12 10 H4 Z" fill="var(--ink)" />
          </svg>
          {t('prevNorte')}
        </span>
        <span class="previa-escala" aria-hidden="true">
          <span class="previa-regla" />
          <span class="cifra">{t('prevEscala', { n: entero(metros, idioma) })}</span>
        </span>
      </div>

      {limite && (limite.lotes.length > 0 || limite.exclusiones.length > 0) ? (
        <>
          <h3>{t('limLegT')}</h3>
          <ul class="leyenda">
            {limite.lotes.length > 0 ? (
              <li>
                <span class="muestra muestra-limite" />
                <span>{t('limLegLimite')}</span>
              </li>
            ) : null}
            {limite.exclusiones.length > 0 ? (
              <li>
                <span class="muestra muestra-excl" />
                <span>{t('limLegExcl')}</span>
              </li>
            ) : null}
          </ul>
        </>
      ) : null}

      <LeyendaDosis porDosis={porDosis} unidad={unidad} t={t} idioma={idioma} metodo={metodo} />
    </div>
  );
}

function LeyendaDosis({
  porDosis,
  unidad,
  t,
  idioma,
  metodo,
}: {
  porDosis: readonly { dosis: number; hectareas: number }[];
  unidad: string;
  t: T;
  idioma: Idioma;
  metodo: 'valores' | 'cuantiles';
}) {
  const total = porDosis.reduce((a, b) => a + b.hectareas, 0);
  const { cortes } = cortesDe(porDosis.map((d) => d.dosis));
  const claseDe = (v: number): 1 | 2 | 3 =>
    cortes.length === 0 || v <= (cortes[0] as number) ? 1 : cortes.length < 2 || v <= (cortes[1] as number) ? 2 : 3;

  return (
    <>
      <h3>{t('legendT')}</h3>
      <ul class="leyenda">
        {porDosis.map((d) => (
          <li key={d.dosis}>
            <span class="muestra" data-clase={claseDe(d.dosis)} />
            <span class="cifra">
              {fDosis(d.dosis, idioma)} {unidad}
            </span>
            {/* el separador decimal lo pone el idioma, igual que las hectáreas */}
            <span class="apoyo cifra">
              {hectareas(d.hectareas, idioma)} ha ({porcentaje(total > 0 ? (d.hectareas / total) * 100 : 0, idioma)})
            </span>
          </li>
        ))}
      </ul>
      <p class="apoyo">
        {t('prevNote')} · {t(metodo === 'cuantiles' ? 'prevCuantiles' : 'prevValores')}
      </p>
    </>
  );
}


/** La caja tiene que abarcar la prescripción y el límite: si no, el límite queda
    cortado o directamente fuera del dibujo. */
function anillosEnGrados(
  anillos: readonly (readonly (readonly [number, number])[])[],
  crs: Crs,
): Anillo[] {
  const propios = anillos as Anillo[];
  return enGrados([{ numero: 0, tipo: 5, anillos: propios }], crs)?.[0]?.anillos ?? propios;
}

function poligonoEnGrados(p: PoligonoLimite, crs: Crs): PoligonoLimite {
  const [exterior = p.exterior, ...huecos] = anillosEnGrados([p.exterior, ...p.huecos], crs);
  return { ...p, exterior, huecos };
}

function cajaConLimite(
  caja: Lectura['caja'],
  limite?: { lotes: readonly PoligonoLimite[]; exclusiones: readonly PoligonoLimite[] },
): Lectura['caja'] {
  if (!limite) return caja;
  const anillos = [...limite.lotes, ...limite.exclusiones].flatMap((p) => [p.exterior, ...p.huecos]);
  if (anillos.length === 0) return caja;
  let minX = caja?.minX ?? Infinity;
  let minY = caja?.minY ?? Infinity;
  let maxX = caja?.maxX ?? -Infinity;
  let maxY = caja?.maxY ?? -Infinity;
  for (const a of anillos)
    for (const [x, y] of a) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : caja;
}

/** Un polígono del límite con sus huecos, como un solo camino. */
function caminoDeLimite(
  p: PoligonoLimite,
  aX: (lon: number) => number,
  aY: (lat: number) => number,
): string {
  return [p.exterior, ...p.huecos]
    .map(
      (anillo) =>
        anillo
          .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${aX(x).toFixed(1)} ${aY(y).toFixed(1)}`)
          .join('') + 'Z',
    )
    .join('');
}
