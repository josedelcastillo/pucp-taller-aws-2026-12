// Tipos compartidos por todo el backend.

/** "question" = pregunta de un asistente. "topic" = tema para el próximo webinar. */
export type Kind = 'question' | 'topic';

/** Así se guarda cada ítem en la tabla de DynamoDB. */
export interface Item {
  id: string; // "q_..." para preguntas, "t_..." para temas
  kind: Kind;
  text: string;
  author: string;
  votes: number;
  createdAt: string; // fecha ISO 8601, por ejemplo "2026-12-19T15:04:05.000Z"
  answered?: boolean; // true cuando el moderador la marcó como respondida
}
