# Arquitectura completa de «Pregúntale al taller».
# Cada módulo es una pieza que se construye a mano en el webinar:
#
#   budget   -> alerta de costos (lo primero que se crea, siempre)
#   data     -> tabla DynamoDB + temas iniciales
#   frontend -> bucket S3 privado + CloudFront con OAC
#   api      -> Lambda + API Gateway HTTP API
#   cicd     -> rol que GitHub Actions asume por OIDC (sin access keys)

data "aws_caller_identity" "current" {}

module "budget" {
  source = "./modules/budget"

  project   = var.project
  limit_usd = var.budget_limit_usd
  email     = var.budget_email
}

module "data" {
  source = "./modules/data"
}

module "frontend" {
  source = "./modules/frontend"

  # Los nombres de bucket son únicos en TODO AWS: se agrega el id de la cuenta.
  bucket_name = "${var.project}-frontend-${data.aws_caller_identity.current.account_id}"
  project     = var.project
}

module "api" {
  source = "./modules/api"

  project    = var.project
  table_name = module.data.table_name
  table_arn  = module.data.table_arn

  # Solo estos orígenes pueden llamar al API desde un navegador (CORS).
  cors_allowed_origins = [
    "https://${module.frontend.cloudfront_domain_name}",
    "http://localhost:5173", # `npm run dev` del frontend
  ]

  throttling_rate_limit  = var.api_throttling_rate_limit
  throttling_burst_limit = var.api_throttling_burst_limit
}

module "cicd" {
  source = "./modules/cicd"

  project                    = var.project
  github_repository          = var.github_repository
  existing_oidc_provider_arn = var.github_oidc_provider_arn

  lambda_function_arn         = module.api.function_arn
  frontend_bucket_arn         = module.frontend.bucket_arn
  cloudfront_distribution_arn = module.frontend.distribution_arn
}
