mock_provider "azurerm" {}
mock_provider "azapi" {}
mock_provider "random" {}

variables {
  resource_prefix      = "testapp"
  application_name     = "Test application"
  location             = "centralindia"
  database_url         = "postgresql://test:test@database.example.test/app?sslmode=verify-full"
  application_settings = { APP_MODE = "production" }
}

run "outreach_without_browser_workers" {
  command = plan
  variables { enable_outreach = true }
  assert {
    condition     = length(azurerm_mssql_server.main) == 0 && length(azapi_resource.database) == 0
    error_message = "Fresh PostgreSQL deployments must not provision SQL Server."
  }
  assert {
    condition     = length(azurerm_container_app_job.worker) == 0 && length(azurerm_container_app_environment.jobs) == 0
    error_message = "Outreach must not provision the optional durable browser worker."
  }
  assert {
    condition     = length(azurerm_storage_account.main) == 1 && length(azurerm_storage_queue.outreach) == 1 && length(azurerm_storage_queue.outreach_dead_letter) == 1
    error_message = "Outreach needs its storage and queues even when browser workers are disabled."
  }
  assert {
    condition     = azapi_resource.runtime_settings.body.properties["DATABASE_URL"] == var.database_url
    error_message = "The API must receive the selected PostgreSQL connection string."
  }
}

run "reject_sqlserver_connection" {
  command = plan
  variables { database_url = "sqlserver://database.example.test/app" }
  expect_failures = [var.database_url]
}

run "worker_queue_settings_are_wired" {
  command = apply
  variables {
    enable_worker             = true
    application_portal_origin = "https://portal.example.test"
    worker_image  = "registry.example.test/worker:test"
  }
  override_resource {
    target = azurerm_storage_account.main[0]
    values = {
      id                        = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/test/providers/Microsoft.Storage/storageAccounts/teststorage"
      primary_connection_string = "test-storage-connection"
    }
  }
  override_resource {
    target = azurerm_container_app_environment.jobs[0]
    values = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/test/providers/Microsoft.App/managedEnvironments/test" }
  }
  override_resource {
    target = azurerm_static_web_app.web
    values = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/test/providers/Microsoft.Web/staticSites/test" }
  }
  assert {
    condition = (
      azapi_resource.runtime_settings.body.properties["APPLICATION_QUEUE_NAME"] == azurerm_storage_queue.applications[0].name &&
      azapi_resource.runtime_settings.body.properties["DISCOVERY_QUEUE_NAME"] == azurerm_storage_queue.discovery[0].name &&
      azapi_resource.runtime_settings.body.properties["APPLICATION_DEAD_LETTER_QUEUE_NAME"] == azurerm_storage_queue.application_dead_letter[0].name &&
      azapi_resource.runtime_settings.body.properties["AZURE_STORAGE_CONNECTION_STRING"] == azurerm_storage_account.main[0].primary_connection_string
    )
    error_message = "The API must receive the worker storage and queue settings when workers are enabled."
  }
}

run "require_verified_database_tls" {
  command = plan
  variables { database_url = "postgresql://test:test@database.example.test/app?sslmode=disable" }
  expect_failures = [var.database_url]
}
