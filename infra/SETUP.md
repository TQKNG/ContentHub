# One-time setup for the deployment workflow

These steps prepare Azure and GitHub so that the `Deploy` workflow can run.
Only the repository owner runs them, in their own terminal.
No agent runs these commands or sees a secret value.
Review each command before you run it.

The workflow signs in with a short-lived federated identity.
No password, key, or certificate for Azure is stored anywhere.

## Before you start

- Sign in to Azure as someone who can create app registrations and assign roles on the subscription: `az login`.
- Sign in to GitHub as the repository owner: `gh auth login`.
- Select the subscription that will hold the environment: `az account set --subscription <subscription-id>`.
- Check the names. The convention is built from the owner, purpose, and environment values in `infra/deploy.bicepparam`.

```sh
OWNER=tqkng
PURPOSE=contenthub-cms
ENVIRONMENT=nonprod
REPO=TQKNG/ContentHub
IDENTITY_NAME="id-${OWNER}-${PURPOSE}-${ENVIRONMENT}-deploy"
# The workflow creates this resource group itself: rg-${OWNER}-${PURPOSE}-${ENVIRONMENT}
```

## 1. Review the cost estimate

Open `infra/COST.md`, check each line in the Azure pricing calculator for Canada East, and confirm the Container Apps meter noted under "Items to confirm".
Fill in the Review section (reviewer, date, calculator link).
Do not continue until this is done; the estimate must be reviewed before the first deployment.

## 2. Create the identity

An app registration is used because a managed identity needs a resource group, and the workflow creates the resource group.

```sh
APP_ID=$(az ad app create --display-name "$IDENTITY_NAME" --query appId --output tsv)
az ad sp create --id "$APP_ID"
TENANT_ID=$(az account show --query tenantId --output tsv)
SUBSCRIPTION_ID=$(az account show --query id --output tsv)
```

## 3. Trust only the `nonprod` environment of this repository

GitHub gives repositories created after 15 July 2026 an immutable subject that includes the numeric owner and repository identifiers.
A subject that does not match exactly is refused silently, so read the prefix from the repository instead of typing it.

```sh
PREFIX=$(gh api "repos/${REPO}/actions/oidc/customization/sub" --jq .sub_claim_prefix)
echo "$PREFIX"
```

For this repository the prefix is `repo:TQKNG@83807651/ContentHub@1473937520`.
Check that it starts with `repo:` and is not empty; if it is empty or different, stop and do not create the credential.
The subject for the environment is the prefix followed by `:environment:nonprod`.

```sh
az ad app federated-credential create --id "$APP_ID" --parameters "{\"name\":\"github-${ENVIRONMENT}\",\"issuer\":\"https://token.actions.githubusercontent.com\",\"subject\":\"${PREFIX}:environment:${ENVIRONMENT}\",\"audiences\":[\"api://AzureADTokenExchange\"]}"
```

If a later sign-in fails, the error message names the subject GitHub presented; compare it with the credential.
Runs of other branches, pull requests, or repositories present a different subject and are refused.

## 4. Give the identity its role

The role is Contributor on the subscription, which the specification accepts for now.
It can create the resource group and the resources, and it cannot grant access to anyone.
The subscription is shared, so the workflow only ever targets the resource group named by the convention.

```sh
az role assignment create --assignee "$APP_ID" --role Contributor --scope "/subscriptions/${SUBSCRIPTION_ID}"
```

## 5. Create the environment, limited to the default branch

```sh
gh api --method PUT "repos/${REPO}/environments/${ENVIRONMENT}" --input - <<'JSON'
{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
JSON
gh api --method POST "repos/${REPO}/environments/${ENVIRONMENT}/deployment-branch-policies" -f name=main -f type=branch
```

Read the rule back and confirm that it lists only `main`:

```sh
gh api "repos/${REPO}/environments/${ENVIRONMENT}/deployment-branch-policies" --jq '.branch_policies[].name'
```

The trust in step 3 accepts any run that uses this environment, so this branch rule is what limits sign-in to the default branch.
Only runs from `main` can use this environment, so a pull request, fork, or other branch cannot read its secrets.
No required reviewer is configured, because your merge to `main` is the gate.

