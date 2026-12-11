locals {
  name = "turnover-prod"
}

module "network" {
  source = "../../modules/network"
  name   = local.name
}

module "ecr" {
  source = "../../modules/ecr"
  name   = "turnover-api"
}

module "database" {
  source                    = "../../modules/database"
  name                      = local.name
  vpc_id                    = module.network.vpc_id
  subnet_ids                = module.network.private_subnet_ids
  allowed_security_group_id = module.api.task_security_group_id
  multi_az                  = var.db_multi_az
}

# 프런트 서버(BFF)·PMS 동기화와 백엔드가 공유하는 서비스 토큰.
# 값은 Terraform 에 두지 않는다 (tfstate 에 평문으로 남기 때문). 생성 후 CLI 로 넣는다:
#   aws secretsmanager put-secret-value --secret-id turnover-prod/api-token --secret-string "$(openssl rand -hex 32)"
resource "aws_secretsmanager_secret" "api_token" {
  name                    = "${local.name}/api-token"
  description             = "turnover API service token (BFF, PMS sync)"
  recovery_window_in_days = 7
}

module "api" {
  source               = "../../modules/ecs-service"
  name                 = local.name
  vpc_id               = module.network.vpc_id
  vpc_cidr             = module.network.vpc_cidr
  public_subnet_ids    = module.network.public_subnet_ids
  private_subnet_ids   = module.network.private_subnet_ids
  image                = "${module.ecr.repository_url}:${var.image_tag}"
  db_jdbc_url          = module.database.jdbc_url
  db_username          = module.database.username
  db_secret_arn        = module.database.master_secret_arn
  cors_allowed_origins = var.cors_allowed_origins
  certificate_arn      = var.certificate_arn
  api_token_secret_arn = aws_secretsmanager_secret.api_token.arn
}
