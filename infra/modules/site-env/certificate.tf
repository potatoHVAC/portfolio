# us-east-1: CloudFront accepts certificates from nowhere else. Per-environment
# rather than one multi-SAN certificate, so a validation failure in one
# environment cannot touch another.
locals {
  validation_options = {
    for option in try(aws_acm_certificate.site[0].domain_validation_options, []) :
    option.domain_name => option
  }
}

resource "aws_acm_certificate" "site" {
  provider = aws.us_east_1
  count    = local.custom_domain ? 1 : 0

  domain_name               = var.domain_name
  subject_alternative_names = var.subject_alternative_names
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

# Keyed by hostname: domain_validation_options is unknown until the certificate exists.
resource "aws_route53_record" "validation" {
  for_each = local.custom_domain ? toset(concat([var.domain_name], var.subject_alternative_names)) : toset([])

  zone_id = var.hosted_zone_id
  name    = local.validation_options[each.key].resource_record_name
  type    = local.validation_options[each.key].resource_record_type
  records = [local.validation_options[each.key].resource_record_value]
  ttl     = 60

  # A re-issued certificate reuses the validation name; without this, a replace
  # fails on a record that already exists.
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "site" {
  provider = aws.us_east_1
  count    = local.custom_domain ? 1 : 0

  certificate_arn         = aws_acm_certificate.site[0].arn
  validation_record_fqdns = [for record in aws_route53_record.validation : record.fqdn]
}
