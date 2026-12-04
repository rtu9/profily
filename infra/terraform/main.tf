resource "random_string" "suffix" {
  length  = 6
  upper   = false
  special = false
}

resource "random_password" "sql" {
  count            = var.retain_legacy_sql ? 1 : 0
  length           = 32
  special          = true
  override_special = "!#$%*-_=+"
}

locals {
  normalized_prefix      = replace(trim(lower(var.resource_prefix), "-"), "/-+/", "-")
  normalized_environment = replace(trim(lower(var.environment), "-"), "/-+/", "-")
  base                   = "${local.normalized_prefix}-${local.normalized_environment}"
  short_base             = substr(local.base, 0, 27)
  compact_seed           = replace("${local.normalized_prefix}${local.normalized_environment}${random_string.suffix.result}", "/[^a-z0-9]/", "")

  resource_group_name           = coalesce(var.resource_group_name, "${local.base}-rg")
  web_name                      = coalesce(var.static_web_app_name, "${local.short_base}-web-${random_string.suffix.result}")
  sql_server_name               = substr("${local.base}-sql-${random_string.suffix.result}", 0, 63)
  sql_database_name             = substr("${local.base}-db", 0, 128)
  storage_name                  = substr("${substr(local.compact_seed, 0, 22)}st", 0, 24)
  jobs_environment_name         = substr("${local.base}-jobs", 0, 60)
  worker_job_name               = trimsuffix(substr("${local.short_base}-worker", 0, 31), "-")
  application_queue             = trimsuffix(substr("${local.normalized_prefix}-applications", 0, 63), "-")
  discovery_queue               = trimsuffix(substr("${local.normalized_prefix}-discovery", 0, 63), "-")
  application_dead_letter_queue = trimsuffix(substr("${local.normalized_prefix}-application-dead", 0, 63), "-")

  common_tags = merge(var.tags, {
    environment = local.normalized_environment
    managed_by  = "terraform"
  })
}

resource "azurerm_resource_group" "main" {
  name     = local.resource_group_name
  location = var.location
  tags     = local.common_tags
}

resource "azurerm_static_web_app" "web" {
  name                         = local.web_name
  resource_group_name          = azurerm_resource_group.main.name
  location                     = azurerm_resource_group.main.location
  sku_tier                     = "Free"
  sku_size                     = "Free"
  preview_environments_enabled = false
  tags                         = local.common_tags
  # appsettings are managed by the child config resource below, after the hostname exists.
  lifecycle { ignore_changes = [app_settings] }
}

resource "azurerm_static_web_app_custom_domain" "custom" {
  count             = var.static_web_app_custom_domain == null ? 0 : 1
  static_web_app_id = azurerm_static_web_app.web.id
  domain_name       = var.static_web_app_custom_domain
  validation_type   = "dns-txt-token"
}

resource "azurerm_storage_account" "main" {
  count                     = (var.enable_worker || var.enable_outreach) ? 1 : 0
  name                      = local.storage_name
  resource_group_name       = azurerm_resource_group.main.name
  location                  = azurerm_resource_group.main.location
  account_tier              = "Standard"
  account_replication_type  = "LRS"
  min_tls_version           = "TLS1_2"
  shared_access_key_enabled = true
  tags                      = local.common_tags
}

resource "azurerm_storage_queue" "applications" {
  count              = var.enable_worker ? 1 : 0
  name               = local.application_queue
  storage_account_id = azurerm_storage_account.main[0].id
}

resource "azurerm_storage_queue" "discovery" {
  count              = var.enable_worker ? 1 : 0
  name               = local.discovery_queue
  storage_account_id = azurerm_storage_account.main[0].id
}

resource "azurerm_storage_queue" "application_dead_letter" {
  count              = var.enable_worker ? 1 : 0
  name               = local.application_dead_letter_queue
  storage_account_id = azurerm_storage_account.main[0].id
}

resource "azurerm_mssql_server" "main" {
  count = var.retain_legacy_sql ? 1 : 0
  lifecycle { prevent_destroy = true }
  name                          = local.sql_server_name
  resource_group_name           = azurerm_resource_group.main.name
  location                      = azurerm_resource_group.main.location
  version                       = "12.0"
  administrator_login           = var.sql_admin_login
  administrator_login_password  = random_password.sql[0].result
  minimum_tls_version           = "1.2"
  public_network_access_enabled = true
  tags                          = local.common_tags
}

