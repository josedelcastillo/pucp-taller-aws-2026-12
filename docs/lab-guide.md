# Guía de laboratorio — por consola, paso a paso

Esta guía sigue el mismo orden del webinar. Al terminar tendrás la aplicación **«Pregúntale al taller»** funcionando en tu cuenta, creada a mano desde la consola de AWS.

**Tiempo estimado:** 90 minutos. **Costo esperado:** centavos, si haces la [limpieza](#10-limpieza) al terminar.

## Antes de empezar

- Entra a la consola de AWS con un usuario con permisos de administrador. **No uses el usuario root.**
- Arriba a la derecha, elige la región **US East (N. Virginia) `us-east-1`**. Todo se crea ahí.
- La consola puede estar en español o en inglés. Esta guía usa los nombres en inglés porque son los que aparecen en la documentación y en los mensajes de error; puedes cambiar el idioma abajo a la izquierda, en *Settings*.
- Ten a mano un bloc de notas. Vas a anotar estos valores:

| Valor | Lo obtienes en | Mi valor |
|---|---|---|
| Id de la cuenta (12 dígitos) | Menú de arriba a la derecha | |
| Nombre del bucket | Paso 2 | |
| Dominio de CloudFront | Paso 3 | |
| Id de la distribución | Paso 3 | |
| URL del API | Paso 6 | |

**Nombres que deben coincidir con las diapositivas:** función Lambda `questions-api`, tabla `questions`, build del backend en `app/backend/dist/index.js`.

`[captura: selector de región en us-east-1]`

---

## 1. Presupuesto con alerta (AWS Budgets)

**Por qué primero:** antes de crear nada que pueda costar, deja configurado quién te avisa si el gasto sube.

1. En el buscador de la consola escribe **Budgets** y entra a **AWS Budgets** (dentro de *Billing and Cost Management*).
2. **Create budget**.
3. Elige **Customize (advanced)** → **Cost budget** → **Next**.
4. Configura:
   - **Budget name:** `pucp-taller-mensual`
   - **Period:** Monthly
   - **Budget renewal type:** Recurring budget
   - **Budgeting method:** Fixed
   - **Enter your budgeted amount:** `5` (USD)
5. **Next** → **Add an alert threshold**:
   - **Threshold:** `80` — **% of budgeted amount** — **Trigger:** Actual
   - **Email recipients:** tu correo
6. **Add alert threshold** otra vez, con `100` % y el mismo correo.
7. **Next** → **Next** → **Create budget**.

`[captura: presupuesto creado con las dos alertas]`

> **Importante:** el presupuesto **avisa, no apaga nada**. Y los datos de facturación tienen varias horas de retraso. Es una alarma de humo, no un extintor.

---

## 2. Bucket S3 para el frontend

**Qué es:** el lugar donde viven los archivos del sitio (HTML, JS, CSS). Será **privado**: nadie podrá leerlo directamente.

1. Busca **S3** → **Create bucket**.
2. Configura:
   - **Bucket type:** General purpose
   - **Bucket name:** `pucp-taller-frontend-<id-de-tu-cuenta>` (por ejemplo `pucp-taller-frontend-123456789012`). Los nombres son únicos en todo AWS; por eso se agrega el id de la cuenta.
   - **Object Ownership:** ACLs disabled
   - **Block all public access:** ✅ **activado** (las cuatro casillas)
   - **Bucket Versioning:** Disable
   - **Default encryption:** SSE-S3 (el valor por defecto)
3. En **Tags** agrega `Project` = `pucp-taller`. Hazlo en todos los recursos: te servirá para encontrarlos al limpiar.
4. **Create bucket**.

Anota el nombre del bucket.

`[captura: bucket creado con Block Public Access activado]`

> No actives *Static website hosting*. Esa opción es para buckets públicos; aquí CloudFront se encarga de servir el sitio.

---

## 3. Distribución de CloudFront con OAC

**Qué es:** CloudFront entrega el sitio con HTTPS y caché. **OAC** (Origin Access Control) es el permiso que deja a CloudFront, y solo a CloudFront, leer el bucket privado.

1. Busca **CloudFront** → **Create distribution**.
2. Si la consola te pide elegir un plan, elige **Pay as you go** (pago por uso).
3. **Distribution name:** `pucp-taller-frontend`. Tipo: **Single website or app**. No configures dominio propio.
4. **Origin:**
   - **Origin type:** Amazon S3
   - **S3 origin:** elige tu bucket con **Browse S3**
   - **Origin access:** deja marcada la opción que permite el acceso privado al bucket (*Allow private S3 bucket access to CloudFront*). Esto crea el OAC y actualiza la política del bucket por ti.
5. **Security (WAF):** **Do not enable security protections**. WAF tiene un costo fijo mensual; para el taller no lo usamos.
6. **Create distribution**.

Ahora ajusta cuatro cosas en la distribución recién creada:

7. Pestaña **General** → **Settings** → **Edit**:
   - **Default root object:** `index.html`
   - **Price class:** Use only North America and Europe (es `PriceClass_100`, la más económica)
   - **Save changes**
8. Pestaña **Behaviors** → selecciona el comportamiento por defecto → **Edit**:
   - **Viewer protocol policy:** Redirect HTTP to HTTPS
   - **Allowed HTTP methods:** GET, HEAD
   - **Cache policy:** CachingOptimized
   - **Save changes**
9. Pestaña **Error pages** → **Create custom error response**, dos veces:

   | HTTP error code | Customize error response | Response page path | HTTP Response code |
   |---|---|---|---|
   | 403: Forbidden | Yes | `/index.html` | 200: OK |
   | 404: Not Found | Yes | `/index.html` | 200: OK |

   Esto es lo que necesita una SPA: si piden una ruta que no existe como archivo, se devuelve `index.html` y React decide qué mostrar. (S3 responde 403, no 404, cuando el bucket es privado.)

Anota el **Distribution domain name** (algo como `d123abc.cloudfront.net`) y el **ID** (algo como `E1ABCDEF234567`).

`[captura: distribución con el dominio y el ID]`

**Verifica la política del bucket.** En S3 → tu bucket → **Permissions** → **Bucket policy** debe haber algo así:

```json
{
  "Effect": "Allow",
  "Principal": { "Service": "cloudfront.amazonaws.com" },
  "Action": "s3:GetObject",
  "Resource": "arn:aws:s3:::pucp-taller-frontend-123456789012/*",
  "Condition": {
    "StringEquals": {
      "AWS:SourceArn": "arn:aws:cloudfront::123456789012:distribution/E1ABCDEF234567"
    }
  }
}
```

Léela en voz alta: *«el servicio CloudFront puede leer objetos de este bucket, solo si la solicitud viene de esta distribución»*. Si no está, CloudFront muestra un botón **Copy policy** en la pestaña **Origins**; pégala aquí.

`[captura: política del bucket con la condición AWS:SourceArn]`

> La distribución tarda unos minutos en pasar a *Enabled / Deployed*. Sigue con el paso 4 mientras tanto.

---

## 4. Tabla DynamoDB

**Qué es:** la base de datos. Una sola tabla guarda las preguntas y los temas.

1. Busca **DynamoDB** → **Tables** → **Create table**.
2. Configura:
   - **Table name:** `questions`
   - **Partition key:** `id` — tipo **String**
   - **Sort key:** vacío
3. **Table settings:** **Customize settings**.
   - **Table class:** DynamoDB Standard
   - **Read/write capacity settings:** **On-demand**
   - **Point-in-time recovery:** desactivado (ahorra costo; en producción se activa)
4. Tag `Project` = `pucp-taller` → **Create table**.

`[captura: tabla questions en modo on-demand]`

### Carga los temas del próximo webinar

La API solo crea preguntas; los temas se cargan aparte. Abre **CloudShell** (el ícono `>_` en la barra superior de la consola) y pega:

```bash
agregar_tema() {
  aws dynamodb put-item --table-name questions --item "{
    \"id\":        {\"S\": \"$1\"},
    \"kind\":      {\"S\": \"topic\"},
    \"text\":      {\"S\": \"$2\"},
    \"author\":    {\"S\": \"taller\"},
    \"votes\":     {\"N\": \"0\"},
    \"createdAt\": {\"S\": \"2026-12-01T00:00:00.000Z\"}
  }"
}

agregar_tema t_iot       "IoT"
agregar_tema t_bedrock   "IA generativa con Bedrock"
agregar_tema t_eventos   "Eventos con SQS/EventBridge"
agregar_tema t_fargate   "Contenedores con Fargate"
agregar_tema t_seguridad "Seguridad en AWS"
```

En la consola: **Explore items** → tabla `questions`. Deben aparecer 5 ítems.

`[captura: los 5 temas en Explore items]`

---

## 5. Lambda con rol mínimo y X-Ray

**Qué es:** el backend. Una función que recibe la solicitud HTTP, valida, habla con DynamoDB y responde JSON.

### 5.1 Crea la función

1. Busca **Lambda** → **Create function** → **Author from scratch**.
2. Configura:
   - **Function name:** `questions-api`
   - **Runtime:** **Node.js 26.x**
   - **Architecture:** **arm64**
   - **Execution role:** *Create a new role with basic Lambda permissions*
3. **Create function**.

El rol «básico» que crea la consola solo permite escribir logs. Es el punto de partida correcto: se agregan permisos de a uno, solo los necesarios.

### 5.2 Configura la función

En la pestaña **Configuration**:

4. **General configuration** → **Edit**: **Memory** `256` MB, **Timeout** `10` segundos → **Save**.
5. **Environment variables** → **Edit** → **Add environment variable**:

   | Key | Value |
   |---|---|
   | `TABLE_NAME` | `questions` |
   | `POWERTOOLS_SERVICE_NAME` | `questions-api` |
   | `ADMIN_KEY` | una clave larga que inventes, solo letras y números |

   `ADMIN_KEY` es la clave del **modo moderador** (marcar preguntas como respondidas). Anótala: la usarás en el paso 8. Sin esta variable, nadie puede moderar.

6. **Monitoring and operations tools** → **Edit** → en **AWS X-Ray**, activa **Active tracing** → **Save**. La consola agrega al rol los permisos de X-Ray.

`[captura: variables de entorno y Active tracing activado]`

### 5.3 Dale permiso sobre la tabla (y solo sobre la tabla)

7. **Configuration** → **Permissions** → haz clic en el **Role name**. Se abre IAM.
8. **Add permissions** → **Create inline policy** → pestaña **JSON**. Pega esto, cambiando `123456789012` por el id de tu cuenta:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Sid": "TablaQuestions",
         "Effect": "Allow",
         "Action": [
           "dynamodb:GetItem",
           "dynamodb:PutItem",
           "dynamodb:UpdateItem",
           "dynamodb:Scan"
         ],
         "Resource": "arn:aws:dynamodb:us-east-1:123456789012:table/questions"
       }
     ]
   }
   ```

9. **Next** → **Policy name:** `tabla-questions` → **Create policy**.

Fíjate en lo que **no** tiene: no hay `dynamodb:*`, no hay `DeleteItem`, no hay `"Resource": "*"`. Si el código tuviera un error, lo peor que puede hacer es leer y escribir en esta tabla.

`[captura: rol con la política inline y los permisos de logs y X-Ray]`

### 5.4 Ajusta la retención de los logs

10. Busca **CloudWatch** → **Logs** → **Log groups** → `/aws/lambda/questions-api`.
    Si todavía no existe, créalo con **Create log group** y ese mismo nombre.
11. **Actions** → **Edit retention setting(s)** → **1 week (7 days)** → **Save**.

Por defecto los logs **no se borran nunca**, y se paga por guardarlos.

### 5.5 Sube el código

En **CloudShell**:

```bash
node --version   # debe ser 22.12 o superior

