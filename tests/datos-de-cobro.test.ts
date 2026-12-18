/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Los datos de cobro y de contacto no cambian sin que se note.

   **Por qué existe esta prueba.** El código es público: cualquiera puede mandar un
   cambio. Las demás defensas no agarran este caso:

   - `npm run red` comprueba que los orígenes externos estén **declarados**, no que
     sean los correctos. Cambiar `mpago.la/1mYSPf1` por `mpago.la/<del atacante>`
     deja el origen igual y pasa la revisión sin decir nada.
   - La política de seguridad de contenido impide que entre código de afuera, pero
     no que un enlace de adentro apunte a otro lado.
   - Los tipos no miran el contenido de una cadena.

   Un cambio de una letra en una de estas direcciones manda la plata a otra cuenta y
   no rompe nada más: la app sigue andando y el botón sigue diciendo lo mismo. Por
   eso están escritas **dos veces a propósito**, acá y en la configuración. No es
   repetición para limpiar: es un pasador. Si alguien cambia una, esta prueba falla
   y el cambio queda a la vista en la revisión, que es exactamente lo que se busca.

   Si Gon cambia una dirección de verdad, cambia las dos y el commit lo dice. */

import { describe, expect, it } from 'vitest';
import { APORTES, CORREO_DE_REPORTES, ENLACE_EXTERNO, ESPINAL } from '../src/config/espinal';

describe('los datos de cobro', () => {
  it('los montos de Mercado Pago van a los enlaces que creó Gon', () => {
    expect(APORTES.mercadoPago.montos).toEqual([
      { monto: 5000, url: 'https://mpago.la/1mYSPf1' },
      { monto: 10000, url: 'https://mpago.la/2hcJVgj' },
      { monto: 20000, url: 'https://mpago.la/1QXst3B' },
      { monto: 50000, url: 'https://mpago.la/1dhRajH' },
    ]);
  });

  it('el enlace de monto libre es el de Gon', () => {
    expect(APORTES.mercadoPago.abierto).toBe('https://link.mercadopago.com.ar/gonzaloamieva');
  });

  it('no hay aporte mensual en ningún lado', () => {
    /* Decisión de Gon del 09-12-2026: no va (D-184), y el andamiaje se sacó en vez
       de dejarlo esperando (D-186). Antes esto era un canal vacío; ahora no existe.
       Lo que se fija acá es que no vuelva de callado: si alguien agrega un canal
       mensual, el aporte deja de ser «una vez» y la pantalla empieza a prometer
       algo que Gon no decidió. */
    expect(APORTES.mercadoPago).not.toHaveProperty('mensual');
    expect(APORTES.mercadoPago).not.toHaveProperty('unaVez');
    expect(JSON.stringify(APORTES)).not.toMatch(/mensual|suscrip|subscription/i);
  });

  it('el alias y el titular de la transferencia son los de Gon', () => {
    expect(APORTES.alias).toBe('gonamieva.pp');
    expect(APORTES.titular).toBe('GONZALO MARTIN AMIEVA GARCIA');
  });

  it('no se muestra ningún CBU ni CVU', () => {
    /* Con el alias alcanza para transferir. Un CBU de 22 dígitos a la vista es
       más superficie de la que hace falta. */
    const texto = JSON.stringify(APORTES);
    expect(texto).not.toMatch(/\b\d{22}\b/);
  });

  it('todo canal de cobro va por https y a un host de Mercado Pago', () => {
    const urls = [
      APORTES.mercadoPago.abierto,
      ...APORTES.mercadoPago.montos.map((m) => m.url),
    ].filter((u): u is string => u !== null);

    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) {
      const { protocol, hostname } = new URL(u);
      expect(protocol, u).toBe('https:');
      /* Vale el acortador y el dominio propio, y nada más: un enlace de cobro que
         apunte a otro host no es un enlace de cobro. */
      expect(['mpago.la', 'link.mercadopago.com.ar', 'www.mercadopago.com.ar'], u).toContain(
        hostname,
      );
    }
  });
});

describe('los datos de contacto', () => {
  it('el reporte va al correo de Espinal, no a uno personal', () => {
    expect(CORREO_DE_REPORTES).toBe('contacto@espinal.com.ar');
  });

  it('los enlaces de Espinal son los de Espinal', () => {
    expect(ESPINAL.sitio).toBe('https://espinal.com.ar');
    expect(ESPINAL.instagram).toBe('https://www.instagram.com/espinal.relevamientos/');
  });

  it('todo enlace externo abre sin darle control a la otra página', () => {
    /* `noopener` corta el acceso a `window.opener`, con el que la página que se
       abre puede cambiarle la dirección a la que la abrió: el clásico para llevar
       a alguien a una copia del sitio sin que lo note. `noreferrer` además no le
       dice de dónde viene. Los dos atributos salen de un solo lugar, y todos los
       enlaces externos los usan. */
    expect(ENLACE_EXTERNO.rel.split(' ')).toContain('noopener');
    expect(ENLACE_EXTERNO.rel.split(' ')).toContain('noreferrer');
    expect(ENLACE_EXTERNO.target).toBe('_blank');
  });
});
