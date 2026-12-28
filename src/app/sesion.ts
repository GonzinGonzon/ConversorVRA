/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El proceso de la sesion de trabajo, para que suspenderla no la reinicie.

   En el celular, cambiar de app puede hacer que el sistema descarte la pagina. Al
   volver se arrancaba de cero: el equipo elegido, la columna, la unidad, el total
   esperado y todo lo demas habia que escribirlo otra vez.

   **Esto no es guardar informacion en el dispositivo, y la diferencia la hace la
   vida util del registro** (Gon, 17-12-2026). Lo anotado existe UNICAMENTE mientras
   la sesion esta suspendida:

   - se escribe cuando la pagina se oculta, que es cuando el sistema puede matarla;
   - se borra al volver a verla, haya sobrevivido la pagina o no;
   - se borra al arrancar, apenas se lee: retomar lo consume;
   - no se escribe fuera de una sesion abierta, asi que terminar en el paso 7 o
     volver a la portada tampoco deja nada.

   La propiedad que sale de ahi es la que importa: **mientras la app se esta usando,
   en el dispositivo no hay nada escrito de este trabajo.** Solo lo hay en el hueco
   en que la app no esta en pantalla, que es exactamente el hueco que cubre.

   El modo experto NO se anota, a proposito. La guia y el propio interruptor dicen
   que al recargar vuelve a estar apagado, y esa promesa vale mas que ahorrarle un
   clic a quien lo usa: es el modo que deja seguir pese a un bloqueo, y el unico
   ajuste donde «volvio solo» es un peligro y no una comodidad.

   Aparte, lo anotado son las DECLARACIONES de la persona —paso, equipo, numeros— y
   nunca la prescripcion del cliente: ni el archivo, ni su geometria, ni el mapa de
   trabajo, ni el limite, ni la bitacora, ni el nombre del responsable. Por eso al
   retomar hay que elegir el archivo de nuevo (P-75).

   Como en `preferencias.ts`, cada lectura y escritura va dentro de try: sin
   almacenamiento la app funciona igual, solo que sin retomar. */

import { CONFIG } from '../config/app';
import { perfilPorId } from '../profiles/cargar';
import { ESTADO_INICIAL, type Estado, type Paso } from './flujo';

/** Version del formato guardado. Si cambian los campos, se descarta lo viejo en vez
    de intentar migrarlo: es comodidad, no un dato que haya que conservar. */
const VERSION = 2;

/** Lo unico que se guarda. Son declaraciones de la persona sobre el trabajo, no
    datos del lote. */
type Guardado = {
  v: number;
  paso: Paso;
  alcanzado: number;
  tipo: Estado['tipo'];
  equipo: string | null;
  firmware: string;
  anchoDeTrabajo: number | null;
  fechaDelDato: string | null;
  tarea: Estado['tarea'];
  columna: string;
  unidad: string;
  distanciaSurco: number | null;
  incremento: number | null;
  clase: Estado['clase'];
  fueraDeZona: number | null;
  totalEsperado: number | null;
  marbeteMinimo: number | null;
  marbeteMaximo: number | null;
  producto2: Estado['producto2'];
  destino: Estado['destino'];
  conMapaDePrueba: boolean;
  limiteEnLaSalida: boolean;
};

const CLAVE = CONFIG.clavesGuardadas.sesion;

const DESTINOS: readonly string[] = ['usb', 'sd', 'compartir', 'descargar'];
const TAREAS: readonly string[] = ['pulverizacion', 'siembra', 'fertilizacion'];

/** Hasta que paso se puede volver sin el archivo. Mas adelante las pantallas miran
    la lectura, que no esta: dejar la navegacion abierta hasta el paso 7 seria
    ofrecer pantallas vacias. */
const TOPE_SIN_ARCHIVO = 2;

/** ¿Hay una sesion de trabajo abierta?

    En la portada no la hay todavia y en el paso 7 ya no: el trabajo termino y no
    hay a que volver. Por eso suspender desde ahi no anota nada, y si habia algo
    anotado lo borra. */
function sesionEnCurso(e: Estado): boolean {
  if (e.volverA === 'inicio' || e.volverA === 'cierre') return false;
  return e.alcanzado > 0 || e.equipo !== null;
}

/** Anota el proceso de la sesion. Se llama al ocultarse la pagina y nada mas: es
    el unico momento en que hace falta. Sin sesion abierta, borra. */
export function guardarSesion(e: Estado): void {
  try {
    if (!sesionEnCurso(e)) {
      localStorage.removeItem(CLAVE);
      return;
    }
    const g: Guardado = {
      v: VERSION,
      paso: e.volverA,
      alcanzado: e.alcanzado,
      tipo: e.tipo,
      equipo: e.equipo,
      firmware: e.firmware,
      anchoDeTrabajo: e.anchoDeTrabajo,
      fechaDelDato: e.fechaDelDato,
      tarea: e.tarea,
      columna: e.columna,
      unidad: e.unidad,
      distanciaSurco: e.distanciaSurco,
      incremento: e.incremento,
      clase: e.clase,
      fueraDeZona: e.fueraDeZona,
      totalEsperado: e.totalEsperado,
      marbeteMinimo: e.marbeteMinimo,
      marbeteMaximo: e.marbeteMaximo,
      producto2: e.producto2,
      destino: e.destino,
      conMapaDePrueba: e.conMapaDePrueba,
      limiteEnLaSalida: e.limiteEnLaSalida,
    };
    localStorage.setItem(CLAVE, JSON.stringify(g));
  } catch {
    /* sin almacenamiento: esta sesion no se va a poder retomar */
  }
}