# The current azurerm database resource does not expose all free-offer controls.
# AzAPI is used deliberately so free-limit exhaustion auto-pauses instead of
# silently converting the database to billable overage.
resource "azapi_resource" "database" {
  count = var.retain_legacy_sql ? 1 : 0
  lifecycle { prevent_destroy = true }
  type      = "Microsoft.Sql/servers/databases@2025-01-01"
  name      = local.sql_database_name
  parent_id = azurerm_mssql_server.main[0].id
  location  = azurerm_resource_group.main.location

  body = {
    sku = {
      name     = "GP_S_Gen5_2"
      tier     = "GeneralPurpose"
      family   = "Gen5"
      capacity = 2
    }
    properties = {
      autoPauseDelay                   = var.sql_auto_pause_minutes
      minCapacity                      = var.sql_min_capacity
      maxSizeBytes                     = var.sql_max_size_gb * 1024 * 1024 * 1024
      useFreeLimit                     = true
      freeLimitExhaustionBehavior      = "AutoPause"
      requestedBackupStorageRedundancy = "Local"
      zoneRedundant                    = false
    }
  }
}

# Managed Static Web Apps API egress does not have one stable source IP. This
# low-ops Azure-services rule is the initial connectivity path. Tighten it when
# a later hosting/network tier supports private connectivity without breaking
# the project's cost ceiling.
resource "azurerm_mssql_firewall_rule" "azure_services" {
  count = var.retain_legacy_sql ? 1 : 0
  lifecycle { prevent_destroy = true }
  name             = "AllowAzureServices"
  server_id        = azurerm_mssql_server.main[0].id
  start_ip_address = "0.0.0.0"
  end_ip_address   = "0.0.0.0"
}

resource "azurerm_container_app_environment" "jobs" {
  count               = var.enable_worker ? 1 : 0
  name                = local.jobs_environment_name
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  tags                = local.common_tags
}

resource "azurerm_container_app_job" "worker" {
  count                        = var.enable_worker ? 1 : 0
  name                         = local.worker_job_name
  location                     = azurerm_resource_group.main.location
  resource_group_name          = azurerm_resource_group.main.name
  container_app_environment_id = azurerm_container_app_environment.jobs[0].id
  replica_timeout_in_seconds   = var.worker_replica_timeout_seconds
  replica_retry_limit          = 0
  tags                         = local.common_tags

  lifecycle {
    precondition {
      condition     = var.application_portal_origin != null
      error_message = "An approved HTTPS portal origin is required when enabling the application worker."
    }
  }

  secret {
    name  = "storage-connection"
    value = azurerm_storage_account.main[0].primary_connection_string
  }

  secret {
    name  = "database-url"
    value = var.database_url
  }

  dynamic "secret" {
    for_each = var.worker_registry_server == null ? toset([]) : toset(["worker"])
    content {
      name  = "registry-password"
      value = var.worker_registry_password
    }
  }

  dynamic "registry" {
    for_each = var.worker_registry_server == null ? toset([]) : toset(["worker"])
    content {
      server               = var.worker_registry_server
      username             = var.worker_registry_username
      password_secret_name = "registry-password"
    }
  }

  event_trigger_config {
    parallelism              = 1
    replica_completion_count = 1

    scale {
      min_executions              = 0
      max_executions              = var.worker_max_executions
      polling_interval_in_seconds = var.worker_polling_interval_seconds

      rules {
        name             = "application-queue"
        custom_rule_type = "azure-queue"
        metadata = {
          accountName = azurerm_storage_account.main[0].name
          queueName   = local.application_queue
          queueLength = "1"
          cloud       = "AzurePublicCloud"
        }
        authentication {
          secret_name       = "storage-connection"
          trigger_parameter = "connection"
        }
      }
    }
  }

  template {
    container {
      name   = local.worker_job_name
      image  = var.worker_image
      cpu    = var.worker_cpu
      memory = var.worker_memory

      env {
        name  = "APP_MODE"
        value = "production"
      }
      env {
        name  = "APP_NAME"
        value = var.application_name
      }
      env {
        name  = "APP_SLUG"
        value = var.resource_prefix
      }
      env {
        name  = "RESOURCE_PREFIX"
        value = var.resource_prefix
      }
      env {
        name        = "DATABASE_URL"
        secret_name = "database-url"
      }
      env {
        name        = "AZURE_STORAGE_CONNECTION_STRING"
        secret_name = "storage-connection"
      }
      env {
        name  = "APPLICATION_QUEUE_NAME"
        value = local.application_queue
      }
      env {
        name  = "APPLICATION_DEAD_LETTER_QUEUE_NAME"
        value = local.application_dead_letter_queue
      }
      env {
        name  = "WORKER_QUEUE_VISIBILITY_SECONDS"
        value = tostring(var.worker_queue_visibility_seconds)
      }
      env {
        name  = "WORKER_MAX_QUEUE_ATTEMPTS"
        value = tostring(var.worker_max_queue_attempts)
      }
      env {
        name  = "WORKER_RETRY_BASE_SECONDS"
        value = tostring(var.worker_retry_base_seconds)
      }
      env {
        name  = "WORKER_RETRY_MAX_SECONDS"
        value = tostring(var.worker_retry_max_seconds)
      }
      env {
        name  = "CAPTCHA_SUPPORT_ENABLED"
        value = "false"
      }
      env {
        name  = "APPLICATION_PORTAL_ORIGIN"
        value = var.application_portal_origin
      }
    }
  }
}

