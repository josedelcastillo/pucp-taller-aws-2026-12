import { useState } from 'react';
import { getAdminKey } from './admin';
import { apiConfigured } from './api';
import { QuestionsTab } from './components/QuestionsTab';
import { TopicsTab } from './components/TopicsTab';

type Tab = 'questions' | 'topics';

export function App() {
  const [tab, setTab] = useState<Tab>('questions');
  // Se lee una sola vez al cargar la página (ver admin.ts).
  const [adminKey] = useState(getAdminKey);

  return (
    <div className="page">
      <header className="header">
        <h1>Pregúntale al taller</h1>
        <p>Publica tu pregunta y vota las de otros asistentes. La lista se actualiza sola cada 5 segundos.</p>
      </header>

      <nav className="tabs" aria-label="Secciones">
        <button
          type="button"
          className={tab === 'questions' ? 'tab active' : 'tab'}
          aria-current={tab === 'questions' ? 'page' : undefined}
          onClick={() => setTab('questions')}
        >
          Preguntas
        </button>
        <button
          type="button"
          className={tab === 'topics' ? 'tab active' : 'tab'}
          aria-current={tab === 'topics' ? 'page' : undefined}
          onClick={() => setTab('topics')}
        >
          Próximo webinar
        </button>
      </nav>

      <main>
        {adminKey && (
          <p className="notice notice-mod">
            <strong>Modo moderador.</strong> Marca las preguntas ya respondidas: bajan al final de la lista para todos.
          </p>
        )}
        {!apiConfigured ? (
          <p className="notice notice-error" role="alert">
            <strong>Falta configurar el API.</strong> Define la variable <code>VITE_API_URL</code> (mira{' '}
            <code>.env.example</code>) y vuelve a compilar el frontend.
          </p>
        ) : tab === 'questions' ? (
          // Solo se monta la pestaña activa, así solo ella hace polling.
          <QuestionsTab adminKey={adminKey} />
        ) : (
          <TopicsTab />
        )}
      </main>

      <footer className="footer">
        Demo del webinar «Dónde desplegar mi frontend, backend y base de datos en AWS» · S3 + CloudFront · API Gateway
        + Lambda · DynamoDB
      </footer>
    </div>
  );
}
