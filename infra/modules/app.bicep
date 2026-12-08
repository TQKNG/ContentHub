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
param microsoftTenantId string
param microsoftClientId string
@secure()
param microsoftClientSecret string
param customDomain string
// Disabled adds the hostname only; SniEnabled also creates the managed certificate and binds it. A new environment needs Disabled first, because the certificate is validated against a hostname already on the app.
@allowed([
  'Disabled'
  'SniEnabled'
])
param customDomainBinding string
// A managed certificate already bound by hand (portal or CLI) owns the subject name in the environment, so a second one is refused. Name it here to reuse it; leave empty to have this template create one.
param existingCertificateName string = ''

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

resource existingCertificate 'Microsoft.App/managedEnvironments/managedCertificates@2024-03-01' existing = if (customDomainBinding == 'SniEnabled' && !empty(existingCertificateName)) {
  parent: containerEnvironment
  name: existingCertificateName
}

resource managedCertificate 'Microsoft.App/managedEnvironments/managedCertificates@2024-03-01' = if (customDomainBinding == 'SniEnabled' && empty(existingCertificateName)) {
  parent: containerEnvironment
  name: replace(customDomain, '.', '-')
  location: location
  tags: tags
  properties: {
    subjectName: customDomain
    domainControlValidation: 'CNAME'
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
        customDomains: [
          {
            name: customDomain
            bindingType: customDomainBinding
            certificateId: customDomainBinding == 'SniEnabled' ? (empty(existingCertificateName) ? managedCertificate.id : existingCertificate.id) : null
          }
        ]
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
        {
          name: 'microsoft-client-secret'
          value: microsoftClientSecret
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
            { name: 'PUBLIC_URL', value: 'https://${customDomain}' }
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
            // Microsoft sign-in: the tenant-specific issuer admits one tenant, users are matched by email and never created, and the local login stays on.
            { name: 'AUTH_PROVIDERS', value: 'microsoft' }
            { name: 'AUTH_MICROSOFT_DRIVER', value: 'openid' }
            { name: 'AUTH_MICROSOFT_CLIENT_ID', value: microsoftClientId }
            { name: 'AUTH_MICROSOFT_CLIENT_SECRET', secretRef: 'microsoft-client-secret' }
            { name: 'AUTH_MICROSOFT_ISSUER_URL', value: '${environment().authentication.loginEndpoint}${microsoftTenantId}/v2.0/.well-known/openid-configuration' }
            { name: 'AUTH_MICROSOFT_SCOPE', value: 'openid profile email' }
            { name: 'AUTH_MICROSOFT_IDENTIFIER_KEY', value: 'email' }
            { name: 'AUTH_MICROSOFT_ALLOW_PUBLIC_REGISTRATION', value: 'false' }
            // Visual Editor: the studio may frame the Portfolio preview and its local dev server. 'self' and blob: keep what child-src allowed before.
            { name: 'CONTENT_SECURITY_POLICY_DIRECTIVES__FRAME_SRC', value: '\'self\',blob:,https://staging.khanhng.com,http://localhost:8080' }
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

output serviceHostname string = customDomain
