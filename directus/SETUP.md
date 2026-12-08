# Applying the content model and access rules

The files in this folder describe the content structure and the access rules of the content service.
Merging them deploys nothing and changes nothing on the live instance.
The live instance changes only in a session the owner starts for that purpose, through a dedicated account that the owner revokes afterwards.

| File | Holds |
| --- | --- |
| `schema.json` | The content collections and the custom fields on users and files. |
| `access.json` | The policies, roles, root folders and the public file rule. |
| `apps.json` | The applications to seed, without secrets. |
| `sql/unique-indexes.sql` | The uniqueness rules that Directus cannot declare itself. |

## Before you start

- You need Node.js and a checkout of the approved change.
- Open Settings > License in the studio and confirm that the plan allows custom access policies.
  Without it Directus refuses the access rules, and the apply script stops after the structure.
- Note the current users and how each one signs in, so you can compare afterwards.
- Azure SQL keeps automatic backups; note the time before you start in case you ever need a point-in-time restore.

## Steps

### 1. Approve

Approve [the plan](../specs/005-content-model-and-access/plan.md) and the change to the project rules in `AGENTS.md`.

### 2. Start the session

In the studio, create a dedicated administrator account for this session and give it a static token.
Put the address and the token in the environment of the terminal, not in a file.

```sh
export DIRECTUS_URL=https://cms.khanhng.com
read -rs DIRECTUS_ADMIN_TOKEN && export DIRECTUS_ADMIN_TOKEN
```

### 3. Apply

Run the dry run first and read every line of its output.
It changes nothing.

```sh
node directus/scripts/apply.mjs
```

Then apply, and run the dry run once more.

```sh
node directus/scripts/apply.mjs --write
node directus/scripts/apply.mjs
```

The last command must report `No changes.`
If it still reports schema changes, stop and review them before doing anything else.

- The script only creates and updates; it never deletes.
- It refuses a schema change that would remove something, change a type, shorten a column or touch anything outside the managed list.
- It reports, and leaves alone, permissions you added to these policies and registry values you changed in the studio.
- Read every `warning:` line.
  It warns when a role or the `public` folder already exists, because applying then widens what its users or files are open to.

### 4. Add the unique indexes

Review [sql/unique-indexes.sql](sql/unique-indexes.sql), then run it yourself against the `directus` database from inside the network that can reach it.
Running it a second time does nothing.
The database has no public access, so use the same private route you normally use to administer it.

### 5. Create the tokens and assign editors

- For each application, open the `<application>-read` and `<application>-preview` users in the studio and create their read and preview tokens.
  Store each token only where that application builds from.
  The scripts never print or store one.
- To assign editors, give the person the `Editor` role and add the applications in the `Apps` field of their user.
- Set the Portfolio's public address, preview address and rebuild address on its registry entry.
  Never commit the rebuild address.

### 6. Check the live instance

```sh
node directus/scripts/verify-live.mjs --write
```

It creates two temporary applications with accounts and content, checks the acceptance criteria and removes what it created.
All its temporary records have names that start with `verify-`.
If it is interrupted, or warns that something is left, delete those records by hand.
Directus keeps its own activity history of the run.

Fix anything it reports as `FAIL` before relying on the access rules.
Check AC14 and AC15 by hand in step 7 and against your earlier note of the users.

### 7. Revoke the session account

Revoke the administrator token and suspend the account.
Confirm that the old token is refused and that the other accounts still work.

```sh
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $DIRECTUS_ADMIN_TOKEN" "$DIRECTUS_URL/users/me"
unset DIRECTUS_ADMIN_TOKEN
```

The request must print `401`.

## Working with the content

- Files under the `public` folder can be loaded by anyone; files anywhere else cannot.
- Keep each application's files in `public/<application>/<item>` or `private/<application>/<item>`.
  You create the per-item folders; editors cannot create folders.
- Editors cannot replace the content of an existing file; upload a new file and point the content at it.
  Allowing replacement would also let an editor delete other applications' stored files.
- An editor can place a file of their own application in any folder whose identifier they know, including another application's folder.
  The file stays their application's file.
- Set the `App` field on every uploaded file.
  Until it is set, only the editor who uploaded the file can see it.
- A read account sees published posts and projects, the profile and public files.
  A preview account also sees its application's other posts, projects and private files.

## Adding an application

Add an entry to `apps.json` and apply it again.
This creates the registry entry, its folders and its two accounts, without changing `schema.json` or `access.json`.
Then create the two tokens as in step 5.

## Visual editing

The studio's Visual Editor shows an application's preview site in a frame, so an editor can click content and edit it in place.
The studio may frame only its own pages, `https://staging.khanhng.com` and `http://localhost:8080`, as set in `infra/modules/app.bicep` and specified in [the visual editing specification](../specs/006-visual-editing/spec.md).
Framing another address needs a change to that file and a deployment.

After the deployment, do these steps in order.

1. Check that the policy lists both addresses in `frame-src`:

   ```sh
   curl -sI https://cms.khanhng.com/admin | grep -i content-security-policy
   ```

2. In the studio's project settings, enable the Visual Editor module in the module bar.
3. In the Visual Editor section of the same settings, add these two addresses:

   ```text
   https://staging.khanhng.com/api/preview?key=<PREVIEW_KEY>&to=/
   http://localhost:8080
   ```

   `<PREVIEW_KEY>` is the Portfolio preview key, kept in Vercel; never commit it.
4. On the Portfolio's registry entry, set the public address to `https://www.khanhng.com` and the preview address to `https://staging.khanhng.com`.
5. Open the Visual Editor, choose the staging address, and click a post title to check that it opens for editing.

The Portfolio's own setup, including its preview key and framing rules, is in `docs/deployment.md` of the Portfolio repository.

## Changing the structure

Make the change on a local or approved instance, then export it and review the difference.

```sh
node directus/scripts/export-schema.mjs
node directus/scripts/export-schema.mjs --include=<new collection>
```

Export from an instance on SQL Server or PostgreSQL.
SQLite reports identifier columns as text, so its export would be wrong.
A new collection also needs its permissions in `access.json` and, if it needs a composite uniqueness rule, a reviewed SQL statement.
