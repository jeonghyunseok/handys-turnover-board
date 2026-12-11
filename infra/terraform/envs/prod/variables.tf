variable "region" {
  type    = string
  default = "ap-northeast-2"
}

variable "image_tag" {
  description = "배포할 백엔드 이미지 태그 (커밋 SHA)"
  type        = string
}

variable "cors_allowed_origins" {
  description = "프런트엔드는 Vercel 에서 /api 를 rewrite 하므로 보통 비워 둔다. 브라우저에서 직접 호출할 때만 지정"
  type        = list(string)
  default     = []
}

variable "certificate_arn" {
  description = "ALB HTTPS 인증서 (ACM). 필수"
  type        = string
}

variable "db_multi_az" {
  type    = bool
  default = false
}
