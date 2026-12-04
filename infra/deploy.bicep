targetScope = 'subscription'

@allowed([
  'canadaeast'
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
param microsoftTenantId string
param microsoftClientId string
@secure()
param microsoftClientSecret string
param customDomain string
@allowed([
  'Disabled'
  'SniEnabled'
])
param customDomainBinding string
param existingCertificateName string = ''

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
    microsoftTenantId: microsoftTenantId
    microsoftClientId: microsoftClientId
    microsoftClientSecret: microsoftClientSecret
    customDomain: customDomain
    customDomainBinding: customDomainBinding
    existingCertificateName: existingCertificateName
  }
}

output resourceGroupName string = group.name
output serviceHostname string = main.outputs.serviceHostname
