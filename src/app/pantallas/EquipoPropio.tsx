/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Paso 1: armar el equipo desde un archivo que ya anduvo (M9, bloque 3).

   Para quien tiene un terminal que no está en la lista. En vez de pedirle que
   complete un formulario de quince campos sobre un equipo que la app no conoce, se
   le pide **un archivo que ya haya andado en ese equipo** y se lee de ahí lo que se
   puede afirmar.

   Dos cosas que esta pantalla dice con todas las letras, porque son la diferencia
   entre un dato y una suposición (regla 6 del proyecto, D-135):

   - lo que se lee son **observaciones**: que un archivo de 312 polígonos haya andado
     no dice que el máximo sean 312, así que los conteos van a la nota de la fuente
     y no a `geometria.limite`;
   - el perfil queda **documentado**, nunca verificado: el sello lo dan las cinco
     pruebas del mapa de prueba, no un archivo.

   El perfil se puede bajar como JSON y, desde D-193, guardar en este dispositivo
   (P-55): sin eso, armar el perfil de un terminal que no está en la lista había que
   volver a hacerlo en cada recarga. Se guarda acá y en ningún otro lado; la lista de
   guardados está a la vista y cada uno se puede olvidar. */

import { useRef, useState } from 'preact/hooks';
import { Banda } from '../../ui/Banda';
import { PedirEquipo } from '../../ui/PedirEquipo';
import { decir, entero } from '../../i18n/formato';
import { dichoDe } from '../../i18n/error';
import type { Dicho } from '../../i18n/index';
import { leerArchivos } from '../../io/leer';
import { bajar } from '../destinos';
import {
  guardarPerfil,
  olvidarPerfil,
  olvidarTodos,
  perfilesGuardados,
  TOPE,
} from '../perfiles-guardados';
import { columnaSugerida } from '../auditoria';
import { CONFIG } from '../../config/app';
import { UNIDADES } from '../../config/unidades';
import { validarPerfil, type Perfil, type TipoEquipo } from '../../profiles/esquema';
import {
  DECLARADOS_VACIOS,
  nombreDelArchivoDePerfil,
  observarArchivo,
  perfilComoJson,
  perfilDesdeArchivo,
  queFaltaDeclarar,
  type DatosDeclarados,
  type Observado,
} from '../../profiles/desde-archivo';
import type { Lectura } from '../../io/leer';
import type { Props } from './tipos';

/** El tipo del flujo y el del perfil son el mismo equipo con otro nombre. */
const tipoDePerfil = (t: Props['e']['tipo']): TipoEquipo =>
  t === 'dron' ? 'dron' : t === 'avion' ? 'avion' : 'monitor';

