// Tests unitarios del handler. No se conectan a AWS: `aws-sdk-client-mock`
// intercepta las llamadas al cliente de DynamoDB y devuelve lo que le indiquemos.

import { DynamoDBDocumentClient, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, Context } from 'aws-lambda';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { handler } from '../src/index';
import type { Item } from '../src/types';

const ddb = mockClient(DynamoDBDocumentClient);

const context = {
  awsRequestId: 'test-request',
  functionName: 'questions-api',
  functionVersion: '$LATEST',
  invokedFunctionArn: 'arn:aws:lambda:us-east-1:123456789012:function:questions-api',
  memoryLimitInMB: '256',
} as Context;

/** Arma un evento mínimo como el que envía API Gateway HTTP API (payload 2.0). */
function makeEvent(
  method: string,
  path: string,
  options: { body?: unknown; query?: Record<string, string>; headers?: Record<string, string> } = {},
): APIGatewayProxyEventV2 {
  return {
    rawPath: path,
    headers: options.headers ?? {},
    queryStringParameters: options.query,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    isBase64Encoded: false,
    requestContext: { http: { method, path } },
  } as unknown as APIGatewayProxyEventV2;
}

async function call(
  method: string,
  path: string,
  options?: { body?: unknown; query?: Record<string, string>; headers?: Record<string, string> },
) {
  const response = await handler(makeEvent(method, path, options), context);
  return { status: response.statusCode, headers: response.headers, body: JSON.parse(response.body ?? '{}') };
}

function item(overrides: Partial<Item>): Item {
  return {
    id: 'q_abc12345',
    kind: 'question',
    text: '¿Cuándo conviene usar Lambda?',
    author: 'anónimo',
    votes: 0,
    createdAt: '2026-12-19T10:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  ddb.reset();
});

describe('POST /questions (validaciones)', () => {
  it('rechaza un body vacío', async () => {
    const res = await call('POST', '/questions');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/vacío/);
  });

  it('rechaza un body que no es JSON', async () => {
    const event = makeEvent('POST', '/questions');
    event.body = '{esto no es json';
    const res = await handler(event, context);
    expect(res.statusCode).toBe(400);
  });

  it('rechaza cuando falta "text"', async () => {
    const res = await call('POST', '/questions', { body: { author: 'Ana' } });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/"text" es obligatorio/);
  });

  it('rechaza un texto de menos de 3 caracteres (después del trim)', async () => {
    const res = await call('POST', '/questions', { body: { text: '  a  ' } });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/entre 3 y 280/);
  });

  it('rechaza un texto de más de 280 caracteres', async () => {
    const res = await call('POST', '/questions', { body: { text: 'x'.repeat(281) } });
    expect(res.status).toBe(400);
  });

  it('rechaza un autor de más de 30 caracteres', async () => {
    const res = await call('POST', '/questions', { body: { text: 'Pregunta válida', author: 'x'.repeat(31) } });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/30 caracteres/);
  });

  it('no escribe en la tabla cuando la validación falla', async () => {
    await call('POST', '/questions', { body: { text: '' } });
    expect(ddb.commandCalls(PutCommand)).toHaveLength(0);
  });
});

describe('POST /questions (crear)', () => {
  it('crea la pregunta con trim, autor por defecto y 0 votos', async () => {
    ddb.on(PutCommand).resolves({});

    const res = await call('POST', '/questions', { body: { text: '  ¿Qué es OAC?  ' } });

    expect(res.status).toBe(201);
    expect(res.headers?.['Content-Type']).toMatch(/application\/json/);
    expect(res.body).toMatchObject({ kind: 'question', text: '¿Qué es OAC?', author: 'anónimo', votes: 0 });
    expect(res.body.id).toMatch(/^q_[A-Za-z0-9_-]{8}$/);
    expect(Number.isNaN(Date.parse(res.body.createdAt))).toBe(false);

    // Lo que se guardó en DynamoDB es lo mismo que se devolvió.
    const put = ddb.commandCalls(PutCommand)[0].args[0].input;
    expect(put.TableName).toBe('questions-test');
    expect(put.Item).toEqual(res.body);
  });

  it('respeta el autor enviado', async () => {
    ddb.on(PutCommand).resolves({});
    const res = await call('POST', '/questions', { body: { text: 'Hola a todos', author: ' Ana ' } });
    expect(res.body.author).toBe('Ana');
  });
});

