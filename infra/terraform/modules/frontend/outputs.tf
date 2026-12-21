output "bucket_name" {
  description = "Nombre del bucket del frontend."
  value       = aws_s3_bucket.site.id
}

output "bucket_arn" {
  description = "ARN del bucket del frontend."
  value       = aws_s3_bucket.site.arn
}

output "distribution_id" {
  description = "Id de la distribución de CloudFront."
  value       = aws_cloudfront_distribution.site.id
}

output "distribution_arn" {
  description = "ARN de la distribución de CloudFront."
  value       = aws_cloudfront_distribution.site.arn
}

output "cloudfront_domain_name" {
  description = "Dominio público de CloudFront (algo como d123abc.cloudfront.net)."
  value       = aws_cloudfront_distribution.site.domain_name
}
