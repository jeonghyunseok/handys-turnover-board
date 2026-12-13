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