## 6. Set the environment secrets

The three identifiers are not secret, but they are stored as secrets so GitHub masks them.
The three generated values are piped straight into GitHub and are never printed.

```sh
gh secret set AZURE_TENANT_ID --env "$ENVIRONMENT" --body "$TENANT_ID"
gh secret set AZURE_CLIENT_ID --env "$ENVIRONMENT" --body "$APP_ID"
gh secret set AZURE_SUBSCRIPTION_ID --env "$ENVIRONMENT" --body "$SUBSCRIPTION_ID"
openssl rand -base64 32 | gh secret set DIRECTUS_KEY --env "$ENVIRONMENT"
openssl rand -base64 32 | gh secret set DIRECTUS_SECRET --env "$ENVIRONMENT"
printf '%sAa1' "$(openssl rand -base64 24 | tr -d '/+=')" | gh secret set SQL_ADMIN_PASSWORD --env "$ENVIRONMENT"
gh secret set LICENSE_KEY --env "$ENVIRONMENT"
```

`MICROSOFT_CLIENT_SECRET` is set in step 6b.
The last command above prompts for the license key you obtained from Directus; paste it at the prompt.
The database password gets a fixed suffix so it always contains upper case, lower case, and a digit.
Confirm the names without showing values: `gh secret list --env "$ENVIRONMENT"`.

## 6b. Set up Microsoft sign-in

Do this before you merge the change that adds Microsoft sign-in, because that merge deploys it.
It lets people from your own Microsoft tenant sign in to Directus; email and password sign-in stays available.
Only users that already exist in Directus, with the same email address, can sign in this way; nobody is created by signing in and no role is granted.

Create a single-tenant app registration.
Its return address is the public address of the service plus `/auth/login/microsoft/callback`; read the address from the last successful deployment's run summary.

```sh
SERVICE_HOST=<service address from the run summary, without https://>
MS_APP_ID=$(az ad app create --display-name "contenthub-directus-${ENVIRONMENT}" --sign-in-audience AzureADMyOrg --web-redirect-uris "https://${SERVICE_HOST}/auth/login/microsoft/callback" --query appId --output tsv)
az ad app credential reset --id "$MS_APP_ID" --display-name directus --years 1 --query password --output tsv | gh secret set MICROSOFT_CLIENT_SECRET --env "$ENVIRONMENT"
echo "$TENANT_ID $MS_APP_ID"
```

The secret goes straight into GitHub and is never printed.
Write the printed tenant and application identifiers into `microsoftTenantId` and `microsoftClientId` in both `infra/main.bicepparam` and `infra/deploy.bicepparam`; they are not secret.
Until they are set, the committed all-zero values leave Microsoft sign-in unable to work, while email and password sign-in is unaffected.
If the registration does not send the `email` claim, add the optional claim `email` to the ID token in the Entra portal.

- The return address changes if the environment is recreated; register the new one then.
- A person is matched by email address, so a changed email must be updated in their Directus user before they can sign in again.
- To rotate the secret, create a new one with `az ad app credential reset`, set `MICROSOFT_CLIENT_SECRET` again, and start `Deploy` with mode `apply`; the secret expires after one year.
- If `MICROSOFT_CLIENT_SECRET` is missing, the run fails when it reads the parameters and changes nothing.

## 6c. Prepare the custom domain

Do this before you merge the change that adds the custom domain `cms.khanhng.com`, because that merge deploys it and changes `PUBLIC_URL`.
The DNS records stay with you in Cloudflare; the deployment never creates them.

1. Confirm the two records exist, with the Cloudflare proxy off (DNS only, grey cloud).
   The CNAME target is the plain address, with no quotes and no extra text.

   | Type | Name | Content |
   | --- | --- | --- |
   | CNAME | `cms` | `contenthub-directus.<environment domain>.canadaeast.azurecontainerapps.io` |
   | TXT | `asuid.cms` | the app's domain verification code |

   ```sh
   dig CNAME cms.khanhng.com +short
   dig TXT asuid.cms.khanhng.com +short
   ```

