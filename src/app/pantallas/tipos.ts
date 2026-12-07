import type { Clave, Idioma, Variables } from '../../i18n/index';
import type { Estado, Pantalla } from '../flujo';

export type T = (clave: Clave, vars?: Variables) => string;

export type Props = {
  e: Estado;
  set: (parche: Partial<Estado>) => void;
  ir: (p: Pantalla) => void;
  t: T;
  idioma: Idioma;
};
