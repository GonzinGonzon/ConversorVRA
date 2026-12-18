/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El límite del lote en la interfaz (docs/06 §9).

   Tres piezas:
   - el recuadro de carga, más chico que el de la prescripción porque es opcional;
   - la pregunta L02, que es una lista de opciones con etiquetas, no un gesto;
   - el resumen de lo cargado, con quitarlo o cambiarlo.

   Sin límite no se muestra un error: se muestra «Sin límite del lote» y lo que eso
   significa. Es opcional de verdad. */

import { useMemo, useRef, useState } from 'preact/hooks';
import { Banda } from './Banda';
import { entero, hectareas } from '../i18n/formato';
import { aHectareas, areaDelAnillo } from '../io/geometria';
import { ErrorDeLimite, type PoligonoLimite } from '../io/limite/modelo';
import {
  esSimple,
  estadoDe,
  leerDesdeArchivos,
  respuestaInicial,
  respuestaSugerida,
  resolver,
  sugerenciaL02,
} from '../app/limite-app';
import { registrarDecision } from '../app/bitacora-app';
import { reproyectarLimite, sePuedeReproyectar } from '../io/limite/reproyectar';
import { compatibles, describir } from '../io/prj';
import { mapaDeTrabajo } from '../app/auditoria';
import type { RespuestaL02 } from '../engine/contexto';
import type { Props } from '../app/pantallas/tipos';

/** Hectáreas de un polígono del límite: exterior menos huecos. */
export const haDe = (p: PoligonoLimite): number =>
  aHectareas(Math.abs(areaDelAnillo(p.exterior))) -
  p.huecos.reduce((a, h) => a + aHectareas(Math.abs(areaDelAnillo(h))), 0);

