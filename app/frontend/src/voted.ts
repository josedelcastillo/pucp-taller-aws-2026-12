// Recuerda en localStorage qué ítems ya votó este navegador.
//
// IMPORTANTE: esto NO es una medida de seguridad. Cualquiera puede borrar el
// localStorage, abrir una ventana de incógnito o llamar al API con curl y votar
// de nuevo. Solo mejora la experiencia: evita el doble clic accidental y muestra
// qué votaste. Para impedir votos repetidos de verdad haría falta autenticación
// (por ejemplo Amazon Cognito) y registrar en el backend quién votó qué.

const STORAGE_KEY = 'pucp-taller:votos';

export function getVotedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const ids: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []);
  } catch {
    // localStorage puede estar bloqueado (modo privado) o tener datos corruptos.
    return new Set();
  }
}

export function markVoted(id: string): Set<string> {
  const ids = getVotedIds();
  ids.add(id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Si no se puede guardar, la app sigue funcionando igual.
  }
  return ids;
}
