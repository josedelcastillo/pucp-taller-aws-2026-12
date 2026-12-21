// Modo moderador: se activa abriendo el sitio con ?admin=<clave>.
//
// La clave se guarda en sessionStorage (dura mientras la pestaña esté abierta)
// y se QUITA de la barra de direcciones, para que no se vea si compartes la
// pantalla. El backend es quien decide si la clave es válida: aquí solo se
// decide si se muestran los botones de moderación.

const STORAGE_KEY = 'pucp-taller:admin';

export function getAdminKey(): string | null {
  try {
    const url = new URL(window.location.href);
    const fromUrl = url.searchParams.get('admin');

    if (fromUrl) {
      sessionStorage.setItem(STORAGE_KEY, fromUrl);
      url.searchParams.delete('admin');
      window.history.replaceState(null, '', url.toString());
    }
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // sin sessionStorage no hay modo moderador
  }
}
