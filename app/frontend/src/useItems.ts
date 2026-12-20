import { useCallback, useEffect, useState } from 'react';
import { listItems, type Item, type Kind } from './api';

const POLL_INTERVAL_MS = 5000;

/**
 * Carga la lista de ítems y la vuelve a pedir cada 5 segundos (polling),
 * para que la pantalla se actualice sola durante la demo.
 */
export function useItems(kind: Kind) {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setItems(await listItems(kind));
      setError(null);
    } catch (err) {
      // Se conserva la última lista buena y se muestra el error encima.
      setError(err instanceof Error ? err.message : 'Error desconocido');
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      // Si la pestaña del navegador no está visible, no se gastan llamadas.
      if (!document.hidden) refresh();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  /** Reemplaza un ítem en la lista (por ejemplo, con el conteo nuevo después de votar). */
  const replaceItem = useCallback((updated: Item) => {
    setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
  }, []);

  return { items, loading, error, refresh, replaceItem };
}
