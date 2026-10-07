output "resource_group_name" {
  value = azurerm_resource_group.main.name
}

output "static_web_app_name" {
  value = azurerm_static_web_app.web.name
}

output "static_web_app_hostname" {
  value = azurerm_static_web_app.web.default_host_name
}

output "static_web_app_id" {
  value = azurerm_static_web_app.web.id
}

output "static_web_app_custom_domain_validation_token" {
  value     = var.static_web_app_custom_domain == null ? null : azurerm_static_web_app_custom_domain.custom[0].validation_token
  sensitive = true
}

output "container_app_environment_name" {
  value = var.enable_worker ? azurerm_container_app_environment.jobs[0].name : null
}

output "worker_job_name" {
  value = var.enable_worker ? local.worker_job_name : null
}

output "storage_account_name" {
  value = var.enable_worker ? azurerm_storage_account.main[0].name : null
}

output "application_queue_name" {
  value = var.enable_worker ? azurerm_storage_queue.applications[0].name : null
}

output "discovery_queue_name" {
  value = var.enable_worker ? azurerm_storage_queue.discovery[0].name : null
}

output "application_dead_letter_queue_name" {
  value = var.enable_worker ? azurerm_storage_queue.application_dead_letter[0].name : null
}

output "sql_server_name" {
  value = azurerm_mssql_server.main.name
}

output "sql_server_fqdn" {
  value = azurerm_mssql_server.main.fully_qualified_domain_name
}

output "sql_database_name" {
  value = azapi_resource.database.name
}

output "sql_admin_login" {
  value = azurerm_mssql_server.main.administrator_login
}

output "sql_admin_password" {
  value     = random_password.sql.result
  sensitive = true
}

output "storage_connection_string" {
  value     = var.enable_worker ? azurerm_storage_account.main[0].primary_connection_string : null
  sensitive = true
}

output "database_url" {
  value     = "sqlserver://${azurerm_mssql_server.main.fully_qualified_domain_name}:1433;database=${azapi_resource.database.name};user=${azurerm_mssql_server.main.administrator_login};password=${random_password.sql.result};encrypt=true;trustServerCertificate=false"
  sensitive = true
}