git clone https://github.com/josedelcastillo/pucp-taller-aws-2026-12.git
cd pucp-taller-aws-2026-12/app/backend

npm ci
npm test         # los tests no se conectan a AWS
npm run build    # genera dist/index.js

cd dist && zip ../function.zip index.js && cd ..

aws lambda update-function-code \
  --function-name questions-api \
  --zip-file fileb://function.zip
```

En la consola de Lambda, pestaña **Code** → **Runtime settings**: el **Handler** debe ser `index.handler` (archivo `index.js`, función exportada `handler`).

`[captura: update-function-code en CloudShell]`

---

## 6. HTTP API con CORS y throttling

**Qué es:** la puerta de entrada pública al backend. Recibe las solicitudes HTTP y se las pasa a la Lambda.

### 6.1 Crea el API

1. Busca **API Gateway** → **Create API** → en **HTTP API**, pulsa **Build**. (No elijas REST API: es otro producto, más caro y complejo.)
2. **API name:** `pucp-taller-api`.
3. **Integrations** → **Add integration** → **Lambda** → región `us-east-1` → función `questions-api`. **Version:** `2.0`.
4. **Next**. En **Configure routes** deja estas cuatro, todas con la integración `questions-api`:

   | Method | Resource path |
   |---|---|
   | GET | `/questions` |
   | POST | `/questions` |
   | POST | `/questions/{id}/vote` |
   | POST | `/questions/{id}/answered` |

5. **Next**. En **Define stages** deja el stage **`$default`** con **Auto-deploy** activado.
6. **Next** → **Create**.

Anota la **Invoke URL** (algo como `https://abc123.execute-api.us-east-1.amazonaws.com`). Esa es la **URL del API**.

