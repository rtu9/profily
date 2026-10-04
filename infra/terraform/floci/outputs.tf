output "resource_group_name" {
  value = azurerm_resource_group.main.name
}

output "storage_account_name" {
  value = azurerm_storage_account.main.name
}

output "storage_connection_string" {
  value     = azurerm_storage_account.main.primary_connection_string
  sensitive = true
}

output "application_queue_name" {
  value = azapi_resource.applications_queue.name
}

output "discovery_queue_name" {
  value = azapi_resource.discovery_queue.name
}

output "application_dead_letter_queue_name" {
  value = azapi_resource.dead_letter_queue.name
}

output "sql_server_name" {
  value = azapi_resource.sql_server.name
}

output "sql_database_name" {
  value = azapi_resource.sql_database.name
}