export function RecuadroLimite({ e, set, t, idioma }: Props) {
  const [arrastrando, setArrastrando] = useState(false);
  const [error, setError] = useState<{ mensaje: string; detalle: string } | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  const cargar = async (archivos: FileList | null) => {
    if (!archivos || archivos.length === 0) return;
    setLeyendo(true);
    setError(null);
    try {
      const leido = await leerDesdeArchivos([...archivos]);
      const reemplaza = e.limite.clase === 'cargado';
      // si no hay nada que preguntar, se resuelve solo
      const respuesta: RespuestaL02 | null = esSimple(leido) ? respuestaInicial(leido) : null;
      const limite = estadoDe(leido, respuesta, mapaDeTrabajo(e));
      set({ limite });
      void registrarDecision(e, set, {
        tipo: 'valor-declarado',
        sobre: 'limite',
        detalle: `${t(reemplaza ? 'log.limiteReemplazado' : 'log.limiteCargado')} · ${t('limFormatDet', { fmt: leido.formato })}`,
      });
    } catch (err) {
      setError({
        mensaje: err instanceof Error ? err.message : String(err),
        detalle: err instanceof ErrorDeLimite ? err.detalle : '',
      });
    } finally {
      setLeyendo(false);
    }
  };

  const quitar = () => {
    set({ limite: { clase: 'no-cargado' } });
    void registrarDecision(e, set, {
      tipo: 'valor-declarado',
      sobre: 'limite',
      detalle: t('log.limiteQuitado'),
    });
  };

  const cargado = e.limite.clase === 'cargado' ? e.limite : null;

  /* Poner el límite en el sistema de la prescripción. No corre solo: mueve
     geometría, así que lo aprieta la persona y queda en el registro (D-213). Se
     ofrece solo cuando hace falta Y se puede: un botón que no va a funcionar es
     peor que no tenerlo. */
  const hayQueReproyectar =
    cargado !== null &&
    e.lectura !== null &&
    compatibles(e.lectura.crs, cargado.leido.crs) === 'distintos' &&
    sePuedeReproyectar(cargado.leido.crs, e.lectura.crs);

  const reproyectar = () => {
    if (!cargado || !e.lectura) return;
    const nuevo = reproyectarLimite(cargado.leido, e.lectura.crs);
    if (!nuevo) {
      setError({ mensaje: t('limReproyNo'), detalle: '' });
      return;
    }
    const respuesta: RespuestaL02 | null = esSimple(nuevo) ? respuestaInicial(nuevo) : null;
    set({ limite: estadoDe(nuevo, respuesta, mapaDeTrabajo(e)) });
    void registrarDecision(e, set, {
      tipo: 'valor-declarado',
      sobre: 'limite',
      detalle: t('limReproyOk', { c: e.lectura.crsTexto }),
    });
  };

  return (
    <section class="limite">
      <h3>{t('limT')}</h3>
      <p class="apoyo">{t('limD')}</p>

      {leyendo ? <p aria-live="polite">{t('arcLeyendo')}</p> : null}

      {error ? (
        <Banda sev="bloquea" rotulo={t('arcErrorT')}>
          {error.mensaje}
          {error.detalle ? <div>{error.detalle}</div> : null}
        </Banda>
      ) : null}

      {cargado ? (
        <>
          <table class="datos">
            <tbody>
              <tr>
                <th scope="row">{t('limFormatDet', { fmt: '' }).replace(/:\s*$/, '')}</th>
                <td class="cifra">{cargado.leido.formato}</td>
              </tr>
              <tr>
                <th scope="row">{t('limLoaded', { n: '', ha: '' }).split(':')[0] ?? ''}</th>
                <td class="cifra">
                  {entero(cargado.leido.poligonos.length, idioma)} ·{' '}
                  {hectareas(cargado.leido.poligonos.reduce((a, p) => a + haDe(p), 0), idioma)} ha
                </td>
              </tr>
              {/* Lo que se usa para revisar no es todo lo que trae el archivo: con
                  varios lotes, la revisión corre contra los que se eligieron. Sin
                  esta fila, un archivo de 2.272 ha parecía el lote del trabajo. */}
              {cargado.respuesta ? (
                <tr>
                  <th scope="row">{t('limEnUso')}</th>
                  <td class="cifra">
                    {t('limEnUsoV', {
                      n: entero(cargado.lotes.length, idioma),
                      tot: entero(cargado.leido.poligonos.length, idioma),
                      ha: hectareas(
                        cargado.medida?.haLote ??
                          cargado.lotes.reduce((a, p) => a + haDe(p), 0),
                        idioma,
                      ),
                    })}
                    {cargado.exclusiones.length > 0
                      ? ` · ${t('limEnUsoX', { n: entero(cargado.exclusiones.length, idioma) })}`
                      : ''}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>

          {cargado.leido.avisos.length > 0 ? (
            <ul class="avisos">
              {cargado.leido.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          ) : null}

          {hayQueReproyectar ? (
            <Banda sev="bloquea" rotulo={t('fL09T')}>
              {t('fL09D', { p: e.lectura?.crsTexto ?? '', l: describir(cargado.leido.crs) })}
              <div class="fila">
                <button type="button" data-primario onClick={reproyectar}>
                  {t('limReproy')}
                </button>
              </div>
              <p class="nota">{t('limReproyD')}</p>
            </Banda>
          ) : null}

          <div class="fila">
            <button type="button" onClick={() => entrada.current?.click()}>
              {t('limReplace')}
            </button>
            <button type="button" onClick={quitar}>
              {t('limRemove')}
            </button>
          </div>
        </>
      ) : (
        <div
          class="soltar soltar-chico"
          data-arrastrando={arrastrando ? 'si' : undefined}
          onDragOver={(ev) => {
            ev.preventDefault();
            setArrastrando(true);
          }}
          onDragLeave={() => setArrastrando(false)}
          onDrop={(ev) => {
            ev.preventDefault();
            setArrastrando(false);
            void cargar(ev.dataTransfer?.files ?? null);
          }}
        >
          <strong>{t('limDropT')}</strong>
          <div class="fila">
            <button type="button" onClick={() => entrada.current?.click()}>
              {t('choose')}
            </button>
          </div>
          <p class="apoyo">{t('limDropHint')}</p>
          <p class="apoyo">{t('limLater')}</p>
        </div>
      )}

      <input
        ref={entrada}
        type="file"
        multiple
        accept=".shp,.shx,.dbf,.prj,.cpg,.zip,.kml,.kmz,.geojson,.json"
        class="solo-lectores"
        onChange={(ev) => void cargar(ev.currentTarget.files)}
      />
    </section>
  );
}

/* ---------- la pregunta L02 ---------- */

/** Miniatura del polígono, para reconocerlo sin leer coordenadas. */
function Miniatura({ p }: { p: PoligonoLimite }) {
  const puntos = [p.exterior, ...p.huecos];
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const a of puntos)
    for (const [x, y] of a) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  const ancho = maxX - minX || 1;
  const alto = maxY - minY || 1;
  const escala = 40 / Math.max(ancho, alto);
  const camino = (a: typeof p.exterior) =>
    a
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${((x - minX) * escala).toFixed(1)} ${(40 - (y - minY) * escala).toFixed(1)}`)
      .join('') + 'Z';

  return (
    <svg viewBox="0 0 44 44" width="40" height="40" aria-hidden="true" class="miniatura">
      <path d={camino(p.exterior)} fill="var(--panel)" stroke="var(--ink)" stroke-width="1.5" />
      {p.huecos.map((h, i) => (
        <path key={i} d={camino(h)} fill="var(--bg)" stroke="var(--ink)" stroke-width="1" />
      ))}
    </svg>
  );
}

export function PreguntaL02({ e, set, t, idioma }: Props) {
  const cargado = e.limite.clase === 'cargado' ? e.limite : null;
  const [borrador, setBorrador] = useState<RespuestaL02 | null>(null);
  /* Qué polígonos se superponen con la prescripción. Se mide una sola vez por
     archivo cargado: con muchos lotes la cuenta no es gratis. */
  const sugeridos = useMemo(
    () => (cargado ? sugerenciaL02(cargado.leido, mapaDeTrabajo(e)) : null),
    [cargado?.leido],
  );
  if (!cargado || cargado.respuesta) return null;

  const actual = borrador ?? respuestaSugerida(cargado.leido, sugeridos);

  const marcar = (n: number, clase: 'lote' | 'exclusion') => {
    const clases = new Map(actual.clases);
    clases.set(n, clase);
    const elegidos = new Set(actual.elegidos);
    if (clase === 'exclusion') elegidos.delete(n);
    else elegidos.add(n);
    setBorrador({ clases, elegidos });
  };

  const elegir = (n: number, si: boolean) => {
    const elegidos = new Set(actual.elegidos);
    if (si) elegidos.add(n);
    else elegidos.delete(n);
    setBorrador({ clases: actual.clases, elegidos });
  };

  const confirmar = () => {
    /* Volver a responder L02 rehace lotes y exclusiones desde el archivo, así que
       hay que volver a sacar los huecos si ya se habían sacado: si no, la
       reparación de L08 se deshacía sola y nada lo decía. */
    const limite = estadoDe(cargado.leido, actual, mapaDeTrabajo(e), cargado.sinHuecos);
    set({ limite });
    const { lotes, exclusiones } = resolver(cargado.leido, actual);
    void registrarDecision(e, set, {
      tipo: 'valor-declarado',
      sobre: 'L02',
      detalle: t('fL02oD', { lotes: lotes.length, excl: exclusiones.length }),
    });
    setBorrador(null);
  };

  const lotes = cargado.leido.poligonos.filter((p) => (actual.clases.get(p.n) ?? 'lote') === 'lote');
  const variosLotes = lotes.length > 1;

  return (
    <section class="tarjeta">
      <h3>{t('limQT')}</h3>
      <p>{t('limQD')}</p>
      {/* Qué se preseleccionó y por qué. Sin esto, un archivo con muchos lotes deja
          todos marcados y las hectáreas del lote cuentan campos de otro trabajo. */}
      {sugeridos ? (
        <p class="apoyo">
          {sugeridos.size > 0
            ? t('limQSug', {
                n: entero(sugeridos.size, idioma),
                tot: entero(cargado.leido.poligonos.length, idioma),
              })
            : t('limQSugNada')}
        </p>
      ) : null}

      <ul class="l02">
        {cargado.leido.poligonos.map((p) => {
          const clase = actual.clases.get(p.n) ?? 'lote';
          return (
            <li key={p.n}>
              <Miniatura p={p} />
              <div class="l02-datos">
                <strong>{t('limQItem', { n: p.n, ha: hectareas(haDe(p), idioma) })}</strong>
                {sugeridos?.has(p.n) ? <span class="etiqueta">{t('limQTocan')}</span> : null}
                {p.nombre ? <div class="apoyo">{p.nombre}</div> : null}
                <div class="fila">
                  <button
                    type="button"
                    aria-pressed={clase === 'lote'}
                    onClick={() => marcar(p.n, 'lote')}
                  >
                    {t('limQLote')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={clase === 'exclusion'}
                    onClick={() => marcar(p.n, 'exclusion')}
                  >
                    {t('limQExcl')}
                  </button>
                </div>
                {variosLotes && clase === 'lote' ? (
                  <label class="fila">
                    <input
                      type="checkbox"
                      checked={actual.elegidos.has(p.n)}
                      onChange={(ev) => elegir(p.n, ev.currentTarget.checked)}
                    />
                    <span>{t('limQEste')}</span>
                  </label>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      <div class="fila">
        <button type="button" data-primario onClick={confirmar}>
          {t('limQConfirm')}
        </button>
      </div>
    </section>
  );
}

/* ---------- sin límite ---------- */

export function SinLimite({ t }: Pick<Props, 't'>) {
  return (
    <p class="apoyo">
      <strong>{t('limNone')}</strong> {t('limNoneD')}
    </p>
  );
}
