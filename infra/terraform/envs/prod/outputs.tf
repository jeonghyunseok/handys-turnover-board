output "api_url" {
  description = "Vercel 프로젝트의 API_BASE_URL 환경변수에 넣는다"
  value       = "http://${module.api.alb_dns_name}"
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
