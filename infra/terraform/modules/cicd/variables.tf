variable "project" {
  description = "Prefijo para los nombres de los recursos."
  type        = string
}

variable "github_repository" {
  description = "Repositorio autorizado, en formato dueño/nombre."
  type        = string
}

variable "github_branch" {
  description = "Única rama desde la que se puede desplegar."
  type        = string
  default     = "main"
}

variable "existing_oidc_provider_arn" {
  description = "ARN de un proveedor OIDC de GitHub ya existente. null = crear uno nuevo."
  type        = string
  default     = null
}

variable "lambda_function_arn" {
  description = "ARN de la Lambda cuyo código actualiza el pipeline."
  type        = string
}

variable "frontend_bucket_arn" {
  description = "ARN del bucket donde el pipeline sube el frontend."
  type        = string
}

variable "cloudfront_distribution_arn" {
  description = "ARN de la distribución que el pipeline invalida."
  type        = string
}