/** Borra lo anotado. Se llama al volver a ver la pagina y al terminar de leerlo:
    el registro no sobrevive a la vuelta. */
export function olvidarSesion(): void {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    /* nada que olvidar */
  }
}

/** El estado con el que arranca la app: el inicial, o el inicial mas el proceso que
    habia quedado anotado de una sesion suspendida. Leerlo lo borra.

    Lo que vuelve del almacenamiento no se cree: un equipo que ya no esta en el
    catalogo, o un JSON de otra version, se descarta y la app arranca como siempre. */
export function estadoAlArrancar(): Estado {
  let g: Partial<Guardado> | null = null;
  try {
    const texto = localStorage.getItem(CLAVE);
    g = texto ? (JSON.parse(texto) as Partial<Guardado>) : null;
  } catch {
    g = null;
  }
  /* Retomar CONSUME lo anotado: se borra antes de usarlo, pase lo que pase despues.
     Va aca y no al final para que un dato roto, que sale por un `return` de los de
     abajo, tampoco quede dando vueltas. */
  olvidarSesion();
  if (!g || g.v !== VERSION) return ESTADO_INICIAL;

  /* Un perfil propio no se guarda —vive solo en la sesion—, asi que su id no se
     puede resolver al volver. Se deja sin equipo y se elige de nuevo. */
  const equipo = typeof g.equipo === 'string' && perfilPorId(g.equipo) ? g.equipo : null;
  const alcanzado = Math.min(Math.max(numero(g.alcanzado) ?? 0, 0), TOPE_SIN_ARCHIVO);
  if (alcanzado === 0 && !equipo) return ESTADO_INICIAL;

  /* Sin el archivo no se puede volver mas alla del paso 2, aunque la persona
     hubiera llegado al 6: ahi es donde tiene que elegirlo otra vez. */
  const paso: Paso = alcanzado >= 2 ? 'archivo' : 'equipo';

  return {
    ...ESTADO_INICIAL,
    retomada: true,
    pantalla: paso,
    volverA: paso,
    alcanzado,
    tipo: g.tipo === 'maquina' || g.tipo === 'dron' || g.tipo === 'avion' ? g.tipo : null,
    equipo,
    firmware: texto(g.firmware) ?? ESTADO_INICIAL.firmware,
    anchoDeTrabajo: numero(g.anchoDeTrabajo),
    fechaDelDato: /^\d{4}-\d{2}-\d{2}$/.test(texto(g.fechaDelDato) ?? '') ? (g.fechaDelDato as string) : null,
    tarea: TAREAS.includes(g.tarea as string) ? (g.tarea as Estado['tarea']) : ESTADO_INICIAL.tarea,
    columna: texto(g.columna) ?? ESTADO_INICIAL.columna,
    unidad: texto(g.unidad) ?? ESTADO_INICIAL.unidad,
    distanciaSurco: numero(g.distanciaSurco),
    incremento: numero(g.incremento),
    clase: g.clase === 'producto' ? 'producto' : 'mezcla',
    fueraDeZona: numero(g.fueraDeZona),
    totalEsperado: numero(g.totalEsperado),
    marbeteMinimo: numero(g.marbeteMinimo),
    marbeteMaximo: numero(g.marbeteMaximo),
    producto2: producto(g.producto2),
    destino: DESTINOS.includes(g.destino as string) ? (g.destino as Estado['destino']) : 'usb',
    conMapaDePrueba: g.conMapaDePrueba === true,
    limiteEnLaSalida: g.limiteEnLaSalida !== false,
  };
}

const numero = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

const texto = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** El segundo producto vuelve entero o no vuelve: medio producto declarado seria
    peor que ninguno. */
function producto(v: unknown): Estado['producto2'] {
  if (!v || typeof v !== 'object') return null;
  const p = v as Record<string, unknown>;
  if (typeof p['columna'] !== 'string' || typeof p['unidad'] !== 'string') return null;
  return {
    columna: p['columna'],
    unidad: p['unidad'],
    distanciaSurco: numero(p['distanciaSurco']),
    incremento: numero(p['incremento']),
    clase: p['clase'] === 'producto' ? 'producto' : 'mezcla',
    fueraDeZona: numero(p['fueraDeZona']),
    totalEsperado: numero(p['totalEsperado']),
    marbeteMinimo: numero(p['marbeteMinimo']),
    marbeteMaximo: numero(p['marbeteMaximo']),
  };
}
