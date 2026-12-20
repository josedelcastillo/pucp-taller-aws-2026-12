#!/usr/bin/env bash
#
# Despliega la aplicación con la AWS CLI: los mismos comandos del webinar.
# Pensado para AWS CloudShell, pero funciona en cualquier terminal con
# aws, node (22.12 o superior), npm y zip.
#
# Necesita estos valores. Los toma de variables de entorno y, si faltan,
# de `terraform output` (cuando la infraestructura se creó con Terraform):
#
#   LAMBDA_FUNCTION_NAME        nombre de la función       (ej. questions-api)
#   S3_BUCKET                   bucket del frontend
#   CLOUDFRONT_DISTRIBUTION_ID  id de la distribución      (ej. E1ABCDEF234567)
#   API_URL                     URL base del HTTP API
#
# Uso con Terraform:
#   ./scripts/deploy-manual.sh
#
# Uso sin Terraform (creaste todo por consola):
#   LAMBDA_FUNCTION_NAME=questions-api \
#   S3_BUCKET=mi-bucket \
#   CLOUDFRONT_DISTRIBUTION_ID=E1ABCDEF234567 \
#   API_URL=https://abc123.execute-api.us-east-1.amazonaws.com \
#   ./scripts/deploy-manual.sh

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TF_DIR="$REPO_ROOT/infra/terraform"

export AWS_REGION="${AWS_REGION:-us-east-1}"
export AWS_PAGER="" # que la CLI no abra un paginador

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

step() {
  echo
  echo "==> $*"
}

# Devuelve el valor de la variable de entorno; si está vacía, prueba con terraform output.
resolve() {
  local env_name="$1" tf_output="$2" value="${!1:-}"

  if [[ -z "$value" ]] && command -v terraform >/dev/null 2>&1; then
    value="$(terraform -chdir="$TF_DIR" output -raw "$tf_output" 2>/dev/null || true)"
  fi

  [[ -n "$value" ]] || fail "Falta $env_name. Defínela como variable de entorno:
       export $env_name=...
       (o crea la infraestructura con Terraform para leerla del output '$tf_output')."
  printf '%s' "$value"
}

# --- 0. Requisitos -----------------------------------------------------------

for cmd in aws node npm zip; do
  command -v "$cmd" >/dev/null 2>&1 || fail "No se encontró el comando '$cmd'. Instálalo y vuelve a intentar."
done

node -e 'const [M, m] = process.versions.node.split(".").map(Number); process.exit(M > 22 || (M === 22 && m >= 12) ? 0 : 1)' \
  || fail "Se necesita Node.js 22.12 o superior (tienes $(node --version))."

aws sts get-caller-identity --query Account --output text >/dev/null 2>&1 \
  || fail "La AWS CLI no tiene credenciales válidas. En CloudShell ya vienen listas; en tu máquina ejecuta 'aws configure' o 'aws sso login'."

LAMBDA_FUNCTION_NAME="$(resolve LAMBDA_FUNCTION_NAME lambda_function_name)"
S3_BUCKET="$(resolve S3_BUCKET bucket_name)"
CLOUDFRONT_DISTRIBUTION_ID="$(resolve CLOUDFRONT_DISTRIBUTION_ID cloudfront_distribution_id)"
API_URL="$(resolve API_URL api_url)"

echo "Región:        $AWS_REGION"
echo "Lambda:        $LAMBDA_FUNCTION_NAME"
echo "Bucket:        $S3_BUCKET"
echo "Distribución:  $CLOUDFRONT_DISTRIBUTION_ID"
echo "API:           $API_URL"

# --- 1. Backend: compilar y actualizar la Lambda ------------------------------

step "Backend: instalar dependencias y compilar (genera dist/index.js)"
cd "$REPO_ROOT/app/backend"
npm ci
npm run build

step "Backend: empaquetar en function.zip"
rm -f function.zip
(cd dist && zip -q -X ../function.zip index.js)

step "Backend: actualizar el código de la Lambda"
aws lambda update-function-code \
  --function-name "$LAMBDA_FUNCTION_NAME" \
  --zip-file fileb://function.zip \
  --query 'LastModified' --output text

aws lambda wait function-updated-v2 --function-name "$LAMBDA_FUNCTION_NAME"

# --- 2. Frontend: compilar y subir a S3 ---------------------------------------

step "Frontend: instalar dependencias y compilar (genera dist/)"
cd "$REPO_ROOT/app/frontend"
npm ci
VITE_API_URL="$API_URL" npm run build

step "Frontend: sincronizar dist/ con el bucket"
aws s3 sync dist "s3://$S3_BUCKET" --delete

# --- 3. CloudFront: invalidar la caché ----------------------------------------

step "CloudFront: invalidar la caché"
aws cloudfront create-invalidation \
  --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" \
  --paths "/*" \
  --query 'Invalidation.Id' --output text

DOMAIN="$(aws cloudfront get-distribution --id "$CLOUDFRONT_DISTRIBUTION_ID" --query 'Distribution.DomainName' --output text)"

step "Listo. Abre https://$DOMAIN (la invalidación tarda alrededor de un minuto)."
