param location string
param tags object
param namePrefix string
param workspaceName string
param environmentSubnetId string
param directusVersion string
param sqlServerFqdn string
param databaseName string
param sqlAdminLogin string
@secure()
param sqlAdminPassword string
param storageAccountName string
@secure()
param directusKey string
@secure()
param directusSecret string
@secure()
param licenseKey string

var appName = '${namePrefix}-directus'

resource workspace 'Microsoft.OperationalInsights/workspaces@2023-09-01' existing = {
  name: workspaceName
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' existing = {
  name: storageAccountName
}

resource containerEnvironment 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: '${namePrefix}-env'
  location: location
  tags: tags
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: workspace.properties.customerId
        sharedKey: workspace.listKeys().primarySharedKey
      }
    }
    vnetConfiguration: {
      infrastructureSubnetId: environmentSubnetId
      internal: false
    }
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
  }
}

resource directusApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: appName
  location: location
  tags: tags
  properties: {
    environmentId: containerEnvironment.id
    workloadProfileName: 'Consumption'
    configuration: {
      ingress: {
        external: true
        targetPort: 8055
        transport: 'auto'
        allowInsecure: false
      }
      secrets: [
        {
          name: 'db-password'
          value: sqlAdminPassword
        }
        {
          name: 'storage-key'
          value: storage.listKeys().keys[0].value
        }
        {
          name: 'directus-key'
          value: directusKey
        }
        {
          name: 'directus-secret'
          value: directusSecret
        }
        {
          name: 'license-key'
          value: licenseKey
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'directus'
          image: 'docker.io/directus/directus:${directusVersion}'
          resources: {
            cpu: json('1.0')
            memory: '2Gi'
          }
          env: [
            { name: 'HOST', value: '0.0.0.0' }
            { name: 'PORT', value: '8055' }
            { name: 'PUBLIC_URL', value: 'https://${appName}.${containerEnvironment.properties.defaultDomain}' }
            { name: 'DB_CLIENT', value: 'mssql' }
            { name: 'DB_HOST', value: sqlServerFqdn }
            { name: 'DB_PORT', value: '1433' }
            { name: 'DB_DATABASE', value: databaseName }
            { name: 'DB_USER', value: sqlAdminLogin }
            { name: 'DB_PASSWORD', secretRef: 'db-password' }
            { name: 'DB_OPTIONS__ENCRYPT', value: 'true' }
            { name: 'DB_OPTIONS__TRUST_SERVER_CERTIFICATE', value: 'false' }
            { name: 'STORAGE_LOCATIONS', value: 'azure' }
            { name: 'STORAGE_AZURE_DRIVER', value: 'azure' }
            { name: 'STORAGE_AZURE_ACCOUNT_NAME', value: storageAccountName }
            { name: 'STORAGE_AZURE_ACCOUNT_KEY', secretRef: 'storage-key' }
            { name: 'STORAGE_AZURE_CONTAINER_NAME', value: 'assets' }
            { name: 'STORAGE_AZURE_ENDPOINT', value: 'https://${storageAccountName}.blob.${environment().suffixes.storage}' }
            { name: 'KEY', secretRef: 'directus-key' }
            { name: 'SECRET', secretRef: 'directus-secret' }
            { name: 'LICENSE_KEY', secretRef: 'license-key' }
          ]
          // TCP probes: Directus 12.7.0 answers GET /server/health with 403 without a token, so an HTTP probe on it restarts a healthy container.
          probes: [
            {
              type: 'Startup'
              tcpSocket: {
                port: 8055
              }
              periodSeconds: 10
              failureThreshold: 30
            }
            {
              type: 'Liveness'
              tcpSocket: {
                port: 8055
              }
              periodSeconds: 30
            }
          ]
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 1
      }
    }
  }
}

output serviceHostname string = directusApp.properties.configuration.ingress.fqdn
