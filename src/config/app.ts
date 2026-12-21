/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Configuracion en un solo lugar. Los valores marcados TODO(P-NN) son provisorios:
   los define Gon en docs/05-decisiones-y-pendientes.md y no se deciden en el código. */

/** Nombre del proyecto, elegido por Gon el 01-12-2026 (P-01). La busqueda de
    antecedentes en el INPI sigue pendiente y es tramite, no codigo. */
export const NOMBRE = 'Conversor de prescripciones';

/** Version de la app, inyectada desde el package.json en el build (vite.config.ts).
    El informe la declara: si estuviera escrita a mano, un dia diria otra cosa. */
export const VERSION: string = __VERSION__;

/** Lema. No se traduce en ningun idioma (docs/02, "Idiomas"). */
export const LEMA_ESPINAL = 'Territorio en datos';

export const CONFIG = {
  /** Umbral de advertencia del balance de producto. Confirmado por Gon (P-04).
      Configurable por el usuario en modo experto. */
  umbralBalance: 0.1,

  /** Por debajo de esta variacion de superficie, una reparacion se considera
      tecnica. Confirmado por Gon (P-03): 0,01 %. */
  toleranciaTecnica: 0.0001,

  /** Minimo de caracteres de la justificacion en modo experto.
      TODO(P-18): propuesta de 10, sin confirmar. */

  /** Preseleccionar el idioma por navigator.language en la primera visita.
      Confirmado por Gon (P-18, D-195). En false arranca siempre en es-AR. */
  preseleccionarIdioma: true,

  /** Excedente de superficie tolerado fuera del limite del lote, como proporcion
      de lo tratado. Confirmado por Gon (P-29): 0,5 %. */
  excedenteTolerado: 0.005,

  /** Cuanto de lo tratado tiene que caer dentro del limite para que se considere
      el lote correcto. Gon lo subio de 0,5 a 0,9 (P-29): por debajo del 90 % la
      regla L04 advierte. Con 0 % bloquea el limite, que no cambio. */
  superposicionMinima: 0.9,

  /** Más que esto y el lote no puede ser un lote: algo se leyó mal, casi siempre
      un límite en metros tomado como grados. Es la red de L10. 100.000 ha son
      1.000 km²: más grande que cualquier lote real y mucho más chico que el
      disparate que produce un CRS equivocado (36 mil millones de ha, medido). */
  loteMaximoHa: 100_000,

  /** Que fraccion de lo tratado tiene que caer dentro de un poligono del limite
      para preseleccionarlo como lote de este trabajo (L02). Los lotes comparten
      alambrado y la prescripcion pisa al vecino por unos metros cuadrados: sin
      este corte se elegian dos o tres lotes en vez de uno. Confirmado por Gon
      (P-41): 1 %. Es preseleccion, no decision: la persona confirma siempre. */
  superposicionParaElegir: 0.01,

  /** Por debajo de esto, un pedazo que queda tras recortar es una astilla que no
      sirve llevar al monitor. Confirmado por Gon (P-29). */
  fragmentoMinimoHa: 0.05,

  /** A partir de esta parte de lo tratado, una reparación que QUITA superficie
      deja de ser una limpieza y pasa a ser otra cosa, y hay que decirlo fuerte.

      Sale de un caso real (D-237): en un mapa de aplicación por manchones, con
      924 polígonos de 4×4 m, «eliminar los fragmentos mínimos» se llevaba 4,34 de
      21,34 ha. El 20 % del lote, y el costo estaba en la tabla, pero entre seis
      cifras. Quitar astillas del recorte anda bien por debajo del 1 %; esto era
      otro orden. El aviso no bloquea ni esconde la opción: la pone en contexto. */
  quitaDemasiado: 0.02,

  /** Hasta que superficie una zona es «chica» para M02.
      TODO(P-26): propuesta de 0,25 ha, sin confirmar.

      Es un sustituto, y se dice: lo que de verdad decide si el equipo alcanza a
      estabilizar la dosis es el ancho de trabajo y el tiempo de respuesta del
      controlador, y ningun perfil los declara todavia (regla 6, D-219). Mientras
      tanto se mira el tamano de la zona, que es lo que si se puede medir. */
  zonaChicaHa: 0.25,

  /** Cuanta de la superficie tratada tiene que caer en zonas chicas para que M02
      hable. Confirmado por Gon (P-26, 17-12-2026) despues de ver que su archivo
      real da 31 %: la regla le dispara por un punto y aun asi lo dejo en 30.
      Por debajo de eso son unos pocos retazos y la reparacion de fragmentos ya
      los cubre. */
  zonaChicaProporcion: 0.3,

  /** Tolerancia de simplificacion, en metros: cuanto se permite que el contorno
      se mueva al sacarle vertices. Confirmado por Gon (P-27). */
  toleranciaSimplificacion: 2,

  /** Cuanto suben y bajan los botones de dosis. Gon lo fijo en 1 (P-22). El
      incremento que acepta cada monitor es otra cosa, y lo mira la regla M03
      cuando el perfil lo declara. */
  pasoDeDosis: 1,

  /** D-20: lo unico que se guarda en el dispositivo. */
  clavesGuardadas: { idioma: 'idioma', tema: 'tema', perfiles: 'perfiles', sesion: 'sesion' },

  /** Cuántos perfiles propios se guardan en el dispositivo (P-55, D-193). */
  topeDePerfilesGuardados: 20,

  /** Area de trabajo por defecto para la regla G03 (latitud y longitud invertidas).
      Sudamerica continental, en grados: Gon pidio ampliarla (P-24). Sigue atrapando
      los ejes invertidos de un lote argentino, que caen muy lejos de este recuadro. */
  areaDeTrabajo: { oesteLon: -82, esteLon: -34, surLat: -56, norteLat: 13 },
} as const;
