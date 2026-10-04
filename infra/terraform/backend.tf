terraform {
  # Production requires the deployment wrapper to supply an Azure Storage
  # backend configuration. No backend credentials or state are checked in.
  backend "azurerm" {}
}
