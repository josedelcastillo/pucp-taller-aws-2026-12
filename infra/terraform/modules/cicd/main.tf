# CI/CD sin access keys: GitHub Actions obtiene credenciales temporales con OIDC.
#
# ¿Cómo funciona? En cada ejecución, GitHub emite un token firmado que dice
# "soy el repositorio X, rama Y". AWS verifica la firma y, si el trust policy
# del rol lo permite, entrega credenciales que duran una hora. No hay ningún
# secreto guardado en GitHub que se pueda filtrar.

locals {
  create_oidc_provider = var.existing_oidc_provider_arn == null
  oidc_provider_arn    = local.create_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : var.existing_oidc_provider_arn
}

# Solo puede existir UN proveedor por URL en cada cuenta. Si ya tienes uno
# (de otro proyecto), pasa su ARN en `github_oidc_provider_arn` y este no se crea.
resource "aws_iam_openid_connect_provider" "github" {
  count = local.create_oidc_provider ? 1 : 0

  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

# Trust policy: QUIÉN puede asumir el rol.
data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [local.oidc_provider_arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    # La condición más importante: solo ESTE repositorio y solo la rama main.
    # Sin ella, cualquier repositorio de GitHub podría asumir el rol.
    # Se usa StringEquals (no StringLike) a propósito: sin comodines.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repository}:ref:refs/heads/${var.github_branch}"]
    }
  }
}

resource "aws_iam_role" "deploy" {
  name               = "${var.project}-github-deploy"
  description        = "Rol que asume GitHub Actions (OIDC) para desplegar la app"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

# Permisos: solo lo que hace el pipeline, y solo sobre los recursos del proyecto.
# Este rol NO puede crear ni borrar infraestructura.
data "aws_iam_policy_document" "deploy" {
  statement {
    sid = "ActualizarCodigoLambda"
    actions = [
      "lambda:UpdateFunctionCode",
      "lambda:GetFunction", # para esperar a que termine la actualización
    ]
    resources = [var.lambda_function_arn]
  }

  statement {
    sid       = "ListarBucketFrontend"
    actions   = ["s3:ListBucket"] # `s3 sync` compara lo local con lo que hay en el bucket
    resources = [var.frontend_bucket_arn]
  }

  statement {
    sid = "SubirYBorrarArchivosFrontend"
    actions = [
      "s3:PutObject",
      "s3:DeleteObject", # por el --delete de `s3 sync`
    ]
    resources = ["${var.frontend_bucket_arn}/*"]
  }

  statement {
    sid       = "InvalidarCacheCloudFront"
    actions   = ["cloudfront:CreateInvalidation"]
    resources = [var.cloudfront_distribution_arn]
  }
}

resource "aws_iam_role_policy" "deploy" {
  name   = "desplegar-app"
  role   = aws_iam_role.deploy.id
  policy = data.aws_iam_policy_document.deploy.json
}
