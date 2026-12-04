using './deploy.bicep'

param location = 'canadaeast'
param owner = 'tqkng'
param environmentName = 'nonprod'
param purpose = 'contenthub-cms'
param directusVersion = '12.7.0'
param sqlAdminLogin = 'contenthubadmin'
param microsoftTenantId = 'ecb3e9db-068d-4a6b-aeed-dcddda87a83d'
param microsoftClientId = '98cd539f-91ca-4b50-b29c-26da8bf21561'
param customDomain = 'cms.khanhng.com'
param customDomainBinding = 'SniEnabled'
param existingCertificateName = 'cms.khanhng.com-contenth-261201040904'
param sqlAdminPassword = readEnvironmentVariable('SQL_ADMIN_PASSWORD')
param directusKey = readEnvironmentVariable('DIRECTUS_KEY')
param directusSecret = readEnvironmentVariable('DIRECTUS_SECRET')
param licenseKey = readEnvironmentVariable('LICENSE_KEY')
param microsoftClientSecret = readEnvironmentVariable('MICROSOFT_CLIENT_SECRET')
