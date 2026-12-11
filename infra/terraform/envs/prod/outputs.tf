output "api_url" {
  description = "Vercel 프로젝트의 API_BASE_URL 환경변수에 넣는다"
  value       = "https://${module.api.alb_dns_name}"
}

output "ecr_repository_url" {
  value = module.ecr.repository_url
}

output "ecs_cluster" {
  value = module.api.cluster_name
}

output "ecs_service" {
  value = module.api.service_name
}

output "api_token_secret" {
  description = "Vercel 의 API_TOKEN 과 PMS 동기화 스크립트의 TURNOVER_API_TOKEN 에 같은 값을 넣는다"
  value       = aws_secretsmanager_secret.api_token.name
}
