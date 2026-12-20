# Pregúntale al taller

Proyecto del webinar **«Dónde desplegar mi frontend, backend y base de datos en AWS»** (PUCP, diciembre 2026).

Es una aplicación pequeña pero completa: los asistentes **publican preguntas**, **votan** las de otros y votan el **tema del próximo webinar**. Sirve de excusa para construir, pieza por pieza, una arquitectura serverless real en AWS.

> [!WARNING]
> **Esto crea recursos reales en tu cuenta de AWS.** Con el tráfico de un taller el costo esperado es de centavos, pero **tú eres responsable de lo que quede encendido**. Crea primero el presupuesto con alerta (es el paso 1 de todos los caminos) y, al terminar, [destruye todo](#cómo-destruir-todo). Detalles en [docs/costos.md](docs/costos.md).

## Arquitectura

```mermaid
flowchart LR
    U([Navegador])

    subgraph AWS["AWS · us-east-1"]
        CF[CloudFront]
        S3[(S3 privado<br/>frontend React)]
        API[API Gateway<br/>HTTP API]
        L[Lambda<br/>questions-api]
        DB[(DynamoDB<br/>questions)]
        OBS[CloudWatch Logs<br/>+ X-Ray]
    end

    GH[GitHub Actions] -. OIDC, sin access keys .-> AWS

    U -- "HTML, JS, CSS" --> CF -- OAC --> S3
    U -- "fetch /questions" --> API --> L --> DB
    L -.-> OBS
```

| Pieza | Servicio | Por qué |
|---|---|---|
| Frontend | S3 privado + CloudFront con OAC | Archivos estáticos, HTTPS y caché global sin servidores |
| Backend | Una Lambda (Node.js 26 + TypeScript) detrás de API Gateway HTTP API | Se paga por solicitud; sin tráfico, no cuesta |
| Base de datos | DynamoDB on-demand | Sin capacidad que calcular ni instancias que apagar |
| Observabilidad | CloudWatch Logs (JSON) + X-Ray, con Powertools for AWS Lambda | Logs que se pueden consultar y trazas de cada solicitud |
| Infraestructura | Terraform | Todo lo que se hace a mano en la consola, como código |
| CI/CD | GitHub Actions con OIDC | Despliegue automático sin guardar access keys |

La justificación completa, con las alternativas descartadas, está en [docs/arquitectura.md](docs/arquitectura.md).

## Qué hay en el repositorio

```
app/backend/        Lambda en TypeScript (src/, tests/). Build: dist/index.js
app/frontend/       React + Vite + TypeScript
infra/terraform/    Infraestructura: módulos frontend, api, data, cicd y budget
.github/workflows/  deploy.yml (app) e infra-check.yml (Terraform en PRs)
scripts/            deploy-manual.sh: el deploy con la AWS CLI
docs/               Guía de laboratorio, arquitectura, costos y reto
```

## Requisitos

- Una **cuenta de AWS** y un usuario con permisos de administrador (para un taller; en una empresa serían permisos acotados).
- **Node.js 22.12 o superior** y npm. El pipeline usa Node.js 26, igual que la Lambda.
- **AWS CLI v2** con credenciales configuradas. En [AWS CloudShell](https://console.aws.amazon.com/cloudshell) ya viene lista.
- **Terraform 1.10 o superior** — solo para el camino 3.
- **Git** y, opcionalmente, la [CLI de GitHub](https://cli.github.com/) (`gh`).

Todo se crea en la región **`us-east-1`**.

## Tres caminos para desplegar

Los tres llegan a la misma arquitectura. Elige **uno**: los nombres de los recursos son los mismos (`questions-api`, `questions`), así que no se pueden mezclar en la misma cuenta sin limpiar antes.

### Camino 1 — Consola, paso a paso

Es el que se sigue en vivo en el webinar. Creas cada recurso a mano para entender qué es y por qué existe.

➡️ Sigue [docs/lab-guide.md](docs/lab-guide.md).

### Camino 2 — AWS CLI

Cuando la infraestructura ya existe (creada por consola o con Terraform), desplegar una versión nueva de la app son tres comandos: actualizar la Lambda, sincronizar el bucket e invalidar CloudFront. El script los ejecuta en orden:

```bash
git clone https://github.com/josedelcastillo/pucp-taller-aws-2026-12.git
cd pucp-taller-aws-2026-12

# Si creaste la infraestructura con Terraform, lee los valores solo:
./scripts/deploy-manual.sh

# Si la creaste por consola, pásale los valores:
LAMBDA_FUNCTION_NAME=questions-api \
S3_BUCKET=pucp-taller-frontend-123456789012 \
CLOUDFRONT_DISTRIBUTION_ID=E1ABCDEF234567 \
API_URL=https://abc123.execute-api.us-east-1.amazonaws.com \
./scripts/deploy-manual.sh
```

Si falta algún valor o alguna herramienta, el script se detiene y dice cuál.

### Camino 3 — Terraform + pipeline

**1. Crea la infraestructura** (una sola vez, desde tu máquina):

```bash
cd infra/terraform
cp envs/dev.tfvars.example envs/dev.tfvars
# Edita envs/dev.tfvars: pon tu correo en budget_email.

terraform init
terraform plan  -var-file=envs/dev.tfvars   # revisa qué se va a crear
terraform apply -var-file=envs/dev.tfvars   # tarda unos 5 minutos (CloudFront)
```

Al terminar, `terraform output` muestra la URL del sitio y del API. En este punto el sitio está vacío y el API responde `503`: la infraestructura existe, pero falta desplegar el código.

> ¿Ya tienes un proveedor OIDC de GitHub en la cuenta? Solo puede haber uno. Pon su ARN en `github_oidc_provider_arn` dentro de `dev.tfvars` para reutilizarlo; si no, el `apply` falla con `EntityAlreadyExists`.

**2. Configura las variables del repositorio** — ver la [sección siguiente](#variables-de-github).

**3. Despliega la app.** Cualquier push a `main` ejecuta el pipeline. También puedes lanzarlo a mano en **Actions → Deploy → Run workflow**, o desplegar desde tu terminal con `./scripts/deploy-manual.sh`.

#### ¿Por qué el `terraform apply` es manual?

A propósito. El pipeline despliega **la aplicación** (código de la Lambda y archivos del frontend), no la infraestructura:

- **Mínimo privilegio.** El rol de GitHub solo puede actualizar una función, escribir en un bucket e invalidar una distribución. Para ejecutar `apply` necesitaría permisos para crear y borrar roles de IAM, buckets y tablas: si alguien comprometiera el repositorio, tendría control de la cuenta.
- **Cambiar infraestructura merece una revisión humana.** Un `apply` puede borrar una tabla con datos. Leer el `plan` antes de aceptar es parte del trabajo.
- **El state es local.** Vive en tu máquina, no en el runner de GitHub. (En `providers.tf` hay un backend S3 comentado para cuando quieras compartirlo.)

Lo que sí es automático: en cada pull request que toca `infra/`, el workflow **Infra check** ejecuta `terraform fmt -check` y `terraform validate`.

## Variables de GitHub

El pipeline no tiene nada escrito en duro: lee seis **repository variables**. Son variables y no secrets porque ninguna es secreta — son nombres e identificadores. No hay access keys en ningún lado.

| Variable | De dónde sale (`terraform output`) | Ejemplo |
|---|---|---|
| `AWS_ROLE_ARN` | `github_role_arn` | `arn:aws:iam::123456789012:role/pucp-taller-github-deploy` |
| `AWS_REGION` | — | `us-east-1` |
| `LAMBDA_FUNCTION_NAME` | `lambda_function_name` | `questions-api` |
| `S3_BUCKET` | `bucket_name` | `pucp-taller-frontend-123456789012` |
| `CLOUDFRONT_DISTRIBUTION_ID` | `cloudfront_distribution_id` | `E1ABCDEF234567` |
| `API_URL` | `api_url` | `https://abc123.execute-api.us-east-1.amazonaws.com` |

**Por la web:** en el repositorio, **Settings → Secrets and variables → Actions → pestaña Variables → New repository variable**.

**Con la CLI de GitHub**, desde `infra/terraform`:

```bash
gh variable set AWS_REGION --body "us-east-1"
gh variable set AWS_ROLE_ARN --body "$(terraform output -raw github_role_arn)"
gh variable set LAMBDA_FUNCTION_NAME --body "$(terraform output -raw lambda_function_name)"
gh variable set S3_BUCKET --body "$(terraform output -raw bucket_name)"
gh variable set CLOUDFRONT_DISTRIBUTION_ID --body "$(terraform output -raw cloudfront_distribution_id)"
gh variable set API_URL --body "$(terraform output -raw api_url)"
```

Mientras `AWS_ROLE_ARN` no exista, el job de deploy se omite (el build y los tests sí corren).

> **Si hiciste un fork:** el rol solo confía en el repositorio indicado en la variable de Terraform `github_repository` y solo en la rama `main`. Pon ahí `tu-usuario/tu-repo` antes del `apply`; si no, tu pipeline recibirá `Not authorized to perform sts:AssumeRoleWithWebIdentity`.

## Modo moderador: marcar preguntas respondidas

Durante el webinar, quien modera puede marcar cada pregunta como **respondida**. Para todos los asistentes, esa pregunta baja al final de la lista, atenuada y con la etiqueta «Respondida»; las pendientes quedan arriba, ordenadas por votos.

Se activa abriendo el sitio con una clave en la URL:

```bash
cd infra/terraform
terraform output -raw admin_url   # https://d123abc.cloudfront.net/?admin=<clave>
```

Al abrir esa URL aparecen los botones **Marcar respondida** y **Reabrir**. La clave se quita sola de la barra de direcciones y se recuerda mientras la pestaña siga abierta.

> [!IMPORTANT]
> **No muestres esa URL en pantalla compartida:** quien la copie también podrá moderar. Ábrela antes de compartir, o en una ventana que no compartas. Si se filtra, genera otra con `terraform apply -var-file=envs/dev.tfvars -replace=module.api.random_password.admin_key`.

Cómo funciona: Terraform genera una clave aleatoria y se la pasa a la Lambda en la variable `ADMIN_KEY`. El frontend la envía en el header `x-admin-key` y la Lambda responde `403` si no coincide. Es una **clave compartida**, suficiente para un taller; no identifica quién modera ni vence. En producción se usaría Amazon Cognito.

## API

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/questions?kind=question\|topic` | Lista ítems: primero los pendientes, luego los respondidos; dentro de cada grupo por votos y fecha. Máximo 50 |
| POST | `/questions` | Crea una pregunta. Body `{ "text": string, "author"?: string }` |
| POST | `/questions/{id}/vote` | Suma 1 voto a una pregunta o tema |
| POST | `/questions/{id}/answered` | **Solo moderador** (header `x-admin-key`). Body opcional `{ "answered": boolean }`, por defecto `true` |

## Desarrollo local

```bash
# Backend: tests y build (no se conecta a AWS)
cd app/backend
npm ci
npm test
npm run build        # genera dist/index.js (bundle CommonJS, handler index.handler)

# Frontend: servidor de desarrollo contra el API ya desplegado
cd app/frontend
npm ci
cp .env.example .env # pon la URL de tu API en VITE_API_URL
npm run dev          # abre http://localhost:5173
```

El API acepta llamadas desde `http://localhost:5173` (está en la lista de CORS), así que el frontend local funciona contra el backend real.

## Cómo destruir todo

**Si usaste Terraform:**

```bash
cd infra/terraform
terraform destroy -var-file=envs/dev.tfvars
```

Tarda varios minutos porque CloudFront debe desactivarse antes de borrarse. El bucket se borra con todo su contenido. Si Terraform creó el proveedor OIDC de GitHub, también lo elimina: no lo hagas si otro proyecto de la cuenta lo usa.

**Si usaste la consola:** sigue la sección «Limpieza» de [docs/lab-guide.md](docs/lab-guide.md), en ese orden.

**Verifica al final** que no quedó nada con el tag del proyecto:

```bash
aws resourcegroupstaggingapi get-resources \
  --tag-filters Key=Project,Values=pucp-taller \
  --query 'ResourceTagMappingList[].ResourceARN' --output table
```

(Los recursos creados a mano por consola solo aparecen si les pusiste el tag.)

## Costos

Todos los servicios elegidos cobran **por uso**: sin tráfico, el costo es prácticamente cero. Aun así:

- El presupuesto **avisa, no apaga nada**. Si llega la alerta, entra a la cuenta y revisa.
- Una URL pública puede recibir tráfico que no esperas. Por eso el API tiene *throttling* (50 solicitudes por segundo por defecto).
- Los logs se borran solos a los 7 días; los datos de DynamoDB y los archivos de S3 se quedan hasta que los elimines.

En [docs/costos.md](docs/costos.md) hay una plantilla para estimar el costo a 1.000, 10.000 y 100.000 solicitudes al mes con AWS Pricing Calculator.

## Documentación

| Documento | Contenido |
|---|---|
| [docs/lab-guide.md](docs/lab-guide.md) | Guía paso a paso por consola, en el orden del webinar |
| [docs/arquitectura.md](docs/arquitectura.md) | Diagrama y decisiones, con las alternativas descartadas |
| [docs/costos.md](docs/costos.md) | Plantilla de estimación de costos |
| [docs/reto.md](docs/reto.md) | Reto opcional: eventos con EventBridge + SQS, o moderación con Bedrock |
