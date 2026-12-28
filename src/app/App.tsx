/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Cáscara de la app: cabecera, avance, pasos, cajón de guía y pie.
   El flujo vive en flujo.ts; cada paso es una pantalla de pantallas/. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { cargar, IDIOMAS, traductor, type Diccionario, type Idioma } from '../i18n/index';
import { aplicarIdioma, aplicarTema, idiomaInicial, temaInicial, type Tema } from './preferencias';
import { NOMBRE, VERSION } from '../config/app';
import {
  CLAVE_AVANZAR,
  claveAvanzar,
  CLAVE_PASO,
  PASOS_NUMERADOS,
  anterior,
  motivoBloqueo,
  siguiente,
  type Estado,
  type Pantalla,
  type Paso,
} from './flujo';
import { perfilDe } from './auditoria';
import { conCambio, type Cambio } from './cambios';
import { puertaDeSalida } from './puerta';
import { alDia } from './salida-vigente';
import { estadoAlArrancar, guardarSesion, olvidarSesion } from './sesion';
import { aplicarActualizacion, consultar, vigilarActualizacion } from './actualizacion';
import { alSaberse, avanceDeSolapes, calculando } from './solapes';
import { Banda } from '../ui/Banda';
import { registrarDecision, type Decision } from './bitacora-app';
import { Pasadas } from '../ui/Pasadas';
import { PieEspinal } from '../ui/Espinal';
import { Terminos } from '../ui/Terminos';
import { CajonGuia } from '../ui/CajonGuia';
import { Inicio } from './pantallas/Inicio';
import { Aportes } from './pantallas/Aportes';
import { Cierre, Datos, Equipo, Exportar, Revision } from './pantallas/Pasos';
import { Reparaciones } from './pantallas/Reparaciones';
import { Archivo } from './pantallas/Archivo';
import type { Props } from './pantallas/tipos';

const ES_PASO = (p: Pantalla): p is Paso =>
  p !== 'aportes' && p !== 'guia' && p !== 'terminos';

/** Cada idioma escrito en ese idioma, que es lo que se entiende sin saberlo.
    No van en los JSON de textos: no se traducen, son los mismos en los tres. */
const NOMBRE_DEL_IDIOMA: Record<Idioma, string> = {
  'es-AR': 'Español',
  en: 'English',
  'pt-BR': 'Português',
};

