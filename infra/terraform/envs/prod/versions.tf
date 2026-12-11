terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }

  # 실제 운영 시 원격 상태 사용
  # backend "s3" {
  #   bucket       = "<state-bucket>"
  #   key          = "turnover/prod.tfstate"
  #   region       = "ap-northeast-2"
  #   use_lockfile = true
  # }
}

provider "aws" {
  region = var.region
  default_tags {
    tags = {
      Project   = "turnover-board"
      Env       = "prod"
      ManagedBy = "terraform"
    }
  }
}
