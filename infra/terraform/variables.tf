variable "aws_region" {
  description = "Región de AWS donde se crea todo."
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Prefijo para los nombres de los recursos y valor del tag Project."
  type        = string
  default     = "pucp-taller"
}

variable "environment" {
  description = "Nombre del ambiente (valor del tag Environment)."
  type        = string
  default     = "dev"
}

# --- Presupuesto -------------------------------------------------------------

variable "budget_email" {
  description = "Correo que recibe las alertas del presupuesto (al 80 % y al 100 %)."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.budget_email))
    error_message = "budget_email debe ser un correo válido, por ejemplo tu-nombre@ejemplo.com."
  }
}

variable "budget_limit_usd" {
  description = "Monto mensual del presupuesto, en dólares."
  type        = number
  default     = 5
}

# --- API ---------------------------------------------------------------------

# Throttling del API: protege la cuenta (y la billetera) si alguien abusa de una
# URL pública. Cálculo para la demo: 100 asistentes con polling cada 5 segundos
# son ~20 solicitudes por segundo; 50 deja margen para votos y preguntas.
variable "api_throttling_rate_limit" {
  description = "Solicitudes por segundo permitidas en promedio en todo el API."
  type        = number
  default     = 50
}

variable "api_throttling_burst_limit" {
  description = "Solicitudes simultáneas permitidas en un pico corto."
  type        = number
  default     = 100
}

# --- CI/CD -------------------------------------------------------------------

variable "github_repository" {
  description = "Repositorio de GitHub (dueño/nombre) autorizado a desplegar. Si hiciste un fork, pon el tuyo."
  type        = string
  default     = "josedelcastillo/pucp-taller-aws-2026-12"
}

variable "github_oidc_provider_arn" {
  description = <<-EOT
    ARN de un proveedor OIDC de GitHub que YA exista en la cuenta. Solo puede
    haber uno por cuenta: si ya tienes uno, pega aquí su ARN y se reutiliza.
    Déjalo en null para que Terraform lo cree.
  EOT
  type        = string
  default     = null
}
