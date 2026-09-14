variable "resource_prefix" {
  type        = string
  description = "Short lower-case deployment prefix; all Azure names derive from this value."

  validation {
    condition     = can(regex("^[a-z](?:[a-z0-9-]{0,22}[a-z0-9])?$", var.resource_prefix)) && !strcontains(var.resource_prefix, "--")
    error_message = "resource_prefix must be 1-24 lower-case letters/digits/hyphens, start with a letter, end alphanumeric, and contain no consecutive hyphens."
  }
}

variable "environment" {
  type        = string
  default     = "production"
  description = "Deployment environment name."

  validation {
    condition     = can(regex("^[a-z](?:[a-z0-9-]{0,14}[a-z0-9])?$", var.environment)) && !strcontains(var.environment, "--")
    error_message = "environment must be a 1-16 lower-case slug, start with a letter, end alphanumeric, and contain no consecutive hyphens."
  }
}

variable "location" {
  type        = string
  description = "Azure region selected by the operator; no project-specific region is embedded in IaC."
}

variable "sql_admin_login" {
  type        = string
  description = "Azure SQL administrator login supplied by deployment configuration."

  validation {
    condition     = can(regex("^[A-Za-z][A-Za-z0-9_-]{0,62}$", var.sql_admin_login))
    error_message = "sql_admin_login must start with a letter and contain only letters, digits, underscore or hyphen."
  }
}

variable "sql_auto_pause_minutes" {
  type    = number
  default = 60
}

variable "sql_min_capacity" {
  type    = number
  default = 0.5
}

variable "sql_max_size_gb" {
  type    = number
  default = 32

  validation {
    condition     = var.sql_max_size_gb > 0 && var.sql_max_size_gb <= 32
    error_message = "sql_max_size_gb must remain at or below the current 32 GB free-offer ceiling."
  }
}

variable "tags" {
  type    = map(string)
  default = {}
}
