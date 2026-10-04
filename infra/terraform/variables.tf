variable "resource_prefix" {
  type        = string
  description = "Short lower-case deployment prefix; all Azure names derive from this value."

  validation {
    condition     = can(regex("^[a-z](?:[a-z0-9-]{0,22}[a-z0-9])?$", var.resource_prefix)) && !strcontains(var.resource_prefix, "--")
    error_message = "resource_prefix must be 1-24 lower-case letters/digits/hyphens, start with a letter, end alphanumeric, and contain no consecutive hyphens."
  }
}

variable "application_name" {
  type        = string
  description = "Configured application display name passed to the optional worker."

  validation {
    condition     = length(trimspace(var.application_name)) > 0
    error_message = "application_name must not be empty."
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

variable "enable_worker" {
  type        = bool
  default     = false
  description = "Whether the operator has explicitly enabled the optional browser-worker capability."
}

variable "static_web_app_custom_domain" {
  type        = string
  default     = null
  nullable    = true
  description = "Optional SWA hostname. Production deployment supplies this through protected configuration."

  validation {
    condition     = var.static_web_app_custom_domain == null || can(regex("^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$", lower(var.static_web_app_custom_domain)))
    error_message = "static_web_app_custom_domain must be a lower-case DNS hostname."
  }
}

variable "worker_image" {
  type        = string
  default     = null
  nullable    = true
  description = "Provider-neutral OCI image for the optional browser worker."

  validation {
    condition     = !var.enable_worker || (var.worker_image != null && trimspace(var.worker_image) != "")
    error_message = "worker_image is required when enable_worker is true."
  }
}

variable "worker_registry_server" {
  type        = string
  default     = null
  nullable    = true
  description = "Optional OCI registry server for the worker image."

  validation {
    condition     = var.worker_registry_server == null || (var.worker_registry_username != null && var.worker_registry_password != null)
    error_message = "worker_registry_username and worker_registry_password are required with worker_registry_server."
  }
}

variable "worker_registry_username" {
  type        = string
  default     = null
  nullable    = true
  description = "Optional OCI registry username for the worker image."
}

variable "worker_registry_password" {
  type        = string
  default     = null
  nullable    = true
  sensitive   = true
  description = "Optional OCI registry password for the worker image; supplied only through deployment environment/state."
}

variable "worker_max_executions" {
  type    = number
  default = 1
}

variable "worker_polling_interval_seconds" {
  type    = number
  default = 30
}

variable "worker_replica_timeout_seconds" {
  type    = number
  default = 180
}

variable "worker_cpu" {
  type    = number
  default = 0.5
}

variable "worker_memory" {
  type    = string
  default = "1Gi"
}

variable "worker_queue_visibility_seconds" {
  type    = number
  default = 660
}

variable "worker_max_queue_attempts" {
  type    = number
  default = 4
}

variable "worker_retry_base_seconds" {
  type    = number
  default = 60
}

variable "worker_retry_max_seconds" {
  type    = number
  default = 1800
}
