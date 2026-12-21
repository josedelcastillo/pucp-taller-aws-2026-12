// Todas las llamadas al backend pasan por este archivo.

export type Kind = 'question' | 'topic';

export interface Item {
  id: string;
  kind: Kind;
  text: string;
  author: string;
  votes: number;
  createdAt: string;
  answered?: boolean; // true cuando el moderador la marcó como respondida
}

// La URL del API se define al compilar (ver .env.example).
// Se le quita la "/" final para poder concatenar rutas sin duplicarla.
const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

/** false si se compiló sin VITE_API_URL: la app muestra un aviso en vez de fallar en silencio. */
export const apiConfigured = API_URL !== '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API_URL + path, init);
  } catch {
    // fetch solo lanza error cuando no hay red (o CORS bloquea la respuesta).
    throw new Error('No se pudo conectar con el API. Revisa tu conexión a internet.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // El backend responde los errores como { "message": "..." } en español.
    throw new Error(data?.message ?? `El API respondió con un error (${response.status}).`);
  }
  return data as T;
}

export async function listItems(kind: Kind): Promise<Item[]> {
  const data = await request<{ items: Item[] }>(`/questions?kind=${kind}`);
  return data.items;
}

export function createQuestion(text: string, author: string): Promise<Item> {
  return request<Item>('/questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Si el autor está vacío no se envía: el backend pone "anónimo".
    body: JSON.stringify({ text, author: author || undefined }),
  });
}

export function vote(id: string): Promise<Item> {
  return request<Item>(`/questions/${encodeURIComponent(id)}/vote`, { method: 'POST' });
}

/** Solo moderador: marca una pregunta como respondida (o la reabre). */
export function setAnswered(id: string, answered: boolean, adminKey: string): Promise<Item> {
  return request<Item>(`/questions/${encodeURIComponent(id)}/answered`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
    body: JSON.stringify({ answered }),
  });
}