`[captura: las cuatro rutas con su integración a la Lambda]`

### 6.2 CORS

Sin CORS, el navegador bloquea las llamadas del sitio (que está en el dominio de CloudFront) al API (que está en otro dominio).

7. Menú izquierdo → **CORS** → **Configure**:
   - **Access-Control-Allow-Origin:** agrega `https://<tu-dominio-de-cloudfront>` y `http://localhost:5173`. Pulsa **Add** después de cada uno.
   - **Access-Control-Allow-Methods:** `GET`, `POST`, `OPTIONS`
   - **Access-Control-Allow-Headers:** `content-type` y `x-admin-key` (el header de la clave de moderador)
   - **Access-Control-Max-Age:** `3600`
8. **Save**.

No pongas `*` en los orígenes: solo tu sitio y tu entorno local deben poder llamar al API desde un navegador.

`[captura: configuración de CORS con los dos orígenes]`

### 6.3 Throttling

Una URL pública puede recibir tráfico que no esperas. El throttling le pone techo.

9. Menú izquierdo → **Throttling** → stage **`$default`** → **Default route throttling** → **Edit**:
   - **Rate limit:** `50` (solicitudes por segundo)
   - **Burst limit:** `100`
10. **Save**.

Por encima de esos límites, API Gateway responde `429 Too Many Requests` **sin invocar la Lambda**, es decir, sin costo de cómputo.

