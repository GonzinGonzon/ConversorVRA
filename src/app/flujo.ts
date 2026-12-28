/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Maquina de estados del flujo. Explicita a proposito: que se puede hacer en cada
   paso y que lo bloquea esta escrito en un solo lugar, no repartido por las pantallas.
   Orden de los 7 pasos en docs/02-ux-diseno-y-voz.md. */
import type { Clave } from '../i18n/index';
import type { ErrorDicho } from '../i18n/error';
import type { Crs } from '../io/prj';
import type { Lectura } from '../io/leer';
import type { Mapa } from '../engine/mapa';
import type { Entrada } from '../engine/bitacora';
import type { IdReparacion } from '../engine/reparaciones';
import type { EstadoLimite, Hallazgo, Producto } from '../engine/contexto';
import type { Conversion } from '../config/unidades';
import type { Perfil, Operacion } from '../profiles/esquema';
import { limiteCon } from './limite-app';
import type { Caidas } from './cambios';
import type { Destino, Resultado } from './destinos';
import type { Salida } from './exportacion';

export const PASOS = [
  'inicio',
  'equipo',
  'archivo',
  'datos',
  'revision',
  'reparaciones',
  'exportar',
  'cierre',
] as const;

export type Paso = (typeof PASOS)[number];

/** Aportes, guia completa y terminos no son pasos del flujo: se abren y se vuelve. */
export type Pantalla = Paso | 'aportes' | 'guia' | 'terminos';

/** Los 7 pasos numerados, sin el inicio. El `as` es necesario: slice pierde la
    informacion de tupla y devolveria Paso[], que incluiria 'inicio'. */
export const PASOS_NUMERADOS = PASOS.slice(1) as readonly Exclude<Paso, 'inicio'>[];

/** Nombre corto de cada paso, para la lista lateral y el indicador de avance. */
export const CLAVE_PASO: Record<Exclude<Paso, 'inicio'>, Clave> = {
  equipo: 'n1',
  archivo: 'n2',
  datos: 'n3',
  revision: 'n4',
  reparaciones: 'n5',
  exportar: 'n6',
  cierre: 'n7',
};

/** En qué pantalla se resuelve cada hallazgo. El límite se carga en el paso 2, junto
    al archivo. Antes el botón pedía ir a una pantalla «limite», que no existe, y no
    hacía nada (D-266). */
export const DONDE_SE_RESUELVE: Record<NonNullable<Hallazgo['resolverEn']>, Paso> = {
  archivo: 'archivo',
  limite: 'archivo',
  datos: 'datos',
  reparaciones: 'reparaciones',
};

/** Texto del boton que lleva al paso siguiente. */
export const CLAVE_AVANZAR: Record<Exclude<Paso, 'inicio' | 'cierre'>, Clave> = {
  equipo: 'x1',
  archivo: 'x2',
  datos: 'x3',
  revision: 'x4',
  reparaciones: 'x5',
  exportar: 'x6',
};

/** El rotulo del boton de avance, que a veces depende del estado.

    En el paso 1 el boton dice «Elegir el archivo», y eso es mentira cuando el
    archivo ya esta leido: pasa con «Probar con un ejemplo», que deja el lote de
    muestra cargado, y tambien con el que vuelve al paso 1 para cambiar de
    equipo sin cambiar de archivo. Pedirle que elija lo que ya eligio le hace
    pensar que no se cargo nada (23-12-2026). */
export function claveAvanzar(paso: Exclude<Paso, 'inicio' | 'cierre'>, e: Estado): Clave {
  if (paso === 'equipo' && e.lectura) return 'x1b';
  return CLAVE_AVANZAR[paso];
}

/** Seccion de la guia que corresponde a cada paso (docs/02, tabla de enlaces). */
export const SECCION_GUIA: Record<Paso, string> = {
  inicio: 'como-funciona',
  equipo: 'colores-y-marcas',
  archivo: 'cargar-el-archivo',
  datos: 'datos',
  revision: 'colores-y-marcas',
  reparaciones: 'reparaciones',
  exportar: 'llevarlo-al-equipo',
  cierre: 'limites',
};

/** Texto de ayuda del cajon, por paso. */
export const CLAVE_AYUDA: Record<Paso, Clave> = {
  inicio: 'g0',
  equipo: 'g1',
  archivo: 'g2',
  datos: 'g3',
  revision: 'g4',
  reparaciones: 'g5',
  exportar: 'g6',
  cierre: 'g7',
};

