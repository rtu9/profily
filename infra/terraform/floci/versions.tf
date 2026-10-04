terraform {
  required_version = ">= 1.9.0, < 2.0.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "= 5.5.0"
    }

    azapi = {
      source  = "Azure/azapi"
      version = "= 2.12.0"
    }
  }
}

provider "azurerm" {
  features {}

  resource_provider_registrations = "none"
  use_cli                         = false
  environment                     = var.provider_environment
  metadata_host                   = var.metadata_host
  subscription_id                 = var.subscription_id
  tenant_id                       = var.tenant_id
  client_id                       = var.client_id
  client_secret                   = var.client_secret
}

provider "azapi" {
  environment                = "custom"
  subscription_id            = var.subscription_id
  tenant_id                  = var.tenant_id
  client_id                  = var.client_id
  client_secret              = var.client_secret
  disable_instance_discovery = true
  use_cli                    = false
  skip_provider_registration = true
}
