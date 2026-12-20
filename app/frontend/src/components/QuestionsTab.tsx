import { useState, type FormEvent } from 'react';
import { createQuestion } from '../api';
import { useItems } from '../useItems';
import { ItemList } from './ItemList';

// Los mismos límites que valida el backend (app/backend/src/validation.ts).
const TEXT_MIN = 3;
const TEXT_MAX = 280;
const AUTHOR_MAX = 30;

export function QuestionsTab({ adminKey }: { adminKey: string | null }) {
  const { items, loading, error, refresh, replaceItem } = useItems('question');
  const [text, setText] = useState('');
  const [author, setAuthor] = useState('');
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const cleanText = text.trim();
    if (cleanText.length < TEXT_MIN) {
      setFormError(`Escribe al menos ${TEXT_MIN} caracteres.`);
      return;
    }

    setSending(true);
    setFormError(null);
    try {
      await createQuestion(cleanText, author.trim());
      setText('');
      await refresh(); // muestra la pregunta nueva sin esperar al siguiente polling
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo enviar la pregunta.');
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <form className="question-form" onSubmit={handleSubmit}>
        <label htmlFor="question-text">Tu pregunta</label>
        <textarea
          id="question-text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={TEXT_MAX}
          rows={3}
          placeholder="¿Qué quieres preguntar?"
          required
        />
        <div className="form-row">
          <div className="author-field">
            <label htmlFor="question-author">Tu nombre (opcional)</label>
            <input
              id="question-author"
              type="text"
              value={author}
              onChange={(event) => setAuthor(event.target.value)}
              maxLength={AUTHOR_MAX}
              placeholder="anónimo"
              autoComplete="nickname"
            />
          </div>
          <span className="char-count">
            {text.length} / {TEXT_MAX}
          </span>
          <button type="submit" className="primary-button" disabled={sending}>
            {sending ? 'Enviando…' : 'Publicar pregunta'}
          </button>
        </div>
        {formError && (
          <p className="notice notice-error" role="alert">
            {formError}
          </p>
        )}
      </form>

      <ItemList
        items={items}
        loading={loading}
        error={error}
        emptyMessage="Todavía no hay preguntas. ¡Publica la primera!"
        showAuthor
        onVoted={replaceItem}
        adminKey={adminKey}
        onAnswered={refresh}
      />
    </>
  );
}