export type Estado = {
  pantalla: Pantalla;
  /** Pantalla a la que se vuelve al cerrar aportes o la guia completa. */
  volverA: Paso;
  /** Hasta que paso llego la persona: habilita la navegacion hacia atras. */
  alcanzado: number;

  tipo: 'maquina' | 'dron' | 'avion' | null;
  equipo: string | null;

  /** El perfil que armó la persona desde un archivo que ya anduvo (M9, bloque 3).

      Vive en memoria y nada más: se puede bajar como JSON y volver a cargar, pero no
      se guarda en el dispositivo, porque la regla 1 deja guardar el idioma y el
      tema. Si los perfiles se pueden guardar lo decide Gon (P-55).

      Se guarda entero y no solo su id porque no está en `data/perfiles/`: es el
      único lugar donde existe mientras dura la sesión. */
  perfilPropio: Perfil | null;
  /** Firmware o app del equipo, si la persona lo sabe (docs/02, paso 1). Vacío = no
      lo declaró. Solo puede BAJAR el sello del perfil, nunca subirlo (docs/01 §8). */
  firmware: string;

  /** Lo que se leyó del archivo. null = todavía no hay archivo (M2). */
  lectura: Lectura | null;
  /** La lectura es el lote de muestra y no un archivo de la persona.

      Hace falta porque el ejemplo sobrevivía a volver a la portada: el que lo
      probaba y después elegía «revisar un archivo que me mandaron» llegaba al paso
      2 con el lote de muestra ya cargado, como si fuera suyo. El ejemplo aparece
      solo si lo pide (Gon, 17-12-2026). */
  esEjemplo: boolean;
  /** Se volvió a abrir la app y se retomó lo que había declarado antes. Lo muestra
      el paso 2 una vez, para que se entienda por qué el archivo falta y los números
      no. No se guarda: es de este arranque. */
  retomada: boolean;
  /** Qué pasó si la lectura falló, para mostrarlo sin pedir perdón. */
  /** Guarda la clave y no el texto: si se cambia el idioma con el error a la vista,
      el error cambia con la pantalla. */
  errorArchivo: ErrorDicho | null;
  leyendo: boolean;
  /** CRS que declaró la persona cuando falta el .prj. La app nunca lo deduce. */
  crsDeclarado: Crs | null;

  /** Ancho de trabajo en metros. Lo escribe la persona: depende del implemento y
      no del modelo de monitor (D-222). */
  anchoDeTrabajo: number | null;
  /** Cuándo se tomó el dato que dibujó la prescripción, en `aaaa-mm-dd`. Vacío es
      una respuesta válida: A05 queda no evaluada y no molesta a nadie. */
  fechaDelDato: string | null;

  /** Qué se va a aplicar: pulverizar, sembrar o fertilizar.

      Se pregunta en el paso 1, al lado del equipo, y NO se deduce de la unidad
      (D-234). Deducirla era mentir en los dos sentidos: fertilizar líquido en
      L/ha quedaba registrado como pulverización, y sembrar en kg/ha como
      fertilización. Decide qué unidades se ofrecen, si se pregunta por el caldo, y
      si el equipo documenta esa tarea. */
  tarea: Operacion;

  /** El límite del lote es opcional (D-46): sin él todo funciona y las reglas que
      lo necesitan quedan no evaluadas. */
  limite: EstadoLimite;

  columna: string;
  unidad: string;
  /** Distanciamiento entre surcos en cm. Solo se usa si la dosis está por metro de
      surco (sem/m): es lo que dice cuántos metros de surco entran en una hectárea. */
  distanciaSurco: number | null;
  /** Escalón de dosis del controlador de caudal, en la unidad del producto. Lo
      escribe la persona: es del controlador, no del monitor (D-222). */
  incremento: number | null;
  /** La columna indica mezcla (caldo) o producto. Cambia todos los totales. */
  clase: 'mezcla' | 'producto';
  /** Dosis fuera de zona. null = sin definir, y eso genera una advertencia. */
  fueraDeZona: number | null;
  /** Total que la persona espera aplicar. Sin esto, el balance solo informa. */
  totalEsperado: number | null;
  /** Rango de dosis del marbete del producto, el que lee la persona en la etiqueta
      y carga a mano (A03). No sale del perfil ni de ninguna tabla nuestra: la app
      no sabe qué producto se aplica y no recomienda dosis. `null` = no lo cargó, y
      entonces A03 no evalúa. Va en la unidad de trabajo del producto. */
  marbeteMinimo: number | null;
  marbeteMaximo: number | null;

  /** El segundo producto, si la operación lleva dos: siembra y fertilización en el
      mismo archivo, con dosis que no están correlacionadas (D-130, Gon).

      null = uno solo, que es lo normal y lo que se muestra por defecto. Los campos
      de arriba son el primer producto; este es el segundo, entero. Se guarda así y
      no como una lista para que el paso Datos no cambie cuando hay uno solo: la
      segunda columna es una opción que se abre, no una pregunta más. */
  producto2: Producto | null;

  /** La conversión de unidad aplicada, si se aplicó alguna (M9, bloque 2).

      Los campos de arriba son lo que DECLARÓ la persona sobre el archivo, y no
      cambian: esto dice en qué unidad quedaron las dosis del mapa de trabajo. Se
      guarda y no se deduce del perfil a propósito: si después se cambia de equipo,
      deducirla daría una unidad que no es la de los números, y los totales
      quedarían mal sin que nada lo note. Cambiar de equipo, de unidad o de
      distanciamiento la da de baja junto con el mapa. */
  conversion: Conversion | null;

  /** El mapa sobre el que se trabaja. Arranca igual a la lectura y lo cambian las
      reparaciones. La lectura original nunca se toca: por eso se puede deshacer. */
  mapa: Mapa | null;

  /** Advertencias confirmadas con "Entendido". */
  confirmadas: ReadonlySet<string>;
  /** Reparaciones aplicadas, en orden. Deshacer saca la última. */
  aplicadas: readonly IdReparacion[];
  /** Las reparaciones se cayeron porque cambió un dato con el que se habían hecho, y
      todavía no se volvió a aplicar ninguna. Lo muestra el aviso de arriba (D-265). */
  seCayeron: boolean;
  /** Lo que dejó de valer con el último cambio, para la bitácora. Lo pone `conCambio`. */
  caidas: Caidas | null;
  justificacion: string;

  /** Bloqueos salteados en modo experto, por id de regla. */
  salteados: ReadonlySet<string>;

  /** La bitácora no se apaga: registra en los dos modos (docs/01 §7). */
  bitacora: readonly Entrada[];

  modoExperto: boolean;
  responsable: string;

  exportado: boolean;
  destino: Destino;

  /** Si se genera además el mapa de prueba. Apagado: son cinco polígonos de
      juguete y el que no va a probar parado no tiene por qué llevárselos
      (Gon, 17-12-2026). */
  conMapaDePrueba: boolean;
  /** Si el límite del lote viaja al equipo. Encendido por defecto: el que lo
      cargó normalmente lo quiere. Se apaga cuando el límite y la prescripción no
      coinciden y la persona prefiere llevar la receta sola (Gon, 21-12-2026). */
  limiteEnLaSalida: boolean;

  /* Lo que se generó al exportar y qué pasó con la entrega. Vive en memoria y nada
     más: al recargar se pierde, como todo lo demás (regla 1). Está acá y no en la
     pantalla porque el paso 7 vuelve a ofrecer el informe y la hoja. */
  salida: Salida | null;
  entrega: Resultado | null;
  /** Se exportó y después cambió algo. No se escribe: lo deduce `alDia` en
      `salida-vigente.ts`, y sirve para decirlo en pantalla (D-260). */
  salidaVencida: boolean;
};