describe('POST /questions/{id}/vote', () => {
  it('suma un voto de forma atómica y devuelve el ítem actualizado', async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: item({ votes: 4 }) });

    const res = await call('POST', '/questions/q_abc12345/vote');

    expect(res.status).toBe(200);
    expect(res.body.votes).toBe(4);

    const update = ddb.commandCalls(UpdateCommand)[0].args[0].input;
    expect(update.Key).toEqual({ id: 'q_abc12345' });
    expect(update.UpdateExpression).toBe('ADD votes :one');
    expect(update.ConditionExpression).toBe('attribute_exists(id)');
  });

  it('también sirve para temas (ids con prefijo t_)', async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: item({ id: 't_iot', kind: 'topic', votes: 1 }) });
    const res = await call('POST', '/questions/t_iot/vote');
    expect(res.status).toBe(200);
  });

  it('devuelve 404 si el id no existe', async () => {
    const notFound = new Error('The conditional request failed');
    notFound.name = 'ConditionalCheckFailedException';
    ddb.on(UpdateCommand).rejects(notFound);

    const res = await call('POST', '/questions/q_noexiste/vote');

    expect(res.status).toBe(404);
    expect(res.body.message).toMatch(/No existe/);
  });

  it('devuelve 404 sin consultar la tabla si el id tiene un formato inválido', async () => {
    const res = await call('POST', '/questions/id-raro/vote');
    expect(res.status).toBe(404);
    expect(ddb.commandCalls(UpdateCommand)).toHaveLength(0);
  });
});

describe('GET /questions', () => {
  it('ordena por votos desc y, en empate, por fecha desc', async () => {
    ddb.on(ScanCommand).resolves({
      Items: [
        item({ id: 'q_vieja', votes: 2, createdAt: '2026-12-19T10:00:00.000Z' }),
        item({ id: 'q_top', votes: 9, createdAt: '2026-12-19T09:00:00.000Z' }),
        item({ id: 'q_nueva', votes: 2, createdAt: '2026-12-19T11:00:00.000Z' }),
        item({ id: 'q_cero', votes: 0, createdAt: '2026-12-19T12:00:00.000Z' }),
      ],
    });

    const res = await call('GET', '/questions');

    expect(res.status).toBe(200);
    expect(res.body.items.map((i: Item) => i.id)).toEqual(['q_top', 'q_nueva', 'q_vieja', 'q_cero']);
  });

  it('deja las respondidas al final, aunque tengan más votos', async () => {
    ddb.on(ScanCommand).resolves({
      Items: [
        item({ id: 'q_respondida_top', votes: 50, answered: true }),
        item({ id: 'q_pendiente_baja', votes: 1 }),
        item({ id: 'q_respondida_baja', votes: 3, answered: true }),
        item({ id: 'q_pendiente_alta', votes: 8, answered: false }),
      ],
    });

    const res = await call('GET', '/questions');

    expect(res.body.items.map((i: Item) => i.id)).toEqual([
      'q_pendiente_alta',
      'q_pendiente_baja',
      'q_respondida_top',
      'q_respondida_baja',
    ]);
  });

  it('filtra por kind=question cuando no se indica el parámetro', async () => {
    ddb.on(ScanCommand).resolves({ Items: [] });
    await call('GET', '/questions');
    expect(ddb.commandCalls(ScanCommand)[0].args[0].input.ExpressionAttributeValues).toEqual({ ':kind': 'question' });
  });

  it('filtra por kind=topic cuando se pide', async () => {
    ddb.on(ScanCommand).resolves({ Items: [] });
    await call('GET', '/questions', { query: { kind: 'topic' } });
    expect(ddb.commandCalls(ScanCommand)[0].args[0].input.ExpressionAttributeValues).toEqual({ ':kind': 'topic' });
  });

  it('rechaza un kind desconocido', async () => {
    const res = await call('GET', '/questions', { query: { kind: 'otro' } });
    expect(res.status).toBe(400);
  });

  it('devuelve como máximo 50 ítems', async () => {
    const many = Array.from({ length: 60 }, (_, n) => item({ id: `q_${n}`, votes: n }));
    ddb.on(ScanCommand).resolves({ Items: many });

    const res = await call('GET', '/questions');

    expect(res.body.items).toHaveLength(50);
    expect(res.body.items[0].votes).toBe(59);
  });

  it('sigue leyendo páginas mientras DynamoDB devuelva LastEvaluatedKey', async () => {
    ddb
      .on(ScanCommand)
      .resolvesOnce({ Items: [item({ id: 'q_pagina1' })], LastEvaluatedKey: { id: 'q_pagina1' } })
      .resolvesOnce({ Items: [item({ id: 'q_pagina2' })] });

    const res = await call('GET', '/questions');

    expect(res.body.items).toHaveLength(2);
    expect(ddb.commandCalls(ScanCommand)).toHaveLength(2);
  });
});

