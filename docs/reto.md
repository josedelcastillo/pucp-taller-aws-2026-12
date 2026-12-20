# Reto opcional

¿Quieres ir un paso más allá del webinar? Elige **una** de las dos opciones, impleméntala en tu propia cuenta de AWS y envía un pull request.

No hay una única solución correcta. Se valora más una solución pequeña, que funciona y está bien explicada, que una grande a medias.

> [!WARNING]
> Ambas opciones crean recursos que pueden generar costo. Mantén activo tu presupuesto con alerta y **destruye todo al terminar**. La opción B usa Amazon Bedrock, que cobra por cada invocación del modelo: revisa sus precios antes de empezar.

## Reglas comunes

- Parte de este repositorio (haz un **fork**).
- Toda la infraestructura nueva va en **Terraform**, dentro de `infra/terraform`, como un módulo nuevo (por ejemplo `modules/events` o `modules/moderation`).
- **Mínimo privilegio:** cada rol solo puede hacer lo que necesita, sobre recursos concretos. Nada de `"Action": "*"` ni de políticas administradas amplias como `AmazonSQSFullAccess`.
- Los tests existentes siguen pasando y agregas tests para tu código.
- Mantén el estilo del proyecto: código y comentarios claros, en español, sin abstracciones innecesarias.
- La API pública **no cambia su contrato**: `GET /questions`, `POST /questions` y `POST /questions/{id}/vote` siguen respondiendo igual.

---

## Opción A — Eventos: EventBridge + SQS + segunda Lambda

**Objetivo:** cada vez que se crea una pregunta, la Lambda `questions-api` publica un evento. Una segunda Lambda lo procesa de forma asíncrona, sin que el usuario espere.

```mermaid
flowchart LR
    L1[Lambda<br/>questions-api] -->|PutEvents| EB[EventBridge<br/>bus propio]
    EB -->|regla| Q[SQS<br/>cola]
    Q -->|lotes| L2[Lambda<br/>procesadora]
    Q -.->|tras N fallos| DLQ[SQS<br/>dead-letter queue]
```

### Qué debes construir

1. Un **bus de eventos propio** en EventBridge (no uses el bus `default`).
2. En `questions-api`: después de guardar la pregunta, publicar un evento `PreguntaCreada` con el detalle del ítem (`id`, `text`, `author`, `createdAt`).
3. Una **regla** que envíe esos eventos a una **cola SQS**.
4. Una **dead-letter queue** para los mensajes que fallen varias veces.
5. Una **segunda Lambda** que consuma la cola. Tú decides qué hace; algunas ideas:
   - Llevar un contador de preguntas por autor en otro ítem de DynamoDB.
   - Detectar preguntas duplicadas o muy parecidas.
   - Escribir un resumen en los logs cada cierto número de preguntas.

### Preguntas que tu solución debe responder

Respóndelas en la descripción del PR:

- Si publicar el evento falla, ¿la pregunta se guarda igual? ¿Qué ve el usuario? Justifica tu decisión.
- SQS entrega cada mensaje **al menos una vez**. ¿Qué pasa si tu Lambda procesa el mismo evento dos veces? ¿Cómo lo hiciste idempotente?
- ¿Por qué poner una cola entre EventBridge y la Lambda, en lugar de que la regla invoque la Lambda directamente?

### Permisos esperados

| Quién | Qué puede hacer | Sobre qué |
|---|---|---|
| Rol de `questions-api` | `events:PutEvents` | Solo tu bus |
| EventBridge (política de la cola) | `sqs:SendMessage` | Solo tu cola, y solo desde tu regla |
| Rol de la segunda Lambda | `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:GetQueueAttributes` | Solo tu cola |
| Rol de la segunda Lambda | Lo que necesite de DynamoDB | Solo la tabla y las acciones que use |

### Criterios de evaluación

| Criterio | Peso |
|---|---|
| Funciona de punta a punta: crear una pregunta dispara el procesamiento | 30 % |
| Permisos de IAM acotados según la tabla anterior | 20 % |
| Manejo de fallos: DLQ configurada, reintentos y procesamiento idempotente | 20 % |
| Observabilidad: logs estructurados y la traza de X-Ray conecta ambas Lambdas | 10 % |
| Tests del código nuevo | 10 % |
| Claridad: Terraform ordenado, comentarios y respuestas a las preguntas | 10 % |

---

## Opción B — Moderación con Amazon Bedrock

**Objetivo:** antes de guardar una pregunta, revisarla con Amazon Bedrock. Las preguntas ofensivas o fuera de lugar se rechazan con un mensaje claro.

