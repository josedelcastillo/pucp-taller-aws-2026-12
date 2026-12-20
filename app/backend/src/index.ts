// Punto de entrada de la Lambda `questions-api`.
//
// API Gateway (HTTP API) envía TODAS las rutas a esta única función.
// Aquí hay un router muy simple que decide qué hacer según método y ruta:
//
//   GET  /questions?kind=question|topic   -> lista ítems
//   POST /questions                       -> crea una pregunta
//   POST /questions/{id}/vote             -> suma un voto
//   POST /questions/{id}/answered         -> marca como respondida (solo moderador)

import { timingSafeEqual } from 'node:crypto';
import { Logger } from '@aws-lambda-powertools/logger';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2, Context } from 'aws-lambda';
import { error, json } from './http';
import { createQuestion, listItems, setAnswered, voteItem } from './questions';
import {
  parseJsonBody,
  validateAnswered,
  validateKind,
  validateNewQuestion,
  ValidationError,
} from './validation';

// Logger de Powertools: escribe cada log como una línea JSON en CloudWatch Logs,
// así se puede filtrar por campos (nivel, requestId, ruta, etc.).
const logger = new Logger({ serviceName: 'questions-api' });

const VOTE_ROUTE = /^\/questions\/([^/]+)\/vote$/;
const ANSWERED_ROUTE = /^\/questions\/([^/]+)\/answered$/;
const VALID_ID = /^[qt]_[A-Za-z0-9_-]{1,40}$/;

export async function handler(
  event: APIGatewayProxyEventV2,
  context: Context,
): Promise<APIGatewayProxyStructuredResultV2> {
  // Agrega a cada log datos de la invocación (requestId, nombre de la función, cold start).
  logger.addContext(context);

  const method = event.requestContext.http.method;
  // Quita la barra final para que "/questions/" y "/questions" sean lo mismo.
  const path = event.rawPath.replace(/\/+$/, '') || '/';

  try {
    const response = await route(method, path, event);
    logger.info('Solicitud atendida', { method, path, statusCode: response.statusCode });
    return response;
  } catch (err) {
    if (err instanceof ValidationError) {
      logger.warn('Solicitud inválida', { method, path, reason: err.message });
      return error(400, err.message);
    }
    // Error no controlado: el detalle completo queda en los logs, pero al
    // cliente solo se le devuelve un mensaje genérico (no se filtran internos).
    logger.error('Error no controlado', { method, path, error: err });
    return error(500, 'Ocurrió un error interno. Inténtalo de nuevo en unos segundos.');
  }
}

async function route(
  method: string,
  path: string,
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  if (method === 'GET' && path === '/questions') {
    const kind = validateKind(event.queryStringParameters?.kind);
    const items = await listItems(kind);
    return json(200, { items });
  }

  if (method === 'POST' && path === '/questions') {
    const { text, author } = validateNewQuestion(parseJsonBody(readBody(event)));
    const item = await createQuestion(text, author);
    logger.info('Pregunta creada', { id: item.id });
    return json(201, item);
  }

  const voteMatch = VOTE_ROUTE.exec(path);
  if (method === 'POST' && voteMatch) {
    const id = voteMatch[1];
    // Un id con formato inválido no puede existir: se responde 404 sin consultar la tabla.
    const item = VALID_ID.test(id) ? await voteItem(id) : null;
    if (!item) return error(404, 'No existe una pregunta o tema con ese id.');
    return json(200, item);
  }

  const answeredMatch = ANSWERED_ROUTE.exec(path);
  if (method === 'POST' && answeredMatch) {
    // Acción de moderador: se exige la clave ANTES de leer nada más.
    if (!isModerator(event)) return error(403, 'Clave de moderador inválida.');

    const id = answeredMatch[1];
    const answered = validateAnswered(readBody(event));
    const item = VALID_ID.test(id) ? await setAnswered(id, answered) : null;
    if (!item) return error(404, 'No existe una pregunta con ese id.');
    logger.info('Pregunta marcada', { id, answered });
    return json(200, item);
  }

  return error(404, 'Ruta no encontrada.');
}

/**
 * ¿La solicitud trae la clave de moderador correcta en el header x-admin-key?
 *
 * Es una clave compartida guardada en la variable de entorno ADMIN_KEY: simple
 * y suficiente para un taller. NO es autenticación de verdad (no sabe QUIÉN
 * modera y la clave no vence). En producción se usaría Amazon Cognito con un
 * autorizador JWT en el HTTP API.
 */
function isModerator(event: APIGatewayProxyEventV2): boolean {
  const expected = process.env.ADMIN_KEY;
  const received = event.headers?.['x-admin-key']; // HTTP API envía los headers en minúsculas
  // Sin ADMIN_KEY configurada, nadie puede moderar.
  if (!expected || !received) return false;

  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  // timingSafeEqual compara sin revelar, por el tiempo que tarda, cuántos caracteres coinciden.
  return a.length === b.length && timingSafeEqual(a, b);
}

/** API Gateway puede enviar el body codificado en base64; aquí se normaliza a texto. */
function readBody(event: APIGatewayProxyEventV2): string | undefined {
  if (event.body && event.isBase64Encoded) {
    return Buffer.from(event.body, 'base64').toString('utf8');
  }
  return event.body;
}
