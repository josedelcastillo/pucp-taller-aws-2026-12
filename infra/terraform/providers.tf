terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "6.75.0" # versión fijada: todos los asistentes usan exactamente la misma
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.7"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.7"
    }
  }

  # ---------------------------------------------------------------------------
  # State: por defecto es LOCAL (archivo terraform.tfstate en esta carpeta).
  # Es lo más simple para un taller, pero el archivo vive solo en tu máquina:
  # si lo pierdes, Terraform "olvida" lo que creó.
  #
  # Para trabajo en equipo se guarda el state en S3. Pasos:
  #   1. Crea a mano un bucket (con versionado activado) solo para el state.
  #   2. Descomenta el bloque de abajo y pon el nombre de tu bucket.
  #   3. Ejecuta `terraform init -migrate-state`.
  #
  # backend "s3" {
  #   bucket       = "MI-BUCKET-DE-STATE"            # debe existir antes del init
  #   key          = "pucp-taller/terraform.tfstate" # ruta del archivo dentro del bucket
  #   region       = "us-east-1"
  #   encrypt      = true
  #   use_lockfile = true # bloqueo nativo en S3: evita dos `apply` al mismo tiempo
  # }
  # ---------------------------------------------------------------------------
}

provider "aws" {
  region = var.aws_region

  # Estos tags se aplican automáticamente a TODOS los recursos que los soportan.
  # Sirven para encontrar (y borrar) todo lo del taller, y para ver su costo.
  default_tags {
    tags = {
      Project     = var.project
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}
