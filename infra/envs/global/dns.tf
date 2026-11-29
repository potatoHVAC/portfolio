locals {
  # ACM chooses among four Amazon CA identifiers at issuance time and does not
  # say which in advance. A CAA record omitting the one it picks fails
  # validation, so all four are listed; every one of them is Amazon, so
  # issuance stays pinned to Amazon either way.
  acm_issuers = [
    "amazon.com",
    "amazontrust.com",
    "awstrust.com",
    "amazonaws.com",
  ]
}

resource "aws_route53_zone" "public" {
  for_each = var.public_domains

  name = each.key
}

# With no issuewild record, RFC 8659 applies these same identifiers to wildcards.
resource "aws_route53_record" "caa" {
  for_each = var.public_domains

  zone_id = aws_route53_zone.public[each.key].zone_id
  name    = each.key
  type    = "CAA"
  ttl     = 300

  records = [for issuer in local.acm_issuers : "0 issue \"${issuer}\""]
}
