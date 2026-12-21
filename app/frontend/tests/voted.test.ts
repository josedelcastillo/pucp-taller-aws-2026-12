import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getVotedIds, markVoted } from '../src/voted';

/** localStorage falso en memoria (los tests corren en Node, sin navegador). */
function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
});

describe('votos guardados en localStorage', () => {
  it('empieza vacío', () => {
    expect(getVotedIds().size).toBe(0);
  });

  it('recuerda los ids votados', () => {
    markVoted('q_uno');
    markVoted('t_iot');
    expect([...getVotedIds()]).toEqual(['q_uno', 't_iot']);
  });

  it('no duplica un id votado dos veces', () => {
    markVoted('q_uno');
    markVoted('q_uno');
    expect(getVotedIds().size).toBe(1);
  });

  it('ignora datos corruptos en vez de romper la app', () => {
    vi.stubGlobal('localStorage', fakeStorage({ 'pucp-taller:votos': '{no es json' }));
    expect(getVotedIds().size).toBe(0);
  });

  it('sigue funcionando si localStorage está bloqueado', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
    });
    expect(() => markVoted('q_uno')).not.toThrow();
  });
});