2. Add the Microsoft return address `https://cms.khanhng.com/auth/login/microsoft/callback` to the app registration from step 6b (Authentication > Web).
   Keep the old return address until the new one works.
3. Look up the name of the certificate that already exists for `cms.khanhng.com` in the portal (the environment's managed certificates).
   An environment allows one managed certificate per domain, so a second one fails with `DuplicateManagedCertificateInEnvironment`; use `managedCertificates` in the failure message to find the resource.
   Do not delete it. Set `existingCertificateName` in both parameter files to that exact name (live: `cms.khanhng.com-contenth-261201040904`).
   The deployment then reuses the certificate and creates none, and the preview should show no certificate creation.
   Leave `existingCertificateName` empty on a new environment so the definition creates its own certificate (`cms-khanhng-com`).
4. A new environment needs two merges: set `customDomainBinding` to `Disabled` in both parameter files and merge, wait for the hostname to attach, then set it to `SniEnabled` and merge again.
   The live environment already has the hostname, so it stays at `SniEnabled`.
5. Merge. The run changes `PUBLIC_URL`, so the Directus license shows a mismatch until the next step.
6. Restart the app with `LICENSE_KEY` still set, then open Settings > License and confirm the plan is active for the new address.
   The key is set by environment variable, so it can't be changed in the Studio, and the old activation stays counted against the limit of five.
7. Test sign-in at `https://cms.khanhng.com/admin`: an existing user signs in, an unknown account is refused, and email and password still works.

If the deployment fails because the DNS records are missing or wrong, it changes nothing; fix the records and start `Deploy` by hand from `main` with mode `apply`.

## 7. Confirm that only you can change settings

```sh
gh api "repos/${REPO}/collaborators" --jq '.[] | {login, permissions}'
```

The list must show only the owner. Anyone else with write access could change the workflow and use the secrets.

## 8. Deploy

Nothing starts a deployment until you finish steps 1 to 7 and merge a change.
The merge of a change to the deployment inputs is the deployment: a push to `main` that touches `infra/main.bicep`, `infra/deploy.bicep`, either parameter file, `infra/modules/`, the two deployment scripts, or `.github/workflows/deploy.yml` starts the `Deploy` workflow, and that run always applies.
Changes to tests, documents, and specifications start nothing.

- If a deployment-starting change reaches `main` before steps 1 to 7 are finished, the run fails at sign-in and changes nothing in Azure.
  GitHub may also create an empty `nonprod` environment on that first run; step 5 updates it, so repeat step 5 and step 6 afterwards.
- To see the changes without applying them, open Actions, choose `Deploy`, and run it from `main` with mode `preview`.
  The run summary lists each change's type, resource type, and name.
  To repeat a failed run, start `Deploy` by hand from `main` with mode `apply`.
  Do not use "Re-run" on an old run: a re-run deploys that run's older commit, which can undo a newer change.
- A run finishes successfully only when the service answers at its public address.
- A first run on an empty subscription may list the resource group without every nested resource; note what you see.
- Nothing previews a change before it is merged, so read the diff of a deployment-starting change carefully before you merge it.

Record the outcome of the first runs in `specs/002-azure-deployment-pipeline/plan.md`.

## If the region has to change

A resource group cannot move to another region, and a deployment into an existing group of the same name in a different region fails.
The environment was first deployed to Canada Central, where Azure refused to create the SQL server (`ProvisioningDisabled`) and left a partly built group `rg-tqkng-contenthub-cms-nonprod` behind.
Before the first deployment to Canada East, delete that group yourself; it holds only a storage account, a Log Analytics workspace, a virtual network, and a private DNS zone, and no data:

```sh
az group delete --name "rg-${OWNER}-${PURPOSE}-${ENVIRONMENT}"
```

The command asks for confirmation. Check the group's location first with `az group show --name "rg-${OWNER}-${PURPOSE}-${ENVIRONMENT}" --query location`.
The same applies to any later region change.

## Not covered here

- Tearing the environment down, rolling back, or restoring database contents.
- Narrowing the Contributor role.
- A preview on pull requests.
