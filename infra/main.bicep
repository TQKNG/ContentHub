targetScope = 'resourceGroup'

@allowed([
  'canadaeast'
])
param location string
param namePrefix string = 'contenthub'
param owner string
param environmentName string
param purpose string
param directusVersion string
param sqlAdminLogin string
param databaseName string = 'contenthub'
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
var uniqueSuffix = uniqueString(resourceGroup().id)

module monitoring 'modules/monitoring.bicep' = {
  name: 'monitoring'
  params: {
    location: location
    tags: tags
    workspaceName: '${namePrefix}-logs'
  }
}

module network 'modules/network.bicep' = {
  name: 'network'
  params: {
    location: location
    tags: tags
    namePrefix: namePrefix
  }
}

module database 'modules/database.bicep' = {
  name: 'database'
  params: {
    location: location
    tags: tags
    serverName: '${namePrefix}-sql-${uniqueSuffix}'
    databaseName: databaseName
    adminLogin: sqlAdminLogin
    adminPassword: sqlAdminPassword
    privateEndpointSubnetId: network.outputs.privateEndpointSubnetId
    privateDnsZoneId: network.outputs.sqlPrivateDnsZoneId
  }
}

module storage 'modules/storage.bicep' = {
  name: 'storage'
  params: {
    location: location
    tags: tags
    accountName: 'st${uniqueSuffix}'
  }
}

module app 'modules/app.bicep' = {
  name: 'app'
  params: {
    location: location
    tags: tags
    namePrefix: namePrefix
    workspaceName: monitoring.outputs.workspaceName
    environmentSubnetId: network.outputs.environmentSubnetId
    directusVersion: directusVersion
    sqlServerFqdn: database.outputs.serverFqdn
    databaseName: databaseName
    sqlAdminLogin: sqlAdminLogin
    sqlAdminPassword: sqlAdminPassword
    storageAccountName: storage.outputs.accountName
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

output serviceHostname string = app.outputs.serviceHostname
