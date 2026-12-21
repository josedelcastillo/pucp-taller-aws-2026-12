variable "table_name" {
  description = "Nombre de la tabla. Debe coincidir con las diapositivas: questions."
  type        = string
  default     = "questions"
}

variable "topics" {
  description = "Temas para votar el próximo webinar (id => texto). Se crean con 0 votos."
  type        = map(string)
  default = {
    t_iot       = "IoT"
    t_bedrock   = "IA generativa con Bedrock"
    t_eventos   = "Eventos con SQS/EventBridge"
    t_fargate   = "Contenedores con Fargate"
    t_seguridad = "Seguridad en AWS"
  }
}