export const ESTADO_INICIAL: Estado = {
  pantalla: 'inicio',
  volverA: 'inicio',
  alcanzado: 0,
  // docs/02: sin equipo preseleccionado (la maqueta traia Cuffia por defecto)
  tipo: null,
  equipo: null,
  perfilPropio: null,
  firmware: '',
  anchoDeTrabajo: null,
  fechaDelDato: null,
  lectura: null,
  esEjemplo: false,
  retomada: false,
  errorArchivo: null,
  leyendo: false,
  crsDeclarado: null,
  limite: { clase: 'no-cargado' },
  columna: 'dosis',
  tarea: 'pulverizacion',
  unidad: 'L/ha',
  distanciaSurco: null,
  incremento: null,
  clase: 'mezcla',
  fueraDeZona: null,
  totalEsperado: null,
  marbeteMinimo: null,
  marbeteMaximo: null,
  producto2: null,
  conversion: null,
  mapa: null,
  confirmadas: new Set(),
  aplicadas: [],
  seCayeron: false,
  caidas: null,
  justificacion: '',
  salteados: new Set(),
  bitacora: [],
  modoExperto: false,
  responsable: '',
  exportado: false,
  destino: 'usb',
  conMapaDePrueba: false,
  limiteEnLaSalida: true,
  salida: null,
  entrega: null,
  salidaVencida: false,
};

/** Descartar todas las reparaciones. El único lugar donde se hace.

    Una reparación puede vivir en tres lados: el mapa, la unidad (`conversion`) y el
    límite. Eran siete los botones que borraban los dos primeros, cada uno por su
    cuenta, y ninguno el tercero: el límite seguía sin los huecos, la reparación ya no
    figuraba y no se podía deshacer (D-259).

    El límite se rehace solo si una reparación lo había tocado. Rehacerlo siempre
    obligaría a medirlo de nuevo con cada cambio de equipo, y eso es lento (D-216). */
