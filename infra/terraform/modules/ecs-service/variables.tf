variable "name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "public_subnet_ids" {
  type = list(string)
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "image" {
  description = "ECR 이미지 (태그 포함). CI 가 푸시한 커밋 SHA 태그를 넣는다"
  type        = string
}

variable "container_port" {
  type    = number
  default = 8080
}

variable "cpu" {
  type    = number
  default = 512
}

variable "memory" {
  type    = number
  default = 1024
}

variable "desired_count" {
  type    = number
  default = 1
  validation {
    condition     = var.desired_count == 1
    error_message = "RiskMonitor 분산 락(ShedLock) 도입 전에는 1개만 운영한다."
  }
}

variable "db_jdbc_url" {
  type = string
}

variable "db_username" {
  type = string
}

variable "db_secret_arn" {
  type = string
}

variable "cors_allowed_origins" {
  type    = list(string)
  default = []
}

variable "certificate_arn" {
  description = "ACM 인증서. null 이면 HTTP 만 연다"
  type        = string
  default     = null
}
