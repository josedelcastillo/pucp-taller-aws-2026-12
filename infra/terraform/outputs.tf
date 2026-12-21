# Estos valores son los que se copian a las variables del repositorio en GitHub
# (ver README) y los que lee scripts/deploy-manual.sh.

output "cloudfront_domain" {
  description = "Dominio de CloudFront: la URL pública del sitio."
  value       = module.frontend.cloudfront_domain_name
}

output "api_url" {
  description = "URL base del API. Variable de GitHub: API_URL."
  value       = module.api.api_url
}

output "bucket_name" {
  description = "Bucket del frontend. Variable de GitHub: S3_BUCKET."
  value       = module.frontend.bucket_name
}

output "cloudfront_distribution_id" {
  description = "Id de la distribución. Variable de GitHub: CLOUDFRONT_DISTRIBUTION_ID."
  value       = module.frontend.distribution_id
}

output "lambda_function_name" {
  description = "Nombre de la función. Variable de GitHub: LAMBDA_FUNCTION_NAME."
  value       = module.api.function_name
}

output "github_role_arn" {
  description = "Rol que asume GitHub Actions. Variable de GitHub: AWS_ROLE_ARN."
  value       = module.cicd.role_arn
}

# Sensible: no se muestra en pantalla con `terraform output`.
# Para verla:  terraform output -raw admin_url
output "admin_url" {
  description = "URL del sitio en modo moderador. No la compartas ni la muestres en pantalla."
  value       = "https://${module.frontend.cloudfront_domain_name}/?admin=${module.api.admin_key}"
  sensitive   = true
}