export const sinReparaciones = (e: Estado): Partial<Estado> => ({
  mapa: null,
  aplicadas: [],
  conversion: null,
  ...(e.limite.clase === 'cargado' && e.limite.sinHuecos
    ? { limite: limiteCon(e.limite, null, false) }
    : {}),
});

/** Lo que cambia al empezar de nuevo para otro equipo, con el mismo archivo
    (M9, bloque 4).

    Está acá y no en la pantalla porque es una regla del flujo, no un detalle de un
    botón: qué sobrevive a un cambio de equipo y qué no.

    **Sigue** el archivo leído y todo lo que la persona declaró sobre él —columna,
    unidad, distanciamiento, clase, dosis fuera de zona, total esperado, el segundo
    producto y el límite del lote—, porque son del archivo y del lote, no del
    equipo. Volver a cargarlos sería trabajo repetido en el que se puede escribir
    otra cosa sin querer.

    **Se reinicia** todo lo que era de ESE equipo: el mapa reparado, las
    reparaciones aplicadas, la conversión de unidad, las advertencias confirmadas,
    los bloqueos salteados y lo exportado. Que una reparación se arrastre de un
    equipo al otro es el error que este camino tiene que no cometer.

    **No está acá la bitácora**, a propósito: no se corta nunca (docs/01 §7). La
    cadena de huellas es lo único que la hace valer algo, y cortarla para que el
    informe quede prolijo sería cambiar una propiedad por una comodidad. El informe
    avisa arriba que el archivo pasó por más de un equipo.

    **Tampoco el tipo de equipo**: lo normal es que el segundo sea otro monitor, y
    si no lo es se cambia en la misma pantalla. */
export const paraOtroEquipo = (e: Estado): Partial<Estado> => ({
  ...sinReparaciones(e),
  seCayeron: false,
  equipo: null,
  firmware: '',
  anchoDeTrabajo: null,
  confirmadas: new Set(),
  salteados: new Set(),
  justificacion: '',
  exportado: false,
  salida: null,
  entrega: null,
  alcanzado: 1,
});

/** «Empezar otro archivo»: todo de cero, salvo lo que es de la persona y no del
    trabajo. Antes se borraba campo por campo, y los que se fueron sumando quedaban
    puestos: el límite del lote anterior aparecía cargado en el siguiente (D-265). */
export const paraOtroTrabajo = (e: Estado): Partial<Estado> => ({
  ...ESTADO_INICIAL,
  perfilPropio: e.perfilPropio,
  modoExperto: e.modoExperto,
  destino: e.destino,
  // una lista nueva: la cadena de huellas de este trabajo no sigue la del anterior
  bitacora: [],
});

export const indiceDe = (p: Pantalla): number => PASOS.indexOf(p as Paso);

/** Paso siguiente, o null si es el ultimo. */
export function siguiente(p: Paso): Paso | null {
  const i = PASOS.indexOf(p);
  return i >= 0 && i < PASOS.length - 1 ? (PASOS[i + 1] as Paso) : null;
}

export function anterior(p: Paso): Paso | null {
  const i = PASOS.indexOf(p);
  return i > 0 ? (PASOS[i - 1] as Paso) : null;
}

/** Por que no se puede avanzar desde este paso. null = se puede.
    Devuelve la clave del texto, para que el motivo se diga en el idioma elegido. */
/** Los pasos cuya decisión se apoya en la auditoría. Antes de datos no hay nada
    auditado que esperar. */
const PASOS_QUE_AUDITAN = ['datos', 'revision', 'reparaciones', 'exportar'] as const;

export function motivoBloqueo(
  e: Estado,
  hayBloqueoSinResolver: boolean,
  pensando = false,
): Clave | null {
  /* Mientras la búsqueda de solapes corre en otro hilo, la auditoría está
     incompleta: G07 todavía no se pudo evaluar (D-210). Dejar avanzar acá sería
     dar por revisado un archivo que nadie terminó de mirar, así que no se deja.
     Los pasos anteriores a los datos no dependen de la auditoría y siguen libres. */
  if (pensando && PASOS_QUE_AUDITAN.includes(e.pantalla as never)) return 'h7';
  switch (e.pantalla) {
    case 'equipo':
      return e.equipo ? null : 'h1';
    case 'archivo':
      return e.lectura ? null : 'h2';
    case 'reparaciones':
      return hayBloqueoSinResolver ? 'h5' : null;
    case 'exportar':
      return e.exportado ? null : 'h6';
    default:
      return null;
  }
}
