variable "region" {
  type    = string
  default = "us-west-2"
}

variable "domain_name" {
  description = "Null serves on the distribution's cloudfront.net hostname."
  type        = string
  default     = "dev.speerd.co"
}

variable "zone_name" {
  description = "Hosted zone in the global state that holds domain_name. Required with domain_name."
  type        = string
  default     = "speerd.co"
}

variable "bootstrap_image_digest" {
  description = <<-DESC
    The image this environment is created from. CI moves the function off it on
    the next merge and ignore_changes keeps apply from moving it back, so this
    matters only at creation.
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

variable "auth_key" {
  description = "KeyValueStore key holding the expected Authorization header."
  type        = string
  default     = "dev-auth"
}
