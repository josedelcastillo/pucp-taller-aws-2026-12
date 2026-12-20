// Acceso a DynamoDB: todo lo que lee o escribe en la tabla vive en este archivo.

import { randomBytes } from 'node:crypto';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { Item, Kind } from './types';

export const MAX_ITEMS = 50;

// El Tracer de Powertools envuelve el cliente de DynamoDB para que cada llamada
// aparezca como un subsegmento en la traza de X-Ray.
export const tracer = new Tracer({ serviceName: 'questions-api' });

// Los clientes se crean una sola vez, fuera del handler: Lambda los reutiliza
// entre invocaciones "calientes" y la función responde más rápido.
const client = tracer.captureAWSv3Client(new DynamoDBClient({}));
const doc = DynamoDBDocumentClient.from(client);

function tableName(): string {
  const name = process.env.TABLE_NAME;
  if (!name) throw new Error('Falta la variable de entorno TABLE_NAME');
  return name;
}

/**
 * Orden de la lista: primero las pendientes y al final las respondidas;
 * dentro de cada grupo, por votos (desc) y luego por fecha (desc).
 */
export function compareItems(a: Item, b: Item): number {
  return (
    Number(a.answered ?? false) - Number(b.answered ?? false) ||
    b.votes - a.votes ||
    b.createdAt.localeCompare(a.createdAt)
  );
}

/** Lista los ítems de un tipo, ya ordenados (ver compareItems). Máximo 50. */
export async function listItems(kind: Kind): Promise<Item[]> {
  // Scan lee TODA la tabla y después descarta lo que no cumple el filtro.
  // Para una demo con pocos cientos de ítems es aceptable y barato.
  //
  // En producción se usaría un GSI (índice secundario global) con `kind` como
  // partition key y, por ejemplo, `createdAt` como sort key. Con eso se hace un
  // Query que lee solo los ítems del tipo pedido. ¿Por qué importa? Porque Scan
  // se cobra (y tarda) según el tamaño total de la tabla, no según lo que
  // devuelve: con un millón de ítems, cada listado leería el millón completo.
  const items: Item[] = [];
  let startKey: Record<string, unknown> | undefined;

  // Scan devuelve como máximo 1 MB por llamada; si hay más datos, se sigue
  // pidiendo páginas mientras exista LastEvaluatedKey.
  do {
    const page = await doc.send(
      new ScanCommand({
        TableName: tableName(),
        FilterExpression: '#kind = :kind',
        ExpressionAttributeNames: { '#kind': 'kind' },
        ExpressionAttributeValues: { ':kind': kind },
        ExclusiveStartKey: startKey,
      }),
    );
    items.push(...((page.Items ?? []) as Item[]));
    startKey = page.LastEvaluatedKey;
  } while (startKey);

  items.sort(compareItems);
  return items.slice(0, MAX_ITEMS);
}

/** Crea una pregunta nueva con 0 votos. */
export async function createQuestion(text: string, author: string): Promise<Item> {
  const item: Item = {
    // Prefijo "q_" + 8 caracteres aleatorios seguros para usar en una URL.
    id: `q_${randomBytes(6).toString('base64url')}`,
    kind: 'question',
    text,
    author,
    votes: 0,
    createdAt: new Date().toISOString(),
  };

  await doc.send(
    new PutCommand({
      TableName: tableName(),
      Item: item,
      // Por si el id aleatorio se repitiera: nunca sobrescribir un ítem existente.
      ConditionExpression: 'attribute_not_exists(id)',
    }),
  );
  return item;
}

/** Suma 1 voto. Devuelve el ítem actualizado, o null si el id no existe. */
export async function voteItem(id: string): Promise<Item | null> {
  try {
    const result = await doc.send(
      new UpdateCommand({
        TableName: tableName(),
        Key: { id },
        // ADD es atómico: DynamoDB suma en el servidor. Si 50 personas votan a
        // la vez no se pierde ningún voto (no hay "leer, sumar y guardar").
        UpdateExpression: 'ADD votes :one',
        // Sin esta condición, UpdateItem CREARÍA un ítem nuevo si el id no existe.
        ConditionExpression: 'attribute_exists(id)',
        ExpressionAttributeValues: { ':one': 1 },
        ReturnValues: 'ALL_NEW',
      }),
    );
    return result.Attributes as Item;
  } catch (err) {
    if (err instanceof Error && err.name === 'ConditionalCheckFailedException') {
      return null; // el id no existe
    }
    throw err;
  }
}

/**
 * Marca (o desmarca) una pregunta como respondida.
 * Devuelve el ítem actualizado, o null si el id no existe o no es una pregunta.
 */
export async function setAnswered(id: string, answered: boolean): Promise<Item | null> {
  try {
    const result = await doc.send(
      new UpdateCommand({
        TableName: tableName(),
        Key: { id },
        UpdateExpression: 'SET answered = :answered',
        // Solo preguntas existentes: los temas no se pueden marcar como respondidos.
        ConditionExpression: 'attribute_exists(id) AND #kind = :question',
        ExpressionAttributeNames: { '#kind': 'kind' },
        ExpressionAttributeValues: { ':answered': answered, ':question': 'question' },
        ReturnValues: 'ALL_NEW',
      }),
    );
    return result.Attributes as Item;
  } catch (err) {
    if (err instanceof Error && err.name === 'ConditionalCheckFailedException') {
      return null;
    }
    throw err;
  }
}
