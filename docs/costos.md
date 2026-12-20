# Estimación de costos

Esta es una **plantilla**: las celdas `[$__]` las completas tú. No se incluyen precios a propósito, porque cambian con el tiempo y dependen de la región y de si tu cuenta tiene capa gratuita o créditos. La fuente correcta es siempre [AWS Pricing Calculator](https://calculator.aws/) y la página de precios de cada servicio.

> Los datos de facturación reales aparecen en **Billing and Cost Management → Cost Explorer**, con varias horas de retraso. Úsalo para comparar tu estimación con lo que pasó de verdad.

## Cómo usar AWS Pricing Calculator

1. Entra a <https://calculator.aws/> y elige **Create estimate**.
2. Selecciona la región **US East (N. Virginia)**, que es `us-east-1`.
3. Busca cada servicio de la tabla, pulsa **Configure** e ingresa las cantidades de la sección [«Qué ingresar en cada servicio»](#qué-ingresar-en-cada-servicio).
4. Pulsa **Save and add service** y repite con el siguiente.
5. Al final, **Share** genera un enlace público con tu estimación: pégalo al final de este documento.

Haz **tres estimaciones** (o duplica la primera y cambia las cantidades): 1.000, 10.000 y 100.000 solicitudes al mes.

## Supuestos

Ajústalos a tu caso y anótalos: una estimación sin supuestos escritos no se puede revisar.

| Supuesto | Valor de partida | Cómo medir el valor real |
|---|---|---|
| Una «solicitud» | Una llamada al API (`GET` o `POST`) | — |
| Memoria de la Lambda | 256 MB, arquitectura arm64 | Configuración de la función |
| Duración por invocación | `[__ ms]` | Línea `REPORT` en CloudWatch Logs: campo *Billed Duration* |
| Mezcla de operaciones | `[__ %]` listados, `[__ %]` preguntas nuevas, `[__ %]` votos | Tu propia hipótesis de uso |
| Ítems en la tabla | `[__]` ítems de ~0,3 KB | Consola de DynamoDB → *Item count* |
| Tamaño del frontend | `[__ MB]` | `du -sh app/frontend/dist` |
| Cargas del sitio al mes | `[__]` | Tu propia hipótesis de uso |
| Logs por solicitud | `[__ KB]` | Tamaño de las líneas JSON de una invocación |

**Ojo con el polling.** Cada pestaña abierta hace un `GET /questions` cada 5 segundos: son 12 solicitudes por minuto y 720 por hora **por asistente**. Con 100 asistentes durante un webinar de 3 horas:

```
100 asistentes × 720 solicitudes/hora × 3 horas = 216.000 solicitudes
```

Es decir, un solo webinar ya supera el escenario de 100.000. El polling es simple, pero no es gratis: es una buena razón para discutir alternativas (intervalos más largos, WebSockets, caché).

## Plantilla

Costo mensual estimado en USD, región `us-east-1`.

| Servicio | Qué se cobra | 1.000 solicitudes/mes | 10.000 solicitudes/mes | 100.000 solicitudes/mes |
|---|---|---|---|---|
| CloudFront | Solicitudes HTTPS y GB transferidos | `[$__]` | `[$__]` | `[$__]` |
| S3 | GB almacenados y solicitudes | `[$__]` | `[$__]` | `[$__]` |
| API Gateway (HTTP API) | Solicitudes recibidas | `[$__]` | `[$__]` | `[$__]` |
| Lambda | Invocaciones y GB-segundo de cómputo | `[$__]` | `[$__]` | `[$__]` |
| DynamoDB (on-demand) | Unidades de lectura, de escritura y GB almacenados | `[$__]` | `[$__]` | `[$__]` |
| CloudWatch Logs | GB ingeridos y GB almacenados | `[$__]` | `[$__]` | `[$__]` |
| X-Ray | Trazas registradas y recuperadas | `[$__]` | `[$__]` | `[$__]` |
| AWS Budgets | Presupuestos (revisa cuántos incluye tu cuenta sin costo) | `[$__]` | `[$__]` | `[$__]` |
| **Total mensual** | | **`[$__]`** | **`[$__]`** | **`[$__]`** |

Servicios de esta arquitectura **sin cargo propio**: IAM (roles, políticas y el proveedor OIDC) y el Origin Access Control de CloudFront. Las invalidaciones de CloudFront tienen una cantidad mensual incluida; confírmala en su página de precios.

## Qué ingresar en cada servicio

Para *N* solicitudes al mes (1.000, 10.000 o 100.000):

### Amazon CloudFront

- **Solicitudes HTTPS:** cargas del sitio × archivos por carga (este frontend tiene 3: `index.html`, un `.js` y un `.css`).
- **Transferencia de datos a internet:** cargas del sitio × tamaño comprimido del frontend.
- Las llamadas al API **no** pasan por CloudFront en esta arquitectura: van directo a API Gateway.

### Amazon S3

- **Almacenamiento S3 Standard:** tamaño de `app/frontend/dist` (menos de 1 MB).
- **Solicitudes PUT/LIST:** las de cada deploy. **Solicitudes GET:** solo cuando CloudFront no tiene el archivo en caché.
- La transferencia de S3 hacia CloudFront no se cobra.

### Amazon API Gateway

- Elige **HTTP API** (no REST API: tienen precios distintos).
- **Solicitudes:** *N*. Las solicitudes rechazadas por throttling (`429`) no invocan la Lambda.
- Las solicitudes `OPTIONS` del preflight de CORS también cuentan; el navegador las guarda en caché 1 hora (`max_age = 3600`).

### AWS Lambda

- **Arquitectura:** Arm. **Solicitudes:** *N*.
- **Duración:** tu valor medido de *Billed Duration*. **Memoria:** 256 MB.
- **Almacenamiento efímero:** 512 MB (el valor por defecto, sin cargo adicional).
- La calculadora multiplica duración × memoria para obtener los GB-segundo.

### Amazon DynamoDB

- Elige **On-demand capacity** y la clase de tabla **Standard**.
- **Escrituras:** una por cada pregunta nueva y una por cada voto (ítems de menos de 1 KB = 1 unidad de escritura cada una).
- **Lecturas:** aquí está el detalle importante. `Scan` cobra por los datos **leídos**, no por los devueltos. Cada listado lee la tabla completa:

  ```
  unidades de lectura por listado ≈ tamaño total de la tabla en KB ÷ 4 ÷ 2
  ```

  (una unidad de lectura cubre 4 KB con consistencia fuerte; `Scan` usa por defecto consistencia eventual, que cuesta la mitad). Con pocos ítems es insignificante; con una tabla grande, cada listado se vuelve caro. Es la razón económica para usar un GSI.
- **Almacenamiento:** ítems × ~0,3 KB.
- Point-in-time recovery está desactivado: no lo incluyas.

### Amazon CloudWatch

- **Logs → Standard logs ingested:** *N* × KB de logs por solicitud. Cada invocación escribe una línea JSON de Powertools más las líneas `START`, `END` y `REPORT` de Lambda.
- **Almacenamiento:** con retención de 7 días solo se guarda la última semana.

### AWS X-Ray

- **Trazas registradas:** con la regla de muestreo por defecto, X-Ray no registra todas las solicitudes: toma la primera de cada segundo y un porcentaje del resto. Para una estimación conservadora, ingresa *N*.
- **Trazas recuperadas o escaneadas:** las que consultas en la consola; para un taller, una cantidad pequeña.

## Qué no depende del número de solicitudes

Estos costos existen aunque nadie use la app. En esta arquitectura son casi nulos, y ese es justamente el punto de elegir servicios serverless:

| Concepto | Costo mensual |
|---|---|
| Almacenamiento del frontend en S3 | `[$__]` |
| Almacenamiento de los ítems en DynamoDB | `[$__]` |
| Logs retenidos (máximo 7 días) | `[$__]` |
| **Costo con cero tráfico** | **`[$__]`** |

Compáralo con el costo fijo mensual de las alternativas descartadas, que se pagan por hora encendida:

| Alternativa | Qué se paga aunque no haya tráfico | Costo mensual |
|---|---|---|
| EC2 (una instancia pequeña) | Horas de instancia + disco EBS | `[$__]` |
| ECS con Fargate + ALB | Horas de vCPU y memoria de la tarea + horas del balanceador | `[$__]` |
| RDS (instancia pequeña) | Horas de instancia + almacenamiento | `[$__]` |
| Aurora Serverless v2 | Capacidad mínima mientras está activa + almacenamiento | `[$__]` |

## Mi estimación

- Enlace de AWS Pricing Calculator: `[pega aquí el enlace de Share]`
- Fecha de la estimación: `[__]`
- ¿Mi cuenta tiene capa gratuita o créditos?: `[sí / no]`
- Costo real del mes según Cost Explorer: `[$__]`
