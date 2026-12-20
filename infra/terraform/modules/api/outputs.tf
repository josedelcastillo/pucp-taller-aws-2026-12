output "function_name" {
  description = "Nombre de la función Lambda."
  value       = aws_lambda_function.api.function_name
}

output "function_arn" {
  description = "ARN de la función Lambda."
  value       = aws_lambda_function.api.arn
}

output "api_url" {
  description = "URL base del HTTP API (sin barra final)."
  value       = aws_apigatewayv2_api.http.api_endpoint
}

output "log_group_name" {
  description = "Grupo de logs de la Lambda."
  value       = aws_cloudwatch_log_group.lambda.name
}

output "admin_key" {
  description = "Clave de moderador (header x-admin-key)."
  value       = random_password.admin_key.result
  sensitive   = true
}