describe('POST /questions/{id}/answered (moderador)', () => {
  const admin = { 'x-admin-key': 'clave-de-prueba' };

  it('rechaza con 403 si no se envía la clave', async () => {
    const res = await call('POST', '/questions/q_abc12345/answered');
    expect(res.status).toBe(403);
    expect(ddb.commandCalls(UpdateCommand)).toHaveLength(0);
  });

  it('rechaza con 403 si la clave es incorrecta', async () => {
    const res = await call('POST', '/questions/q_abc12345/answered', { headers: { 'x-admin-key': 'otra' } });
    expect(res.status).toBe(403);
    expect(ddb.commandCalls(UpdateCommand)).toHaveLength(0);
  });

  it('marca la pregunta como respondida (sin body)', async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: item({ answered: true }) });

    const res = await call('POST', '/questions/q_abc12345/answered', { headers: admin });

    expect(res.status).toBe(200);
    expect(res.body.answered).toBe(true);
    const update = ddb.commandCalls(UpdateCommand)[0].args[0].input;
    expect(update.UpdateExpression).toBe('SET answered = :answered');
    expect(update.ExpressionAttributeValues).toMatchObject({ ':answered': true });
    expect(update.ConditionExpression).toContain('attribute_exists(id)');
  });

  it('permite reabrirla con { "answered": false }', async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: item({ answered: false }) });

    await call('POST', '/questions/q_abc12345/answered', { headers: admin, body: { answered: false } });

    const update = ddb.commandCalls(UpdateCommand)[0].args[0].input;
    expect(update.ExpressionAttributeValues).toMatchObject({ ':answered': false });
  });

  it('rechaza un "answered" que no es booleano', async () => {
    const res = await call('POST', '/questions/q_abc12345/answered', { headers: admin, body: { answered: 'si' } });
    expect(res.status).toBe(400);
  });

  it('devuelve 404 si el id no existe o es un tema', async () => {
    const notFound = new Error('The conditional request failed');
    notFound.name = 'ConditionalCheckFailedException';
    ddb.on(UpdateCommand).rejects(notFound);

    const res = await call('POST', '/questions/t_iot/answered', { headers: admin });

    expect(res.status).toBe(404);
  });
});

describe('errores y rutas desconocidas', () => {
  it('devuelve 500 sin filtrar detalles internos', async () => {
    ddb.on(ScanCommand).rejects(new Error('AccessDeniedException: arn:aws:dynamodb:us-east-1:123456789012:table/secreta'));

    const res = await call('GET', '/questions');

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/AccessDenied|arn:aws/);
  });

  it('devuelve 404 en una ruta que no existe', async () => {
    const res = await call('GET', '/otra-cosa');
    expect(res.status).toBe(404);
  });
});