export function EquipoPropio({ e, set, t, idioma }: Props) {
  const [lectura, setLectura] = useState<Lectura | null>(null);
  const [columna, setColumna] = useState('');
  const [datos, setDatos] = useState<DatosDeclarados>(DECLARADOS_VACIOS);
  /* Uno solo, salvo un perfil mal armado, que trae un renglón por campo. */
  const [error, setError] = useState<{ campo?: string; dicho: Dicho }[]>([]);
  const entradaShp = useRef<HTMLInputElement>(null);
  const entradaJson = useRef<HTMLInputElement>(null);

  const propio = e.perfilPropio;
  /* Se lee una vez al abrir la pantalla y se actualiza con lo que devuelve cada
     operación, en vez de volver a leer el almacenamiento en cada render. */
  const [guardados, setGuardados] = useState(perfilesGuardados);
  const yaGuardado = propio !== null && guardados.some((p) => p.id === propio.id);

  const usarPerfil = (p: Perfil) =>
    set({ perfilPropio: p, equipo: p.id, firmware: '' });

  const guardarEnElDispositivo = () => {
    if (!propio) return;
    const r = guardarPerfil(propio);
    setGuardados(r.perfiles);
    if (r.problema === 'lleno') setError([{ dicho: { clave: 'propioGuardarLleno', vars: { max: TOPE } } }]);
    else if (r.problema) setError([{ dicho: { clave: 'propioGuardarNoD' } }]);
    else setError([]);
  };

  const leerElArchivo = async (archivos: FileList | null) => {
    if (!archivos || archivos.length === 0) return;
    setError([]);
    try {
      const l = await leerArchivos([...archivos], { area: CONFIG.areaDeTrabajo });
      setLectura(l);
      setColumna(columnaSugerida(l) ?? '');
    } catch (err) {
      setLectura(null);
      setError([{ dicho: dichoDe(err).mensaje }]);
    }
  };

  /* Un perfil que se bajó antes. Se valida con el mismo validador que los del
     repositorio: un JSON que no cumple el esquema no se carga, porque un perfil mal
     formado es peor que no tener perfil. */
  const cargarPerfil = async (archivos: FileList | null) => {
    const archivo = archivos?.[0];
    if (!archivo) return;
    setError([]);
    try {
      const crudo: unknown = JSON.parse(await archivo.text());
      const p = crudo as Perfil;
      const problemas = validarPerfil(p);
      if (problemas.length > 0) {
        setError(problemas.map((x) => ({ campo: x.campo, dicho: x.problema })));
        return;
      }
      usarPerfil(p);
    } catch (err) {
      setError([{ dicho: dichoDe(err).mensaje }]);
    }
  };

  const observado: Observado | null = lectura ? observarArchivo(lectura, columna) : null;
  const faltan = queFaltaDeclarar(datos);

  const usarlo = () => {
    if (!observado || faltan.length > 0) return;
    const p = perfilDesdeArchivo(
      observado,
      { ...datos, tipo: tipoDePerfil(e.tipo) },
      new Date().toISOString().slice(0, 10),
    );
    usarPerfil(p);
  };

  const campo = (
    clave: keyof DatosDeclarados,
    etiqueta: string,
    nota?: string,
  ) => (
    <label class="campo">
      <span>{etiqueta}</span>
      <input
        type="text"
        value={datos[clave]}
        onInput={(ev) => setDatos({ ...datos, [clave]: ev.currentTarget.value })}
        autocomplete="off"
      />
      {nota ? <span class="apoyo">{nota}</span> : null}
    </label>
  );

  return (
    <details class="tarjeta">
      <summary>{t('propioT')}</summary>

      <p>{t('propioD')}</p>

      {error.length > 0 ? (
        <Banda sev="bloquea" rotulo={t('propioErrorT')}>
          {error
            .map(({ campo, dicho }) => (campo ? `${campo}: ` : '') + decir(dicho, t, idioma))
            .join(' · ')}
        </Banda>
      ) : null}

      {propio ? (
        <>
          <Banda sev="listo" rotulo={t('propioListoT')}>
            {t('propioListoD', { v: propio.id })}
          </Banda>
          <div class="fila">
            <button
              type="button"
              onClick={() =>
                bajar(
                  new TextEncoder().encode(perfilComoJson(propio)),
                  nombreDelArchivoDePerfil(propio),
                  'application/json',
                )
              }
            >
              {t('propioBajar')}
            </button>
            <button
              type="button"
              onClick={guardarEnElDispositivo}
              disabled={yaGuardado}
            >
              {t(yaGuardado ? 'propioGuardado' : 'propioGuardar')}
            </button>
            <button type="button" onClick={() => set({ perfilPropio: null, equipo: null })}>
              {t('propioSacar')}
            </button>
          </div>
        </>
      ) : null}

      {/* Lo guardado está a la vista y se puede olvidar: nada se acumula a escondidas. */}
      {guardados.length > 0 ? (
        <>
          <h3>{t('propioGuardadosT')}</h3>
          <p class="apoyo">{t('propioGuardadosD')}</p>
          <ul class="guardados">
            {guardados.map((p) => (
              <li key={p.id}>
                <span>{`${p.marca} ${p.modelos.join(' / ')}`}</span>
                <span class="fila">
                  <button type="button" onClick={() => usarPerfil(p)}>
                    {t('propioUsar')}
                  </button>
                  <button type="button" onClick={() => setGuardados(olvidarPerfil(p.id))}>
                    {t('propioOlvidar')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <div class="fila">
            <button type="button" onClick={() => setGuardados(olvidarTodos())}>
              {t('propioOlvidarTodos')}
            </button>
          </div>
        </>
      ) : null}

      {!observado ? (
        <div class="fila">
          <button type="button" onClick={() => entradaShp.current?.click()}>
            {t('propioElegir')}
          </button>
          <button type="button" onClick={() => entradaJson.current?.click()}>
            {t('propioCargar')}
          </button>
        </div>
      ) : null}

      <input
        ref={entradaShp}
        type="file"
        multiple
        accept=".shp,.shx,.dbf,.prj,.cpg,.zip"
        class="solo-lectores"
        onChange={(ev) => {
          void leerElArchivo(ev.currentTarget.files);
          ev.currentTarget.value = '';
        }}
      />
      <input
        ref={entradaJson}
        type="file"
        accept=".json"
        class="solo-lectores"
        onChange={(ev) => {
          void cargarPerfil(ev.currentTarget.files);
          ev.currentTarget.value = '';
        }}
      />

      {observado && lectura ? (
        <>
          <label class="campo">
            <span>{t('propioCol')}</span>
            <select value={columna} onChange={(ev) => setColumna(ev.currentTarget.value)}>
              {lectura.columnasNumericas.map((c) => (
                <option key={c.nombre} value={c.nombre}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </label>

          <table class="datos">
            <caption>{t('propioObsT')}</caption>
            <tbody>
              <Fila k={t('cObj')} v={entero(observado.objetos, idioma)} />
              <Fila k={t('cPartes')} v={entero(observado.partes, idioma)} />
              <Fila k={t('cVert')} v={entero(observado.vertices, idioma)} />
              <Fila k={t('campo.crs')} v={decir(observado.crsTexto, t, idioma)} />
              <Fila k={t('propioObsMulti')} v={t(observado.traeMultiparte ? 'bSi' : 'bNo')} />
              <Fila k={t('propioObsHuecos')} v={t(observado.traeHuecos ? 'bSi' : 'bNo')} />
              <Fila k={t('propioObsCero')} v={t(observado.traeCero ? 'bSi' : 'bNo')} />
            </tbody>
          </table>

          <Banda sev="informa" rotulo={t('propioObsNotaT')}>
            {t('propioObsNotaD')}
          </Banda>

          {observado.epsg === null ? <p class="apoyo">{t('propioSinEpsg')}</p> : null}

          {campo('marca', t('propioMarca'))}
          {campo('modelos', t('propioModelos'), t('propioModelosNota'))}

          {/* La unidad no sale del archivo: la declara quien llevó el archivo al
              equipo. Vacía queda vacía, y P09 lo va a decir. */}
          <label class="campo">
            <span>{t('propioUnidad')}</span>
            <select
              value={datos.unidad}
              onChange={(ev) => setDatos({ ...datos, unidad: ev.currentTarget.value })}
            >
              <option value="">{t('propioSinElegir')}</option>
              {UNIDADES.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.id}
                </option>
              ))}
            </select>
          </label>

          {campo('carpeta', t('propioCarpeta'), t('propioCarpetaNota'))}
          {campo('firmware', t('eFw'), t('eFwNote'))}
          {campo('nota', t('propioNota'))}

          {faltan.length > 0 ? (
            <p class="apoyo">
              {t('propioFalta', {
                v: faltan.map((f) => t(f === 'marca' ? 'propioMarca' : 'propioModelos')).join(' · '),
              })}
            </p>
          ) : null}

          <div class="fila">
            <button type="button" data-primario disabled={faltan.length > 0} onClick={usarlo}>
              {t('propioUsar')}
            </button>
          </div>
        </>
      ) : null}

      {/* Último, y fuera de la condición: el que abrió esto porque su monitor no
          está tiene que poder pedirlo igual, haya conseguido armar el perfil o no.
          Sale con lo que ya escribió arriba. */}
      <PedirEquipo t={t} declarado={datos} clase="" />
    </details>
  );
}

function Fila({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <th scope="row">{k}</th>
      <td>{v}</td>
    </tr>
  );
}
