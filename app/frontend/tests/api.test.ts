import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQuestion, listItems, setAnswered, vote } from '../src/api';

/** Reemplaza fetch por una función falsa que devuelve la respuesta indicada. */
function mockFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cliente del API', () => {
  it('lista ítems del tipo pedido', async () => {
    const fetchMock = mockFetch(200, { items: [{ id: 't_iot', votes: 3 }] });

    const items = await listItems('topic');

    expect(fetchMock).toHaveBeenCalledWith('https://api.test/questions?kind=topic', undefined);
    expect(items).toHaveLength(1);
  });

  it('crea una pregunta con POST y JSON', async () => {
    const fetchMock = mockFetch(201, { id: 'q_nueva' });

    await createQuestion('¿Qué es OAC?', '');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/questions');
    expect(init.method).toBe('POST');
    // Autor vacío: no se envía, el backend pone "anónimo".
    expect(JSON.parse(init.body as string)).toEqual({ text: '¿Qué es OAC?' });
  });

  it('vota con POST a /questions/{id}/vote', async () => {
    const fetchMock = mockFetch(200, { id: 'q_abc', votes: 1 });
    await vote('q_abc');
    expect(fetchMock.mock.calls[0]).toEqual(['https://api.test/questions/q_abc/vote', { method: 'POST' }]);
  });

  it('marca como respondida enviando la clave de moderador en un header', async () => {
    const fetchMock = mockFetch(200, { id: 'q_abc', answered: true });

    await setAnswered('q_abc', true, 'mi-clave');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/questions/q_abc/answered');
    expect((init.headers as Record<string, string>)['x-admin-key']).toBe('mi-clave');
    expect(JSON.parse(init.body as string)).toEqual({ answered: true });
  });

  it('muestra el mensaje de error que envía el backend', async () => {
    mockFetch(400, { message: 'La pregunta debe tener entre 3 y 280 caracteres.' });
    await expect(createQuestion('a', '')).rejects.toThrow('entre 3 y 280');
  });

  it('da un mensaje claro cuando no hay conexión', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(listItems('question')).rejects.toThrow('No se pudo conectar');
  });
});
