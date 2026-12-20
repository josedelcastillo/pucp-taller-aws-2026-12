import { useState } from 'react';
import { vote, type Item } from '../api';
import { getVotedIds, markVoted } from '../voted';

interface Props {
  items: Item[];
  loading: boolean;
  error: string | null;
  emptyMessage: string;
  showAuthor: boolean;
  onVoted: (updated: Item) => void;
}

/** Lista de preguntas o temas, cada uno con su botón de votar. */
export function ItemList({ items, loading, error, emptyMessage, showAuthor, onVoted }: Props) {
  const [votedIds, setVotedIds] = useState(getVotedIds);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);

  async function handleVote(id: string) {
    setVotingId(id);
    setVoteError(null);
    try {
      const updated = await vote(id);
      setVotedIds(markVoted(id));
      onVoted(updated);
    } catch (err) {
      setVoteError(err instanceof Error ? err.message : 'No se pudo registrar el voto.');
    } finally {
      setVotingId(null);
    }
  }

  return (
    <section aria-live="polite">
      {error && (
        <p className="notice notice-error" role="alert">
          <strong>No se pudo actualizar la lista.</strong> {error} Se reintenta automáticamente.
        </p>
      )}
      {voteError && (
        <p className="notice notice-error" role="alert">
          {voteError}
        </p>
      )}

      {loading && <p className="notice">Cargando…</p>}
      {!loading && !error && items.length === 0 && <p className="notice">{emptyMessage}</p>}

      <ol className="item-list">
        {items.map((item) => {
          const voted = votedIds.has(item.id);
          return (
            <li key={item.id} className="item">
              <button
                type="button"
                className={voted ? 'vote-button voted' : 'vote-button'}
                onClick={() => handleVote(item.id)}
                disabled={voted || votingId === item.id}
                aria-label={voted ? `Ya votaste. ${item.votes} votos` : `Votar. ${item.votes} votos`}
              >
                <span className="vote-icon" aria-hidden="true">
                  {voted ? '✓' : '▲'}
                </span>
                <span className="vote-count">{item.votes}</span>
              </button>
              <div className="item-body">
                <p className="item-text">{item.text}</p>
                {showAuthor && <p className="item-meta">{item.author}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