# Preserve existing resource addresses when opting in to retain legacy SQL.
moved {
  from = random_password.sql
  to   = random_password.sql[0]
}
moved {
  from = azurerm_mssql_server.main
  to   = azurerm_mssql_server.main[0]
}
moved {
  from = azapi_resource.database
  to   = azapi_resource.database[0]
}
moved {
  from = azurerm_mssql_firewall_rule.azure_services
  to   = azurerm_mssql_firewall_rule.azure_services[0]
}

resource "azurerm_storage_queue" "outreach" {
  count              = var.enable_outreach ? 1 : 0
  name               = trimsuffix(substr("${local.normalized_prefix}-outreach", 0, 63), "-")
  storage_account_id = azurerm_storage_account.main[0].id
}
resource "azurerm_storage_queue" "outreach_dead_letter" {
  count              = var.enable_outreach ? 1 : 0
  name               = trimsuffix(substr("${local.normalized_prefix}-outreach-dead", 0, 63), "-")
  storage_account_id = azurerm_storage_account.main[0].id
}

locals {
  application_origin = "https://${coalesce(var.static_web_app_custom_domain, azurerm_static_web_app.web.default_host_name)}"
}
resource "azapi_resource" "runtime_settings" {
  type      = "Microsoft.Web/staticSites/config@2023-12-01"
  name      = "appsettings"
  parent_id = azurerm_static_web_app.web.id
  body = {
    properties = merge(var.application_settings, {
      DATABASE_URL         = var.database_url
      APP_ORIGIN           = local.application_origin
      BETTER_AUTH_URL      = local.application_origin
      GOOGLE_REDIRECT_URI  = "${local.application_origin}/api/auth/callback/google"
      CORS_ALLOWED_ORIGINS = lookup(var.application_settings, "CORS_ALLOWED_ORIGINS", local.application_origin)
      }, var.enable_worker ? {
      AZURE_STORAGE_CONNECTION_STRING    = azurerm_storage_account.main[0].primary_connection_string
      APPLICATION_QUEUE_NAME             = azurerm_storage_queue.applications[0].name
      DISCOVERY_QUEUE_NAME               = azurerm_storage_queue.discovery[0].name
      APPLICATION_DEAD_LETTER_QUEUE_NAME = azurerm_storage_queue.application_dead_letter[0].name
      } : {}, var.enable_outreach ? {
      AZURE_STORAGE_CONNECTION_STRING = azurerm_storage_account.main[0].primary_connection_string
      OUTREACH_QUEUE_NAME             = azurerm_storage_queue.outreach[0].name
      OUTREACH_DEAD_LETTER_QUEUE_NAME = azurerm_storage_queue.outreach_dead_letter[0].name
    } : {})
  }
}
