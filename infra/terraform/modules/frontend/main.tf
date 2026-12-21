# Frontend estático: bucket S3 PRIVADO + CloudFront.
# Nadie entra al bucket directamente; solo CloudFront puede leerlo, usando
# Origin Access Control (OAC).

# --- Bucket ------------------------------------------------------------------

resource "aws_s3_bucket" "site" {
  bucket = var.bucket_name

  # Permite que `terraform destroy` borre el bucket aunque tenga archivos.
  # Cómodo para un taller; en producción déjalo en false.
  force_destroy = true
}

# Block Public Access: las cuatro protecciones activadas.
resource "aws_s3_bucket_public_access_block" "site" {
  bucket = aws_s3_bucket.site.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# --- CloudFront --------------------------------------------------------------

# OAC: CloudFront firma (SigV4) cada solicitud que hace al bucket.
resource "aws_cloudfront_origin_access_control" "site" {
  name                              = "${var.project}-frontend-oac"
  description                       = "Acceso de CloudFront al bucket del frontend"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# Política de caché administrada por AWS, recomendada para sitios estáticos en S3.
data "aws_cloudfront_cache_policy" "caching_optimized" {
  name = "Managed-CachingOptimized"
}

resource "aws_cloudfront_distribution" "site" {
  enabled             = true
  comment             = "${var.project} - frontend"
  default_root_object = "index.html"
  http_version        = "http2and3"

  # PriceClass_100: solo las ubicaciones más baratas (Norteamérica y Europa).
  price_class = "PriceClass_100"

  origin {
    origin_id                = "s3-frontend"
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  default_cache_behavior {
    target_origin_id       = "s3-frontend"
    viewer_protocol_policy = "redirect-to-https" # HTTPS obligatorio
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    cache_policy_id        = data.aws_cloudfront_cache_policy.caching_optimized.id
  }

  # SPA: si el archivo no existe, S3 responde 403 (bucket privado) o 404.
  # En ambos casos se devuelve index.html con código 200 y React decide qué mostrar.
  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 10
  }

  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 10
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  # Certificado por defecto de CloudFront (dominio *.cloudfront.net).
  # Con dominio propio se usaría un certificado de ACM.
  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

# --- Política del bucket -----------------------------------------------------

# Solo el servicio CloudFront puede leer objetos, y solo si la solicitud viene
# de ESTA distribución (condición AWS:SourceArn).
data "aws_iam_policy_document" "site" {
  statement {
    sid       = "AllowCloudFrontReadOnly"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.site.arn}/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.site.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "site" {
  bucket = aws_s3_bucket.site.id
  policy = data.aws_iam_policy_document.site.json

  depends_on = [aws_s3_bucket_public_access_block.site]
}
