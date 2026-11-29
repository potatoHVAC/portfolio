terraform {
  backend "s3" {
    bucket       = "speerd-portfolio-state"
    key          = "prod/terraform.tfstate"
    region       = "us-west-2"
    encrypt      = true
    use_lockfile = true
  }
}
