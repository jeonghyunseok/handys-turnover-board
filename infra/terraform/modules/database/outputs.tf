output "jdbc_url" {
  # 전송 구간 암호화. 서버 인증서 검증(verify-full)은 RDS CA 번들을 이미지에 넣은 뒤 적용
  value = "jdbc:postgresql://${aws_db_instance.this.endpoint}/${aws_db_instance.this.db_name}?sslmode=require"
}

output "username" {
  value = aws_db_instance.this.username
}

output "master_secret_arn" {
  value = aws_db_instance.this.master_user_secret[0].secret_arn
}
