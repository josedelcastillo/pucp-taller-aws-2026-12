variable "project" {
  description = "Prefijo para los nombres de los recursos."
  type        = string
}

variable "function_name" {
  description = "Nombre de la Lambda. Debe coincidir con las diapositivas: questions-api."
  type        = string
  default     = "questions-api"
}

variable "runtime" {
  description = "Runtime de la Lambda: el Node.js LTS más reciente que soporta Lambda."
  type        = string
  default     = "nodejs26.x"
}

variable "table_name" {
  description = "Nombre de la tabla DynamoDB (llega a la Lambda como TABLE_NAME)."
  type        = string
}

variable "table_arn" {
  description = "ARN de la tabla DynamoDB (para limitar los permisos a esa tabla)."
  type        = string
}

variable "cors_allowed_origins" {
  description = "Orígenes que pueden llamar al API desde un navegador."
  type        = list(string)
}

variable "throttling_rate_limit" {
  description = "Solicitudes por segundo permitidas en promedio."
  type        = number
}

variable "throttling_burst_limit" {
  description = "Solicitudes permitidas en un pico corto."
  type        = number
}

variable "log_retention_days" {
  description = "Días que se conservan los logs en CloudWatch."
  type        = number
  default     = 7
}
