variable "PUBLIC_ISSUER" {
  default = ""
}

variable "WEB_UPLOAD_ORIGIN" {
  default = ""
}

group "default" {
  targets = ["runtime"]
}

target "runtime" {
  matrix = {
    service = ["web", "api", "background", "processing-api", "media-job", "scanner"]
  }
  name = service
  context = "."
  dockerfile = "infra/docker/Dockerfile"
  target = service
  tags = ["elearn/${service}:t9"]
  args = {
    PUBLIC_ISSUER = PUBLIC_ISSUER
    WEB_UPLOAD_ORIGIN = WEB_UPLOAD_ORIGIN
  }
}