export function App() {
  const [idioma, setIdioma] = useState<Idioma>(() => idiomaInicial());
  const [tema, setTema] = useState<Tema>(() => temaInicial());
  const [dic, setDic] = useState<Diccionario | null>(null);
  const [guardado, setEstado] = useState<Estado>(estadoAlArrancar);
  /* Lo exportado se controla acá, en el único lugar por donde pasa el estado a las
     pantallas: ninguna puede ofrecer archivos que ya no son de este trabajo. */
  const estado = useMemo(() => alDia(guardado, idioma), [guardado, idioma]);
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const [hayVersionNueva, setHayVersionNueva] = useState(false);
  /* Dos estados que la persona tiene que poder distinguir de un vistazo: la app
     está pensando y no conviene tocar nada, o está libre y se puede seguir
     (P-77, pedido de Gon el 17-12-2026). */
  const [pensando, setPensando] = useState(false);
  const [reciénLibre, setReciénLibre] = useState(false);
  const temporizador = useRef<number | undefined>(undefined);
  const [, repintar] = useState(0);
  const avance = avanceDeSolapes();

  useEffect(() => {
    let vigente = true;
    void cargar(idioma).then((d) => {
      if (vigente) setDic(d);
    });
    aplicarIdioma(idioma);
    return () => {
      vigente = false;
    };
  }, [idioma]);

  useEffect(() => aplicarTema(tema), [tema]);

  /* El proceso de la sesion suspendida (`sesion.ts`).

     Se anota al dejar de ver la pagina, que es justo cuando el sistema del celular
     puede descartarla, y se borra al volver a verla. No se anota en cada tecla:
     seria escribir en el disco todo el tiempo para nada, y dejaria algo escrito
     mientras la app se usa, que es lo que no tiene que pasar. */
  const ultimo = useRef(estado);
  ultimo.current = estado;
  useEffect(() => {
    const alCambiarLaVista = () => {
      if (document.visibilityState === 'hidden') {
        guardarSesion(ultimo.current);
        return;
      }
      olvidarSesion();
      /* Volver a la app es el momento de preguntar si hay version nueva: el que la
         tiene instalada y nunca la cierra no la pregunta de ninguna otra forma. */
      void consultar();
    };
    const alIrse = () => guardarSesion(ultimo.current);
    document.addEventListener('visibilitychange', alCambiarLaVista);
    window.addEventListener('pagehide', alIrse);
    const dejarDeVigilar = vigilarActualizacion(setHayVersionNueva);
    return () => {
      document.removeEventListener('visibilitychange', alCambiarLaVista);
      window.removeEventListener('pagehide', alIrse);
      dejarDeVigilar();
    };
  }, []);

  const set = useCallback(
    /* Por acá pasan todos los cambios: qué se cae con cada uno lo decide `conCambio`
       y no el botón que se apretó (D-265). */
    (cambio: Cambio) => setEstado((v) => conCambio(v, cambio)),
    [],
  );

  const ir = useCallback((p: Pantalla) => {
    setEstado((v) => {
      const indice = ES_PASO(p) ? PASOS_NUMERADOS.indexOf(p as Exclude<Paso, 'inicio'>) + 1 : 0;
      return {
        ...v,
        pantalla: p,
        volverA: ES_PASO(p) ? p : v.volverA,
        alcanzado: Math.max(v.alcanzado, indice),
      };
    });
    // al cambiar de pantalla el foco vuelve arriba, si no el teclado queda perdido
    queueMicrotask(() => document.getElementById('trabajo')?.focus());
  }, []);


  if (!dic) {
    return (
      <p style={{ padding: 24 }} aria-busy="true">
        …
      </p>
    );
  }

  const t = traductor(dic);
  const props: Props = { e: estado, set, ir, t, idioma, abrirGuia: () => setGuiaAbierta(true) };

  const alternarExperto = () => {
    const encendiendo = !estado.modoExperto;
    if (encendiendo) {
      set({ modoExperto: true });
      return;
    }
    /* Al apagarlo, todo bloqueo salteado vuelve a estar activo y la bitácora
       registra la revocación, una por regla (docs/01 §7). */
    const salteados = [...estado.salteados];
    set({ modoExperto: false, salteados: new Set() });
    for (const id of salteados) {
      void registrarDecision({ ...estado, modoExperto: false }, set, {
        tipo: 'bloqueo-restablecido',
        sobre: id,
        detalle: t('expRestablecido'),
      });
    }
  };
  /* Lo que se cayó con el último cambio va a la bitácora: si no, el informe diría que
     una reparación está aplicada, o confirmado un aviso que ya era otro (D-265). */
  useEffect(() => {
    const c = estado.caidas;
    if (!c) return;
    const anotar = (tipo: Decision['tipo'], sobre: readonly string[]) => {
      if (sobre.length === 0) return;
      void registrarDecision(estado, set, {
        tipo,
        sobre: sobre.join(', '),
        detalle: t('log.seCayo'),
      });
    };
    anotar('reparacion-deshecha', c.reparaciones);
    anotar('bloqueo-restablecido', c.salteados);
    anotar('confirmacion-deshecha', c.confirmadas);
  }, [estado.caidas]);

  /* Cuando el worker contesta hay que volver a pintar: el resultado no viene de
     un cambio de estado, viene de afuera. */
  useEffect(() => alSaberse(() => repintar((n) => n + 1)), []);

  /* El cálculo arranca mientras se arma el contexto, o sea durante el pintado, así
     que si está en curso se sabe recién después. Sin lista de dependencias a
     propósito: corre después de cada pintado y solo toca el estado si cambió. */
  useEffect(() => {
    const ahora = calculando();
    if (ahora === pensando) return;
    setPensando(ahora);
    if (ahora) {
      /* Arranca otro cálculo: el cartel verde del anterior se va YA. Antes se
         quedaba y se le sumaba el nuevo encima (Gon, 17-12-2026). */
      clearTimeout(temporizador.current);
      setReciénLibre(false);
      return;
    }
    /* Que termine es una noticia: se avisa en verde y se va sola, para no dejar
       un cartel permanente que nadie lea.

       El temporizador va en un ref y NO se devuelve como limpieza del efecto. Este
       efecto corre después de cada pintado, así que React limpiaba el `setTimeout`
       en el pintado siguiente, y como ahí `ahora === pensando` salía temprano sin
       poner otro: el cartel verde quedaba para siempre. Medido en el navegador:
       tenía que irse a los 5 s y a los 12 s seguía (D-218). */
    clearTimeout(temporizador.current);
    setReciénLibre(true);
    temporizador.current = window.setTimeout(() => setReciénLibre(false), 5000);
  });

  /* Lo único que sí es limpieza de verdad: al desmontar, cortar el temporizador. */
  useEffect(() => () => clearTimeout(temporizador.current), []);

  const pantalla = estado.pantalla;
  const esPaso = ES_PASO(pantalla);
  const paso: Paso = esPaso ? pantalla : estado.volverA;
  const indicePaso = PASOS_NUMERADOS.indexOf(paso as Exclude<Paso, 'inicio'>) + 1;
  const hayBloqueo = puertaDeSalida(estado).frenan.length > 0;
  const motivo = esPaso ? motivoBloqueo({ ...estado, pantalla }, hayBloqueo, pensando) : null;
  const eq = perfilDe(estado);
  const sigue = esPaso ? siguiente(paso) : null;
  const atras = esPaso ? anterior(paso) : null;

  const CONTENIDO: Record<Paso, () => preact.VNode> = {
    inicio: () => <Inicio {...props} />,
    equipo: () => <Equipo {...props} />,
    archivo: () => <Archivo {...props} />,
    datos: () => <Datos {...props} />,
    revision: () => <Revision {...props} />,
    reparaciones: () => <Reparaciones {...props} />,
    exportar: () => <Exportar {...props} />,
    cierre: () => <Cierre {...props} />,
  };

  return (
    <div class="app" data-experto={estado.modoExperto ? 'si' : 'no'}>
      {estado.modoExperto ? (
        <div class="franja-experto" role="status">
          <strong>{t('expertOn')}</strong>
          <span>{t('expertHint')}</span>
        </div>
      ) : null}

      {/* La version nueva ya esta bajada y esperando: entra cuando la persona lo
          pide, no sola (`actualizacion.ts`).

          **Era una cinta fina y no se veia** (Gon, 17-12-2026): tenia la version
          anterior instalada en Android y termino desinstalando y reinstalando a
          mano. Ahora es un aviso grande, pegado arriba de todo y por encima del de
          calculo, con el boton de actualizar ahi mismo. Sigue sin tapar la app:
          nadie tiene que actualizar para seguir trabajando. */}
      {hayVersionNueva ? (
        <div class="franja-version" role="alert">
          <Banda sev="advierte" rotulo={t('nuevaVersionT')}>
            {t('nuevaVersionD')}
            <p class="franja-version-accion">
              <button type="button" data-primario onClick={() => aplicarActualizacion(estado)}>
                {t('nuevaVersion')}
              </button>
            </p>
          </Banda>
        </div>
      ) : null}

      {/* Ocupado o libre, con color, ícono y texto: el color nunca va solo
          (regla 9 del proyecto). Mientras piensa, el botón de seguir queda
          deshabilitado y el motivo lo dice. */}
      {pensando || reciénLibre ? (
        <div class="franja-pensando" aria-live="polite">
          <Banda sev={pensando ? 'advierte' : 'listo'} rotulo={t(pensando ? 'pensandoT' : 'libreT')}>
            {t(pensando ? 'pensandoD' : 'libreD')}
            {pensando && avance !== null ? (
              <div
                class="avance"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(avance * 100)}
                aria-label={t('pensandoT')}
              >
                <div class="avance-riel">
                  <div class="avance-barra" style={{ width: `${Math.round(avance * 100)}%` }} />
                </div>
                <span class="avance-cifra">{t('avancePct', { p: String(Math.round(avance * 100)) })}</span>
              </div>
            ) : null}
          </Banda>
        </div>
      ) : null}

      <header class="cabecera">
        <button type="button" class="cabecera-marca" onClick={() => ir('inicio')}>
          {/* El mismo archivo que el ícono de la pestaña y el de la app instalable
              (D-167). Va por `BASE_URL` y no por una ruta fija: cuando la app se
              sirve en un subdirectorio —`espinal.com.ar/conversor/`— una ruta que
              empiece con «/» apunta a la raíz del sitio y no a la de la app.
              Es decorativo: al lado está el nombre escrito. */}
          <img
            class="logo-app"
            src={`${import.meta.env.BASE_URL}icono-192.png`}
            alt=""
            width="24"
            height="24"
          />
          {NOMBRE}
        </button>

        <div class="cabecera-acciones">
          {/* En celular el interruptor del modo experto no va acá sino dentro del
              cajón de guía (docs/02): en la cabecera no entra y la desborda. */}
          <button
            type="button"
            class="solo-escritorio"
            aria-pressed={estado.modoExperto}
            onClick={alternarExperto}
          >
            {t('expert')}
          </button>

          <button type="button" onClick={() => ir('aportes')}>
            {t('support')}
          </button>

          <button type="button" aria-expanded={guiaAbierta} onClick={() => setGuiaAbierta(!guiaAbierta)}>
            {t('guide')}
          </button>

          <label>
            <span class="solo-lectores">{t('langLabel')}</span>
            <select
              value={idioma}
              aria-label={t('langLabel')}
              onChange={(ev) => setIdioma(ev.currentTarget.value as Idioma)}
            >
              {IDIOMAS.map((i) => (
                <option key={i} value={i}>
                  {NOMBRE_DEL_IDIOMA[i]}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            aria-label={t('themeToggle')}
            onClick={() => setTema(tema === 'dark' ? 'light' : 'dark')}
          >
            {tema === 'dark' ? t('toLight') : t('toDark')}
          </button>
        </div>
      </header>

      {/* Cinta permanente mientras el equipo no esté verificado (docs/02) */}
      {eq && eq.verificacion.estado !== 'verificado' && eq.verificacion.estado !== 'confirmado' && paso !== 'inicio' ? (
        <div class="cinta" role="note">
          <span>{t('ribbonDoc')}</span>
          {/* Suelto al lado del aviso, no dentro de una frase: lleva caja, para
              que en el táctil se vea que es tocable sin tener que tocarlo (D-241). */}
          <button type="button" class="boton-chico" onClick={() => setGuiaAbierta(true)}>
            {t('ribbonLink')}
          </button>
        </div>
      ) : null}

      <div class="cuerpo" data-con-pasos={paso === 'inicio' ? 'no' : 'si'}>
        {paso !== 'inicio' ? (
          <nav class="panel-pasos" aria-label={t('progress')}>
            <Pasadas total={7} actual={indicePaso} rotulo={t('progress')} />
            <ol class="lista-pasos">
              {PASOS_NUMERADOS.map((p, i) => {
                const n = i + 1;
                const habilitado = n <= estado.alcanzado;
                return (
                  <li key={p}>
                    <button
                      type="button"
                      aria-current={p === paso ? 'step' : undefined}
                      disabled={!habilitado}
                      onClick={() => ir(p)}
                    >
                      {n}. {t(CLAVE_PASO[p])}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        ) : null}

        <main class="trabajo" id="trabajo" tabIndex={-1}>
          {paso !== 'inicio' ? (
            <p class="avance-movil">
              <Pasadas total={7} actual={indicePaso} rotulo={t('progress')} />
              <span>
                {t('step')} {indicePaso} {t('of')} 7 · {t(CLAVE_PASO[paso as Exclude<Paso, 'inicio'>])}
              </span>
            </p>
          ) : null}

          {estado.seCayeron && esPaso ? (
            <Banda sev="advierte" rotulo={t('caidasT')}>
              {t('caidasD')}
              <div class="fila">
                <button
                  type="button"
                  onClick={() => {
                    set({ seCayeron: false });
                    if (paso !== 'reparaciones') ir('reparaciones');
                  }}
                >
                  {t('seeRep')}
                </button>
                <button type="button" onClick={() => set({ seCayeron: false })}>
                  {t('caidasOk')}
                </button>
              </div>
            </Banda>
          ) : null}

          {pantalla === 'aportes' ? (
            <Aportes {...props} />
          ) : pantalla === 'terminos' ? (
            <Terminos {...props} />
          ) : (
            CONTENIDO[paso]()
          )}

          {esPaso && paso !== 'inicio' ? (
            <div class="acciones">
              {atras ? (
                <button type="button" onClick={() => ir(atras)}>
                  {t('back')}
                </button>
              ) : null}
              {sigue && paso !== 'cierre' ? (
                <button
                  type="button"
                  data-primario
                  disabled={motivo !== null}
                  onClick={() => ir(sigue)}
                >
                  {t(claveAvanzar(paso as keyof typeof CLAVE_AVANZAR, estado))}
                </button>
              ) : null}
              {motivo ? (
                <p class="motivo" role="status">
                  {t(motivo)}
                </p>
              ) : null}
            </div>
          ) : null}
        </main>
      </div>

      <footer class="pie">
        <PieEspinal t={t} />
        <p class="apoyo">{t('privacy')}</p>
        {/* Los términos tienen que estar a mano y sin conexión: son una pantalla
            más, no un documento en otro sitio (docs/04 M7). */}
        <p class="apoyo">
          <button type="button" class="enlace" onClick={() => ir('terminos')}>
            {t('legalLink')}
          </button>
        </p>
        {/* Al final del pie, y sin traducir: «v0.0.1» se lee igual en los tres
            idiomas. Sirve para que un informe de falla diga contra qué build se
            probó, así que sale del package.json y no de una constante a mano. */}
        <p class="apoyo pie-version">v{VERSION}</p>
      </footer>

      <CajonGuia
        abierta={guiaAbierta}
        cerrar={() => setGuiaAbierta(false)}
        paso={paso}
        t={t}
        idioma={idioma}
        modoExperto={estado.modoExperto}
        alternarExperto={alternarExperto}
      />
    </div>
  );
}
