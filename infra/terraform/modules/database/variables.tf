variable "name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "subnet_ids" {
  type = list(string)
}

variable "allowed_security_group_id" {
  description = "DB 에 접속할 수 있는 보안그룹 (ECS 태스크)"
  type        = string
}

variable "database" {
  type    = string
  default = "turnover"
}

variable "username" {
  type    = string
  default = "turnover"
}

variable "instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "multi_az" {
  type    = bool
  default = false
}
