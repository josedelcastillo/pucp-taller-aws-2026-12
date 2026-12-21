# Backend: una Lambda detrás de API Gateway HTTP API.

data "aws_region" "current" {}

# --- Logs --------------------------------------------------------------------

# Si no se crea aquí, Lambda crea el grupo sola y los logs NUNCA se borran
# (y se paga por guardarlos). Con 7 días alcanza para un taller.
resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${var.function_name}"
  retention_in_days = var.log_retention_days
}

# --- Rol de la Lambda (mínimo privilegio) ------------------------------------

# Trust policy: QUIÉN puede asumir el rol. Solo el servicio Lambda.
data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "lambda" {
  name               = "${var.project}-${var.function_name}-role"
  description        = "Rol de ejecucion de la Lambda ${var.function_name}"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

# Permisos: QUÉ puede hacer la función. Nada de "dynamodb:*" ni "Resource: *"
# donde se puede evitar.
data "aws_iam_policy_document" "lambda" {
  # Solo las 4 operaciones que usa el código, y solo sobre ESTA tabla.
  statement {
    sid = "TablaQuestions"
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem",
      "dynamodb:Scan",
    ]
    resources = [var.table_arn]
  }

  # Escribir logs, solo en su propio grupo.
  statement {
    sid = "EscribirLogs"
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    resources = ["${aws_cloudwatch_log_group.lambda.arn}:*"]
  }

  # Enviar trazas a X-Ray. Estas acciones no admiten limitar el recurso,
  # por eso aquí sí va "*".
  statement {
    sid = "EnviarTrazasXRay"
    actions = [
      "xray:PutTraceSegments",
      "xray:PutTelemetryRecords",
    ]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "lambda" {
  name   = "permisos-minimos"
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda.json
}

# --- Clave de moderador ------------------------------------------------------

# Clave aleatoria para marcar preguntas como respondidas. Terraform la genera
# una vez y la guarda en el state (por eso el state NO se sube a git).
# Es un secreto compartido: suficiente para un taller, no para producción,
# donde se usaría Amazon Cognito. Para cambiarla:
#   terraform apply -replace=module.api.random_password.admin_key
resource "random_password" "admin_key" {
  length  = 24
  special = false # solo letras y números: va en una URL (?admin=...)
}

# --- Lambda ------------------------------------------------------------------

# Código "de relleno" para poder crear la función sin haber compilado el backend.
# El código real lo sube el pipeline (o scripts/deploy-manual.sh).
data "archive_file" "placeholder" {
  type        = "zip"
  output_path = "${path.module}/placeholder.zip"

  source {
    filename = "index.js"
    content  = <<-EOT
      exports.handler = async () => ({
        statusCode: 503,
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ message: "La infraestructura existe, pero falta desplegar el codigo del backend." }),
      });
    EOT
  }
}

resource "aws_lambda_function" "api" {
  function_name = var.function_name
  description   = "API de preguntas y votos del taller"
  role          = aws_iam_role.lambda.arn

  runtime       = var.runtime
  handler       = "index.handler" # archivo index.js, función exportada "handler"
  architectures = ["arm64"]       # Graviton: más barato que x86 para el mismo trabajo
  memory_size   = 256
  timeout       = 10

  filename         = data.archive_file.placeholder.output_path
  source_code_hash = data.archive_file.placeholder.output_base64sha256

  environment {
    variables = {
      TABLE_NAME              = var.table_name
      POWERTOOLS_SERVICE_NAME = var.function_name
      POWERTOOLS_LOG_LEVEL    = "INFO"
      ADMIN_KEY               = random_password.admin_key.result
    }
  }

  # X-Ray activo: cada invocación genera una traza.
  tracing_config {
    mode = "Active"
  }

  logging_config {
    log_format = "Text" # Powertools ya escribe cada línea como JSON
    log_group  = aws_cloudwatch_log_group.lambda.name
  }

  # Terraform administra la CONFIGURACIÓN de la función; el CÓDIGO lo despliega
  # el pipeline. Sin esto, cada `apply` volvería a subir el código de relleno.
  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }

  depends_on = [aws_iam_role_policy.lambda]
}

# --- API Gateway HTTP API ----------------------------------------------------

resource "aws_apigatewayv2_api" "http" {
  name          = "${var.project}-api"
  description   = "HTTP API de Preguntale al taller"
  protocol_type = "HTTP"

  # CORS lo responde API Gateway (incluido el preflight OPTIONS);
  # la Lambda no tiene que agregar headers.
  cors_configuration {
    allow_origins = var.cors_allowed_origins
    allow_methods = ["GET", "POST", "OPTIONS"]
    allow_headers = ["content-type", "x-admin-key"] # x-admin-key: clave de moderador
    max_age       = 3600                            # el navegador recuerda el permiso 1 hora
  }
}

resource "aws_apigatewayv2_integration" "lambda" {
  api_id                 = aws_apigatewayv2_api.http.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api.invoke_arn
  payload_format_version = "2.0"
}

# Las cuatro rutas apuntan a la misma Lambda; el router del código decide qué hacer.
# Cualquier otra ruta la rechaza API Gateway con 404 sin invocar (ni cobrar) la función.
resource "aws_apigatewayv2_route" "routes" {
  for_each = toset([
    "GET /questions",
    "POST /questions",
    "POST /questions/{id}/vote",
    "POST /questions/{id}/answered", # solo moderador
  ])

  api_id    = aws_apigatewayv2_api.http.id
  route_key = each.value
  target    = "integrations/${aws_apigatewayv2_integration.lambda.id}"
}

# Stage $default: la URL del API queda sin prefijo (/questions y no /prod/questions).
resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.http.id
  name        = "$default"
  auto_deploy = true

  # Throttling: por encima de estos límites API Gateway responde 429
  # sin invocar la Lambda. Es la protección de costos de una URL pública.
  default_route_settings {
    throttling_rate_limit  = var.throttling_rate_limit
    throttling_burst_limit = var.throttling_burst_limit
  }
}

# Permite que ESTE API (y ningún otro) invoque la función.
resource "aws_lambda_permission" "apigw" {
  statement_id  = "AllowInvokeFromHttpApi"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}
