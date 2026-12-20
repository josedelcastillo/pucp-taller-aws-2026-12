output "table_name" {
  description = "Nombre de la tabla."
  value       = aws_dynamodb_table.questions.name
}

output "table_arn" {
  description = "ARN de la tabla (para la política IAM de la Lambda)."
  value       = aws_dynamodb_table.questions.arn
}