¿Por qué 50? Cien asistentes con polling cada 5 segundos son unas 20 solicitudes por segundo. Cincuenta deja margen para votos y preguntas.

`[captura: throttling del stage $default]`

---

## 7. Prueba con curl desde CloudShell

Antes de tocar el frontend, comprueba que el backend funciona solo.

```bash
API_URL="https://abc123.execute-api.us-east-1.amazonaws.com"   # tu Invoke URL, sin "/" al final

# 1. Temas: deben aparecer los 5 del paso 4
curl -s "$API_URL/questions?kind=topic" | jq

# 2. Crear una pregunta
curl -s -X POST "$API_URL/questions" \
  -H "Content-Type: application/json" \
  -d '{"text": "¿Cuándo conviene usar Lambda?", "author": "Ana"}' | jq

# 3. Listar preguntas
curl -s "$API_URL/questions" | jq

# 4. Votar: copia el "id" que devolvió el paso 2
curl -s -X POST "$API_URL/questions/q_XXXXXXXX/vote" | jq

# 5. Validación: debe responder 400 con un mensaje en español
curl -s -i -X POST "$API_URL/questions" \
  -H "Content-Type: application/json" \
  -d '{"text": "a"}'

# 6. Id inexistente: debe responder 404
curl -s -i -X POST "$API_URL/questions/q_noexiste/vote"

# 7. Moderar sin clave: debe responder 403
curl -s -i -X POST "$API_URL/questions/q_XXXXXXXX/answered"

# 8. Moderar con la clave del paso 5.2: responde 200 con "answered": true
curl -s -X POST "$API_URL/questions/q_XXXXXXXX/answered" -H "x-admin-key: TU_ADMIN_KEY" | jq
```

