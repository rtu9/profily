variable "provider_environment" {
  type        = string
  description = "AzureRM provider environment identifier for the ARM-compatible target."
  default     = "stack"
}

variable "metadata_host" {
  type        = string
  description = "Host and port serving the ARM metadata endpoint, without a URL scheme."
}

variable "arm_endpoint" {
  type        = string
  description = "The ARM-compatible endpoint used by the Floci Terraform harness."

  validation {
    condition     = can(regex("^https?://[^/]+$", var.arm_endpoint))
    error_message = "arm_endpoint must be an absolute HTTP or HTTPS origin."
  }
}

variable "subscription_id" {
  type        = string
  description = "Target subscription discovered from the ARM-compatible control plane."
}

variable "tenant_id" {
  type        = string
  description = "Target tenant discovered from the ARM-compatible control plane."
}

variable "client_id" {
  type        = string
  description = "Ephemeral provider client identity supplied by the validation runner."
}

variable "client_secret" {
  type        = string
  sensitive   = true
  description = "Ephemeral provider credential supplied by the validation runner."
}

variable "resource_prefix" {
  type        = string
  description = "Validation resource prefix supplied by the runner."

  validation {
    condition     = can(regex("^[a-z](?:[a-z0-9-]{0,22}[a-z0-9])?$", var.resource_prefix)) && !strcontains(var.resource_prefix, "--")
    error_message = "resource_prefix must be a lower-case resource slug without consecutive hyphens."
  }
}

variable "environment" {
  type        = string
  description = "Validation environment supplied by the runner."

  validation {
    condition     = can(regex("^[a-z](?:[a-z0-9-]{0,14}[a-z0-9])?$", var.environment)) && !strcontains(var.environment, "--")
    error_message = "environment must be a lower-case environment slug without consecutive hyphens."
  }
}

variable "location" {
  type        = string
  description = "Location value accepted by the ARM-compatible control plane."
}

variable "sql_admin_login" {
  type        = string
  description = "Managed SQL administrator login supplied by the runner."
}

variable "sql_admin_password" {
  type        = string
  sensitive   = true
  description = "Managed SQL administrator password supplied by the runner."
}

variable "storage_account_name" {
  type        = string
  description = "Storage account name supplied by the runner."

  validation {
    condition     = can(regex("^[a-z0-9]{3,24}$", var.storage_account_name))
    error_message = "storage_account_name must be 3-24 lower-case letters or digits."
  }
}