```mermaid
flowchart LR
    U([Asistente]) -->|POST /questions| L[Lambda<br/>questions-api]
    L -->|ApplyGuardrail| G[Bedrock<br/>Guardrail]
    G -->|permitida| DB[(DynamoDB)]
    G -->|bloqueada| R[400 con mensaje<br/>en español]
```

### Qué debes construir

1. Un **guardrail** de Amazon Bedrock, creado con Terraform, que tenga al menos:
   - Filtros de contenido (insultos, odio, contenido sexual, violencia).
   - Un filtro para datos personales (por ejemplo, bloquear números de teléfono o correos).
   - Un tema denegado que tú definas (por ejemplo, publicidad o spam).
2. En `questions-api`: evaluar el texto de la pregunta contra el guardrail **antes** de escribir en DynamoDB.
3. Si el guardrail interviene, responder **400** con un mensaje en español que no repita el contenido bloqueado.
4. Dejar un log estructurado de cada pregunta bloqueada (sin incluir el texto completo, por privacidad).

Puedes usar la operación `ApplyGuardrail`, que evalúa un texto sin invocar ningún modelo, o invocar un modelo con el guardrail asociado si quieres además una clasificación más fina. Explica cuál elegiste y por qué.

### Preguntas que tu solución debe responder

Respóndelas en la descripción del PR:

- Si Bedrock no responde o devuelve un error, ¿la pregunta se publica o se rechaza? (*fail open* frente a *fail closed*). Justifica tu decisión para **este** caso de uso.
- ¿Cuánto aumentó la latencia de `POST /questions`? Muéstralo con una traza de X-Ray.
- ¿Cuánto costaría moderar 10.000 preguntas al mes? Estímalo con AWS Pricing Calculator.
- Da un ejemplo de falso positivo (una pregunta legítima que se bloqueó) y cómo ajustaste el guardrail.

### Permisos esperados

| Quién | Qué puede hacer | Sobre qué |
|---|---|---|
| Rol de `questions-api` | `bedrock:ApplyGuardrail` | Solo el ARN de **tu** guardrail |
| Rol de `questions-api` (solo si invocas un modelo) | `bedrock:InvokeModel` | Solo el ARN del modelo que uses |

Nada de `bedrock:*` ni `"Resource": "*"`.

### Criterios de evaluación

| Criterio | Peso |
|---|---|
| Funciona: una pregunta ofensiva se rechaza y una normal se publica | 30 % |
| Permisos de IAM acotados al guardrail (y al modelo, si aplica) | 20 % |
| Manejo de fallos de Bedrock: decisión justificada, timeout corto y sin romper la app | 15 % |
| Guardrail definido en Terraform y versionado | 10 % |
| Tests: al menos «permitida», «bloqueada» y «Bedrock falla», usando `aws-sdk-client-mock` | 15 % |
| Claridad: comentarios y respuestas a las preguntas, incluida la estimación de costo | 10 % |

---

## Cómo enviar tu solución

1. Haz un **fork** de `josedelcastillo/pucp-taller-aws-2026-12`.
2. Crea una rama con este formato:

   ```bash
   git checkout -b reto/<tu-usuario>-opcion-a   # o -opcion-b
   ```

3. Implementa, prueba en **tu** cuenta de AWS y confirma que todo pasa:

   ```bash
   (cd app/backend  && npm ci && npm test && npm run build)
   (cd app/frontend && npm ci && npm test && npm run build)
   (cd infra/terraform && terraform fmt -check -recursive && terraform init -backend=false && terraform validate)
   ```

4. Abre un **pull request** hacia `main` del repositorio original, con el título `Reto opción A: <tu nombre>` (o `B`).
5. En la descripción incluye:
   - **Qué construiste**, en dos o tres frases.
   - **Respuestas** a las preguntas de tu opción.
   - **Evidencia** de que funciona: capturas de la app, de los logs y de la traza de X-Ray.
   - **Confirmación** de que ya destruiste los recursos (o cuándo lo harás).

### Antes de abrir el PR, revisa

- [ ] No subí `.tfvars`, `terraform.tfstate`, `.env`, access keys ni el id de mi cuenta en capturas.
- [ ] No hay `"Action": "*"` ni `"Resource": "*"` donde se podía acotar.
- [ ] Los tests y `terraform validate` pasan.
- [ ] El contrato de la API no cambió.
- [ ] Expliqué mis decisiones, no solo el resultado.

> El pipeline de deploy **no** se ejecuta en pull requests desde forks, y el rol de AWS del repositorio original solo confía en su rama `main`. Tu PR se revisa leyendo el código y la evidencia; nadie lo despliega en una cuenta ajena.