`[captura: respuestas de curl en CloudShell]`

**Si algo falla:**

| Síntoma | Causa probable |
|---|---|
| `{"message":"Internal Server Error"}` | La Lambda falló. Revisa los logs (paso 9). Suele ser un permiso de IAM o `TABLE_NAME` mal escrito |
| `{"message":"Not Found"}` | La ruta no existe en el API. Revisa las cuatro rutas del paso 6.1 |
| `{"message":"Ocurrió un error interno..."}` | El código capturó un error. El detalle está en los logs |
| `AccessDeniedException` en los logs | A la política del paso 5.3 le falta una acción, o el ARN de la tabla tiene otro id de cuenta |

---

## 8. Deploy del frontend

El frontend necesita conocer la URL del API **al compilar**: Vite la incrusta en el JavaScript.

En **CloudShell**:

```bash
cd ~/pucp-taller-aws-2026-12/app/frontend

npm ci
VITE_API_URL="$API_URL" npm run build     # genera dist/

BUCKET="pucp-taller-frontend-123456789012" # tu bucket
DISTRIBUTION_ID="E1ABCDEF234567"           # el ID de tu distribución

# Sube los archivos. --delete borra del bucket lo que ya no existe en dist/
aws s3 sync dist "s3://$BUCKET" --delete

# Le dice a CloudFront que descarte su caché
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/*"
```

Abre `https://<tu-dominio-de-cloudfront>` en el navegador.

- Publica una pregunta y vótala.
- Abre el sitio en otra ventana: en menos de 5 segundos debe aparecer la pregunta.
- Pestaña **Próximo webinar**: vota un tema.

`[captura: la aplicación funcionando en el dominio de CloudFront]`

**Prueba el modo moderador.** Abre `https://<tu-dominio-de-cloudfront>/?admin=<tu-ADMIN_KEY>`:

- Aparece el aviso «Modo moderador» y cada pregunta tiene el botón **Marcar respondida**.
- Marca una: baja al final de la lista, atenuada y con la etiqueta «Respondida». En la otra ventana (sin clave) pasa lo mismo en menos de 5 segundos.
- La clave desaparece de la barra de direcciones. Aun así, **no abras esa URL mientras compartes pantalla**.

`[captura: modo moderador con una pregunta marcada como respondida]`

**Comprueba que el bucket es privado.** Abre `https://<tu-bucket>.s3.amazonaws.com/index.html`: debe responder **AccessDenied**. El único camino al sitio es CloudFront.

`[captura: AccessDenied al entrar directo al bucket]`

**Si algo falla:**

| Síntoma | Causa probable |
|---|---|
| Página en blanco o `AccessDenied` en CloudFront | Falta la política del bucket (paso 3) o el *Default root object* |
| El sitio carga pero dice «No se pudo conectar con el API» | CORS: el origen debe ser exactamente `https://d123abc.cloudfront.net`, sin `/` al final |
| «Falta configurar el API» | Compilaste sin `VITE_API_URL`. Vuelve a ejecutar el build |
| Sigues viendo la versión anterior | La invalidación tarda cerca de un minuto. Recarga con Ctrl+Shift+R |

