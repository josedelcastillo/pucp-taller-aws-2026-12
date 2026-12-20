output "role_arn" {
  description = "ARN del rol que asume GitHub Actions."
  value       = aws_iam_role.deploy.arn
}

output "oidc_provider_arn" {
  description = "ARN del proveedor OIDC usado (creado aquí o reutilizado)."
  value       = local.oidc_provider_arn
}
