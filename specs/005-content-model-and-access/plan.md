# Plan: content model and access

Specification: [spec.md](spec.md). The owner accepted it on 2026-12-01 with no open questions.
Written before implementation, as `AGENTS.md` requires. No agent runs a cloud or repository-settings command, and the Azure CLI guard stays in place.
Changing the live Directus instance is allowed only in a session the owner starts for that purpose, through a dedicated account the owner revokes afterwards (spec, Behavior).

## Summary

Keep the content structure and the access rules in the repository as normalized JSON, and apply them to the instance with small dependency-free Node scripts that talk to the Directus REST interface.
The scripts default to a dry run, only create or update, never delete, and refuse any change outside the content collections.
Static tests and a fake Directus server prove what can be proven offline; a live check script covers the rest and stays UNPROVEN until the owner runs it.

## Research findings (Directus documentation read 2026-12-01; repository read the same day)

| Finding | Effect |
| --- | --- |
| Directus exposes schema snapshot, diff and apply endpoints, and a snapshot can be limited to named collections. By default a diff mirrors the source, so anything the target has that the source lacks is marked for removal. | Scope the snapshot to the content collections, and make the apply script refuse a diff that removes or touches anything else (AC13, AC15). |
| A snapshot covers collections, fields and relations. Policies, permissions, roles, folders and flows are separate. Not confirmed for 12.7.0. | Keep access rules in their own definition file applied by their own script, and check the snapshot's contents on the first export. |
| Permissions are policy based and additive. Item rules are filters that can use `$CURRENT_USER` and fields reached through relations. | One read policy, one preview policy and one editor policy shared by every account, so a new application adds data only (AC12). |
| Granting read to the public role exposes the whole collection to anyone. | The public role gets read on files only, and only inside the `public` folder tree (AC10). |
| A relational filter that reaches the current user through a many-to-many link works but is easy to get wrong (community reports). | Prove it first in the live check; this is the main design risk. Fallback needs a spec change, so stop and ask the owner. |
| Repository: Directus 12.7.0, `DB_CLIENT=mssql`, Azure Blob driver on the private `assets` container, public blob access off, no dependencies, `node:test`, hooks that block `az` and edits to an existing test file. | Scripts use only Node built-ins and the REST interface. Write each test file complete before it first exists, because an existing test cannot be edited later. Uploads and downloads go through Directus. |
| Directus's own unique flag covers one field (my understanding, not confirmed); the database stores JSON fields as text. | Enforce the two composite uniqueness rules with a reviewed SQL script the owner runs. Do not filter on tags or other JSON fields. |

## Design

**Layout of the new `directus/` folder.**

| File | Purpose |
| --- | --- |
| `schema.json` | Normalized snapshot of the content collections and the custom fields added to users and files: sorted keys, no versions or instance ids, so diffs are reviewable. |
| `access.json` | Policies, the editor role, folders and the file permission, each by name, with filters written as data. |
| `apps.json` | Registry entries to seed, non-secret fields only. The Portfolio is the first. It has no rebuild address; the owner sets that in the studio. |
| `sql/unique-indexes.sql` | One unique index on application and address name for posts, one for projects, and one on content item and place for publications. |
| `scripts/apply.mjs` | Dry run by default, `--write` to change the instance. Applies the schema, then access, then the registry, in that order. |
| `scripts/export-schema.mjs` | Reads the instance and rewrites `schema.json` in normalized form. |
| `scripts/verify-live.mjs` | With `--write`, creates a temporary second application, its accounts and test content, runs the live checks, removes everything it created, and prints pass, fail or UNPROVEN per criterion. |
| `scripts/lib/` | Directus client (address and token from the environment only), normalizer, diff guard. |
| `SETUP.md` | The owner's steps and their order. |
| `directus.test.mjs`, `scripts/*.test.mjs` | Static tests and tests against a fake Directus server. |

**Collections** (all get the four automatic record-keeping fields, hidden and read-only).
`apps` (name, unique short name, public address, preview address, rebuild address, settings, status); `posts`, `projects` (application relation plus the fields in the spec); `profile` (single record); `platforms`, `schedules`; `publications` (content collection name, content item id, place, schedule, status, outside id, outside address, attempts, last error). Posts and projects keep a file relation for the cover or hero image. Posts' text description of the cover is its own field.
Custom fields: users get an `apps` many-to-many link, which is how an editor or service account is assigned in the Directus administration; files get an `app` relation.

**Access.**
- `app-read`: read posts and projects where the application is one of the account's applications and status is published; read the profile; read files in the account's applications. Field rules hide the rebuild address.
- `app-preview`: the same without the status filter.
- `app-editor`: create, change and read content and files of the account's applications only.
- Public: read files whose folder is `public` or within three levels below it (`public/<application>/<item>`), no content collection.
- Accounts: `<application>-read` and `<application>-preview` per application, created by the apply script without a token. The owner creates each token in the studio and stores it where the application builds from; the script never prints or stores one.

**Apply rules.** Match by name, create what is missing, update drift, never delete. Refuse when the schema diff removes a field or collection or touches a collection outside the scoped list. A second run reports no changes (AC13).

**Unproven by design.** The relational filter, the folder-depth filter, the unique indexes, and the first-export contents are checked live; none is trusted before then.

## Files that change

| File | Change |
| --- | --- |
| `directus/` (new, listed above) | Definitions, scripts, SQL, setup steps and tests. |
| `AGENTS.md` | Replace "Directus owns its schema" and "no migrations" with the new location and rules; add the new test paths and the apply and export commands; record that the owner starts applying sessions. Needs the owner's approval, as the spec states. |
| `README.md` | Project tree and a short pointer to `directus/SETUP.md`. |
| `.github/scripts/check-baseline.sh` | Add the new tests to the test command. |
| `.github/copilot-instructions.md` | Only if it repeats the schema rule. |

