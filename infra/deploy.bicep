targetScope = 'subscription'

@allowed([
  'canadacentral'
])
param location string
param owner string
param environmentName string
param purpose string
param directusVersion string
param sqlAdminLogin string
@secure()
param sqlAdminPassword string
@secure()
param directusKey string
@secure()
param directusSecret string
@secure()
param licenseKey string

var tags = {
  owner: owner
  environment: environmentName
  purpose: purpose
}

resource group 'Microsoft.Resources/resourceGroups@2024-03-01' = {
  name: 'rg-${owner}-${purpose}-${environmentName}'
  location: location
  tags: tags
}

module main 'main.bicep' = {
  name: 'main'
  scope: group
  params: {
    location: location
    owner: owner
    environmentName: environmentName
    purpose: purpose
    directusVersion: directusVersion
    sqlAdminLogin: sqlAdminLogin
    sqlAdminPassword: sqlAdminPassword
    directusKey: directusKey
    directusSecret: directusSecret
    licenseKey: licenseKey
  }
}

output resourceGroupName string = group.name
output serviceHostname string = main.outputs.serviceHostname
