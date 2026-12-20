variable "project" {
  description = "Prefijo para el nombre del presupuesto."
  type        = string
}

variable "limit_usd" {
  description = "Monto mensual en dólares."
  type        = number
}

variable "email" {
  description = "Correo que recibe las alertas."
  type        = string
}
