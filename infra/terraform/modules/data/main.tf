# Tabla única para preguntas y temas. Solo se declara la clave (id):
# DynamoDB no tiene esquema, los demás atributos los pone la aplicación.

resource "aws_dynamodb_table" "questions" {
  name     = var.table_name
  hash_key = "id" # partition key

  # On-demand: se paga por cada lectura y escritura. Sin tráfico, el costo es
  # prácticamente cero y no hay que calcular capacidad.
  billing_mode = "PAY_PER_REQUEST"

  attribute {
    name = "id"
    type = "S" # String
  }

  # Point-in-time recovery (backups continuos de los últimos 35 días) está
  # DESACTIVADO para ahorrar: se cobra por GB al mes y los datos de la demo
  # no importan. En producción actívalo: es lo que te salva de un borrado accidental.
  point_in_time_recovery {
    enabled = false
  }
}

# Temas iniciales ("seed"). Solo los temas se crean aquí; las preguntas las crea el API.
resource "aws_dynamodb_table_item" "topic" {
  for_each = var.topics

  table_name = aws_dynamodb_table.questions.name
  hash_key   = aws_dynamodb_table.questions.hash_key

  # Formato JSON de DynamoDB: cada valor indica su tipo (S = string, N = número).
  item = jsonencode({
    id        = { S = each.key }
    kind      = { S = "topic" }
    text      = { S = each.value }
    author    = { S = "taller" }
    votes     = { N = "0" }
    createdAt = { S = "2026-12-01T00:00:00.000Z" }
  })

  # Sin esto, cada `terraform apply` volvería a escribir el ítem con votes = 0
  # y borraría los votos de los asistentes. Terraform crea el ítem una vez
  # y después ignora sus cambios.
  lifecycle {
    ignore_changes = [item]
  }
}
