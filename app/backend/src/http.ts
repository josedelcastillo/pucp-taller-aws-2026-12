// Pequeñas ayudas para armar respuestas HTTP en formato JSON.
//
// Nota sobre CORS: los headers Access-Control-* los agrega API Gateway
// (configuración `cors_configuration` del HTTP API), por eso la Lambda
// no necesita devolverlos.

import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';

export function json(statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      // Los votos cambian todo el tiempo: que nadie guarde la respuesta en caché.
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(body),
  };
}

/** Respuesta de error con un mensaje en español pensado para mostrarse al usuario. */
export function error(statusCode: number, message: string): APIGatewayProxyStructuredResultV2 {
  return json(statusCode, { message });
}
