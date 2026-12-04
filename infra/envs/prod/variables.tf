variable "region" {
  type    = string
  default = "us-west-2"
}

variable "domain_name" {
  description = "Apex hostname. www.<domain_name> is added as an alternative name."
  type        = string
  default     = "speerd.co"
}

variable "zone_name" {
  description = "Hosted zone in the global state that holds domain_name."
  type        = string
  default     = "speerd.co"
}

variable "bootstrap_image_digest" {
  description = <<-DESC
    The first digest promoted into prod/portfolio. Promotion moves the Lambda
    alias afterwards and ignore_changes keeps apply from moving it back.
  DESC
  type        = string
}

variable "memory_size" {
  description = "New accounts cap Lambda memory at 512 MB until AWS lifts the restriction."
  type        = number
  default     = 512
}

variable "secret_parameter_name" {
  type    = string
  default = "/portfolio/secret_key_base"
}
