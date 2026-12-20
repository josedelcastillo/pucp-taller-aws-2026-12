// Validación de los datos que envía el cliente.

import type { Kind } from './types';

export const TEXT_MIN = 3;
export const TEXT_MAX = 280;
export const AUTHOR_MAX = 30;
export const DEFAULT_AUTHOR = 'anónimo';

/** Error de validación: el handler lo convierte en una respuesta 400. */
export class ValidationError extends Error {}

/** Convierte el body (texto JSON) en un objeto. Lanza ValidationError si no es JSON válido. */
export function parseJsonBody(rawBody: string | undefined): Record<string, unknown> {
  if (!rawBody) {
    throw new ValidationError('El cuerpo de la solicitud está vacío. Envía un JSON con el campo "text".');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new ValidationError('El cuerpo de la solicitud no es un JSON válido.');
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new ValidationError('El cuerpo debe ser un objeto JSON, por ejemplo { "text": "..." }.');
  }
  return parsed as Record<string, unknown>;
}

/** Valida y limpia los campos de una pregunta nueva. */
export function validateNewQuestion(body: Record<string, unknown>): { text: string; author: string } {
  if (typeof body.text !== 'string') {
    throw new ValidationError('El campo "text" es obligatorio y debe ser un texto.');
  }
  const text = body.text.trim();
  if (text.length < TEXT_MIN || text.length > TEXT_MAX) {
    throw new ValidationError(`La pregunta debe tener entre ${TEXT_MIN} y ${TEXT_MAX} caracteres.`);
  }

  if (body.author !== undefined && body.author !== null && typeof body.author !== 'string') {
    throw new ValidationError('El campo "author" debe ser un texto.');
  }
  const author = typeof body.author === 'string' ? body.author.trim() : '';
  if (author.length > AUTHOR_MAX) {
    throw new ValidationError(`El nombre no puede tener más de ${AUTHOR_MAX} caracteres.`);
  }

  return { text, author: author || DEFAULT_AUTHOR };
}

/** Valida el parámetro ?kind= del listado. Si no viene, se asume "question". */
export function validateKind(value: string | undefined): Kind {
  if (value === undefined || value === '') return 'question';
  if (value === 'question' || value === 'topic') return value;
  throw new ValidationError('El parámetro "kind" debe ser "question" o "topic".');
}

/** Valida el body opcional de "marcar como respondida". Sin body, se asume answered = true. */
export function validateAnswered(rawBody: string | undefined): boolean {
  if (!rawBody) return true;
  const body = parseJsonBody(rawBody);
  if (body.answered === undefined) return true;
  if (typeof body.answered !== 'boolean') {
    throw new ValidationError('El campo "answered" debe ser true o false.');
  }
  return body.answered;
}
