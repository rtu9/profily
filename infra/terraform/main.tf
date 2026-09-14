resource "random_string" "suffix" {
  length  = 6
  upper   = false
  special = false
}

resource "random_password" "sql" {
  length           = 32
  special          = true
  override_special = "!#$%*-_=+"
}

locals {
  normalized_prefix      = replace(trim(lower(var.resource_prefix), "-"), "/-+/", "-")
  normalized_environment = replace(trim(lower(var.environment), "-"), "/-+/", "-")
  base                    = "${local.normalized_prefix}-${local.normalized_environment}"
  short_base              = substr(local.base, 0, 27)
  compact_seed            = replace("${local.normalized_prefix}${local.normalized_environment}${random_string.suffix.result}", "/[^a-z0-9]/", "")

  resource_group_name   = "${local.base}-rg"
  web_name              = "${local.short_base}-web-${random_string.suffix.result}"
  sql_server_name       = substr("${local.base}-sql-${random_string.suffix.result}", 0, 63)
  sql_database_name     = substr("${local.base}-db", 0, 128)
  storage_name          = substr("${substr(local.compact_seed, 0, 22)}st", 0, 24)
  jobs_environment_name = substr("${local.base}-jobs", 0, 60)
  worker_job_name       = trimsuffix(substr("${local.short_base}-worker", 0, 31), "-")
  application_queue     = trimsuffix(substr("${local.normalized_prefix}-applications", 0, 63), "-")
  discovery_queue       = trimsuffix(substr("${local.normalized_prefix}-discovery", 0, 63), "-")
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

  lifecycle {
    ignore_changes = [repository_branch, repository_url]
  }
}

resource "azurerm_storage_account" "main" {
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
  name                 = local.application_queue
  storage_account_name = azurerm_storage_account.main.name
}

resource "azurerm_storage_queue" "discovery" {
  name                 = local.discovery_queue
  storage_account_name = azurerm_storage_account.main.name
}

resource "azurerm_storage_queue" "application_dead_letter" {
  name                 = local.application_dead_letter_queue
  storage_account_name = azurerm_storage_account.main.name
}

resource "azurerm_mssql_server" "main" {
  name                          = local.sql_server_name
  resource_group_name           = azurerm_resource_group.main.name
  location                      = azurerm_resource_group.main.location
  version                       = "12.0"
  administrator_login           = var.sql_admin_login
  administrator_login_password  = random_password.sql.result
  minimum_tls_version           = "1.2"
  public_network_access_enabled = true
  tags                          = local.common_tags
}

# The current azurerm database resource does not expose all free-offer controls.
# AzAPI is used deliberately so free-limit exhaustion auto-pauses instead of
# silently converting the database to billable overage.
resource "azapi_resource" "database" {
  type      = "Microsoft.Sql/servers/databases@2025-01-01"
  name      = local.sql_database_name
  parent_id = azurerm_mssql_server.main.id
  location  = azurerm_resource_group.main.location

  body = {
    sku = {
      name     = "GP_S_Gen5_2"
      tier     = "GeneralPurpose"
      family   = "Gen5"
      capacity = 2
    }
    properties = {
      autoPauseDelay                    = var.sql_auto_pause_minutes
      minCapacity                       = var.sql_min_capacity
      maxSizeBytes                      = var.sql_max_size_gb * 1024 * 1024 * 1024
      useFreeLimit                      = true
      freeLimitExhaustionBehavior       = "AutoPause"
      requestedBackupStorageRedundancy  = "Local"
      zoneRedundant                     = false
    }
  }
}

# Managed Static Web Apps API egress does not have one stable source IP. This
# low-ops Azure-services rule is the initial connectivity path. Tighten it when
# a later hosting/network tier supports private connectivity without breaking
# the project's cost ceiling.
resource "azurerm_mssql_firewall_rule" "azure_services" {
  name             = "AllowAzureServices"
  server_id        = azurerm_mssql_server.main.id
  start_ip_address = "0.0.0.0"
  end_ip_address   = "0.0.0.0"
}

resource "azurerm_container_app_environment" "jobs" {
  name                = local.jobs_environment_name
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  tags                = local.common_tags
}