Not changed: `infra/`, workflows, secrets, the deployed environment, any hook.

## Steps

1. Write the failing tests first, complete in one file each: the schema lists every collection and field with the four record-keeping fields; every content collection relates to applications; the SQL has the three indexes; the access file defines the policies and its read filter never allows a draft; no secret-like value, token or rebuild address appears in any file; the scripts default to a dry run, never call delete, and read their token only from the environment; the apply guard refuses a removal and an out-of-scope collection; a second apply against the fake server changes nothing; `AGENTS.md`, the README tree and the baseline script name the new paths.
2. Implement the scripts and libraries until those tests pass.
3. In an owner-started session, build the collections and fields in the live studio, then run the export to produce `schema.json`. Check what the snapshot did and did not include.
4. Write `access.json` and `apps.json`, then update `AGENTS.md`, the README and the baseline script.
5. Write `SETUP.md` with the order below, and a test that it names every step.
6. Run the verification commands, the `verifier` agent in a fresh session, then open the pull request with a Conventional Commit title.

## Order for the owner (also goes in `SETUP.md`)

1. Approve this plan, and approve the `AGENTS.md` rule change.
2. Start the session. Create a dedicated administrator account and token in the studio. Put the address and token in the session's environment, not in a file.
3. Run the apply dry run, read the output, then run it with `--write`.
4. Run the reviewed SQL for the three unique indexes in your own Azure terminal, after the tables exist.
5. Create the read and preview tokens in the studio and store each where its application builds from. Assign editors to applications in the studio.
6. Run the live check. Fix anything it reports.
7. Revoke the administrator token.

Merging the change needs no deployment, because nothing under `infra/` changes.

## Changes made during implementation (2026-12-02)

| Change | Reason |
| --- | --- |
| Step 3 used throwaway local instances instead of the live studio. The schema was applied to Directus 12.7.0 on PostgreSQL, exported, replayed on a second empty database and exported again with an identical result. | No live session was needed to produce the file. SQLite was rejected as a source because it reports identifier columns as text. |
| Item rules use `$CURRENT_USER.apps.apps_id` instead of a relational filter through the many-to-many link. | Directus resolves it to the list of assigned applications, which removes the main design risk. Resolution was checked with Directus's own functions; enforcement stays unproven. |
| The read account reads public files only, not all files of its application. The preview account reads public files and its application's files. | The specification limits the read account to public files. |
| Read and preview accounts get no permission on the registry. | The specification does not list it, and this hides the rebuild address without field rules. |
| The public file rule is repeated in the read and preview policies. | Directus does not apply the public policy to an account that has a role. |
| An editor sees a file without an application only if they uploaded it, and cannot create folders. | A studio upload does not set the application, so requiring it on creation would block uploads. Folder creation cannot be limited to assigned applications without more fields. |
| `apps.json` only creates missing applications; differences are reported and left alone. | Applying again must not overwrite data the owner changed. |
| The Portfolio is seeded without a public or preview address. | The addresses are not recorded in this repository; the owner sets them in the studio. |
| Service accounts use `@contenthub.example.com` addresses. | Directus refuses the `.invalid` domain. |
| Added `scripts/fake-directus.mjs` and `scripts/normalize.test.mjs`, and changed the expected account address in `scripts/apply.test.mjs`. | The fake supports the tests; the other two record defects found against a real instance. |
| Editors may write only named file fields, never the storage name or who uploaded a file, so they cannot replace a file's content. | Found by verification and reproduced locally: changing `filename_disk` twice on one's own file deletes other stored objects that share a name prefix. |
| Apply warns before it adopts an existing role or `public` folder, refuses to repoint an existing relation, and reads what exists during a dry run with a pending schema change. A token with stray whitespace is trimmed or refused. | Other findings of the same verification. |
| Added `scripts/hardening.test.mjs`. | Regression tests for those findings. |

Custom access rules need a Directus license that allows them.
The unlicensed local instance refused them with `RESOURCE_RESTRICTED`, which the apply script reports.

## Checked against local instances

- The schema applies to an empty instance, and a second run reports no schema changes.
- Roles, folders, registry and accounts apply, and the second run reports no changes (rule-free permissions only).
- Slug, status and DEV tag rules refuse bad values, and the record-keeping fields are filled in on creation.
- The live check runs end to end and leaves record counts unchanged.
- The public and preview file filters return the expected rows when run as ordinary queries.
- On SQL Server 2022, tables and foreign keys written by hand from `schema.json` are accepted, and the index script runs twice and refuses all three duplicates. This is not Directus's own SQL Server output.

Still unproven: Directus applying the schema on Azure SQL, enforcement of every access rule, editor uploads in the studio, storage in Azure, and AC14 and AC15.

## Verification

- `node --test .claude/hooks/*.test.mjs infra/*.test.mjs infra/scripts/*.test.mjs directus/*.test.mjs directus/scripts/*.test.mjs`
- `az bicep lint --file infra/main.bicep` and `az bicep lint --file infra/deploy.bicep`
- `bash .github/scripts/check-baseline.sh`
- Provable offline: AC12, AC13, AC14 (the secret scan part), AC16, AC17.
- UNPROVEN until the live check runs against the instance: AC1 to AC11, AC15, the revocation part of AC14, and the two uniqueness rules, AC3 and AC4, which also depend on the owner running the SQL.
