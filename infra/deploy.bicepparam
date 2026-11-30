using './deploy.bicep'

param location = 'canadacentral'
param owner = 'tqkng'
param environmentName = 'nonprod'
param purpose = 'contenthub-cms'
param directusVersion = '12.7.0'
param sqlAdminLogin = 'contenthubadmin'
param sqlAdminPassword = readEnvironmentVariable('SQL_ADMIN_PASSWORD')
param directusKey = readEnvironmentVariable('DIRECTUS_KEY')
param directusSecret = readEnvironmentVariable('DIRECTUS_SECRET')
param licenseKey = readEnvironmentVariable('LICENSE_KEY')
