locals {
  base                   = "${var.resource_prefix}-${var.environment}"
  resource_group_name    = "${local.base}-rg"
  sql_server_name        = substr("${local.base}-sql", 0, 63)
  sql_database_name      = substr("${local.base}-db", 0, 128)
  application_queue_name = substr("${var.resource_prefix}-applications", 0, 63)
  discovery_queue_name   = substr("${var.resource_prefix}-discovery", 0, 63)
  dead_queue_name        = substr("${var.resource_prefix}-application-dead", 0, 63)
}

resource "azurerm_resource_group" "main" {
  name     = local.resource_group_name
  location = var.location
}

resource "azurerm_storage_account" "main" {
  name                      = var.storage_account_name
  resource_group_name       = azurerm_resource_group.main.name
  location                  = azurerm_resource_group.main.location
  account_tier              = "Standard"
  account_replication_type  = "LRS"
  min_tls_version           = "TLS1_2"
  queue_encryption_key_type = "Account"
  table_encryption_key_type = "Account"

  lifecycle {
    # Floci returns these Azure defaults but does not expose the corresponding
    # update fields. The resource is still created and tracked by Terraform.
    ignore_changes = [https_traffic_only_enabled, min_tls_version, public_network_access]
  }
}

resource "azapi_resource" "applications_queue" {
  type      = "Microsoft.Storage/storageAccounts/queueServices/queues@2022-09-01"
  name      = local.application_queue_name
  parent_id = "${azurerm_storage_account.main.id}/queueServices/default"
  body      = {}

  lifecycle {
    ignore_changes = [body]
  }
}

resource "azapi_resource" "discovery_queue" {
  type      = "Microsoft.Storage/storageAccounts/queueServices/queues@2022-09-01"
  name      = local.discovery_queue_name
  parent_id = "${azurerm_storage_account.main.id}/queueServices/default"
  body      = {}

  lifecycle {
    ignore_changes = [body]
  }
}

resource "azapi_resource" "dead_letter_queue" {
  type      = "Microsoft.Storage/storageAccounts/queueServices/queues@2022-09-01"
  name      = local.dead_queue_name
  parent_id = "${azurerm_storage_account.main.id}/queueServices/default"
  body      = {}

  lifecycle {
    ignore_changes = [body]
  }
}

resource "azapi_resource" "sql_server" {
  type      = "Microsoft.Sql/servers@2021-02-01-preview"
  parent_id = azurerm_resource_group.main.id
  name      = local.sql_server_name
  location  = azurerm_resource_group.main.location

  body = {
    properties = {
      administratorLogin         = var.sql_admin_login
      administratorLoginPassword = var.sql_admin_password
      minimalTlsVersion          = "1.2"
      publicNetworkAccess        = "Enabled"
      version                    = "12.0"
    }
  }

  lifecycle {
    ignore_changes = [body]
  }
}

resource "azapi_resource" "sql_database" {
  type      = "Microsoft.Sql/servers/databases@2021-02-01-preview"
  parent_id = azapi_resource.sql_server.id
  name      = local.sql_database_name
  location  = azurerm_resource_group.main.location

  body = {
    sku = {
      name     = "GP_S_Gen5_2"
      tier     = "GeneralPurpose"
      family   = "Gen5"
      capacity = 2
    }
    properties = {
      autoPauseDelay                   = 60
      minCapacity                      = 0.5
      maxSizeBytes                     = 32 * 1024 * 1024 * 1024
      useFreeLimit                     = true
      freeLimitExhaustionBehavior      = "AutoPause"
      requestedBackupStorageRedundancy = "Local"
      zoneRedundant                    = false
    }
  }

  # The free-offer properties are not present in the provider's embedded
  # schema even though Floci implements them in its ARM surface.
  schema_validation_enabled = false

  lifecycle {
    ignore_changes = [body, schema_validation_enabled]
  }
}
