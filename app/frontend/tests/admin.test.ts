import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAdminKey } from '../src/admin';

/** Simula el navegador: URL actual, sessionStorage e historial. */
function fakeBrowser(href: string) {
  const session = new Map<string, string>();
  const replaceState = vi.fn();
  vi.stubGlobal('window', { location: { href }, history: { replaceState } });
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => void session.set(key, value),
  });
  return { replaceState };
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe('modo moderador', () => {
  it('no hay clave si la URL no trae ?admin=', () => {
    fakeBrowser('https://sitio.test/');
    expect(getAdminKey()).toBeNull();
  });

  it('toma la clave de ?admin= y la quita de la barra de direcciones', () => {
    const { replaceState } = fakeBrowser('https://sitio.test/?admin=secreta');

    expect(getAdminKey()).toBe('secreta');
    expect(replaceState).toHaveBeenCalledWith(null, '', 'https://sitio.test/');
  });

  it('recuerda la clave al recargar la pestaña', () => {
    const { replaceState } = fakeBrowser('https://sitio.test/?admin=secreta');
    getAdminKey();
    // Segunda carga: la URL ya no tiene la clave, pero sessionStorage sí.
    (window as unknown as { location: { href: string } }).location.href = 'https://sitio.test/';
    expect(getAdminKey()).toBe('secreta');
    expect(replaceState).toHaveBeenCalledTimes(1);
  });
});