> Todo este paso, más la actualización de la Lambda, está automatizado en `scripts/deploy-manual.sh`.

---

## 9. Logs y trazas

### 9.1 Logs estructurados

1. **CloudWatch** → **Logs** → **Log groups** → `/aws/lambda/questions-api` → abre el *log stream* más reciente.

Cada línea de la aplicación es un JSON con campos como `level`, `message`, `function_request_id`, `method`, `path` y `statusCode`.

`[captura: una línea de log en JSON, expandida]`

2. **CloudWatch** → **Logs** → **Logs Insights**. Elige el log group y ejecuta:

   ```
   fields @timestamp, level, message, method, path, statusCode
   | filter ispresent(level)
   | sort @timestamp desc
   | limit 20
   ```

3. Prueba otra: ¿cuántas solicitudes hubo por ruta y código de respuesta?

   ```
   filter message = "Solicitud atendida"
   | stats count(*) as solicitudes by method, path, statusCode
   | sort solicitudes desc
   ```

Esto es lo que da un log estructurado: se **consulta**, no se busca texto a ojo.

`[captura: resultado de Logs Insights agrupado por ruta]`

4. Busca una línea que empiece con `REPORT`. Anota **Billed Duration** y **Max Memory Used**: los necesitas para [docs/costos.md](costos.md).

### 9.2 Trazas de X-Ray

5. **CloudWatch** → en el menú izquierdo, **Application Signals** → **Traces** (según la versión de la consola puede aparecer como **X-Ray traces** → **Traces**).
6. **Run query** → abre una traza de `POST /questions`.

Verás una línea de tiempo: cuánto tardó la Lambda en total y, dentro, cuánto tardó la llamada a DynamoDB (`PutItem`). En la primera invocación aparece además la **inicialización** (*cold start*).

`[captura: línea de tiempo de una traza con el segmento de DynamoDB]`

7. Abre el **Trace Map**: muestra el recorrido cliente → Lambda → DynamoDB con la latencia de cada tramo.

`[captura: Trace Map]`

---

## 10. Limpieza

**Hazla el mismo día.** Sigue este orden: algunos recursos dependen de otros.

1. **CloudFront** → selecciona la distribución → **Disable**. Espera a que el estado deje de ser *Deploying* (varios minutos) → **Delete**.
2. **CloudFront** → **Origin access** → borra el OAC creado en el paso 3.
3. **S3** → selecciona el bucket → **Empty** (escribe la confirmación) → luego **Delete**.
4. **API Gateway** → selecciona `pucp-taller-api` → **Delete**.
5. **Lambda** → selecciona `questions-api` → **Actions** → **Delete**.
6. **IAM** → **Roles** → busca `questions-api-role-...` → **Delete**.
7. **CloudWatch** → **Log groups** → `/aws/lambda/questions-api` → **Actions** → **Delete log group(s)**.
8. **DynamoDB** → **Tables** → `questions` → **Delete** (desmarca la opción de crear un backup).
9. **Budgets** → puedes **dejarlo**: te seguirá avisando si algo quedó encendido. Si quieres borrarlo, hazlo al final.

**Verifica** desde CloudShell que no quedó nada:

```bash
aws lambda list-functions --query 'Functions[].FunctionName'
aws dynamodb list-tables
aws apigatewayv2 get-apis --query 'Items[].Name'
aws s3 ls | grep pucp-taller
aws cloudfront list-distributions --query 'DistributionList.Items[].Comment'
```

`[captura: verificación final sin recursos del taller]`

En dos o tres días, entra a **Billing and Cost Management → Cost Explorer** y confirma que el gasto del taller fue el esperado.

---

## ¿Y ahora?

- Repite todo en cinco minutos con **Terraform**: sección «Camino 3» del [README](../README.md).
- Entiende el porqué de cada decisión: [arquitectura.md](arquitectura.md).
- Estima cuánto costaría con tráfico real: [costos.md](costos.md).
- Atrévete con el [reto](reto.md).
