# Azure infrastructure baseline

Source: the Notion guide "Deployment Path — Azure Container Apps (Planned)", sections 1, 2, 5 and 6, which is a plan and not a record of tested resources.

## Problem

ContentHub is planned as a personal content service that runs as a container on a low-cost cloud platform, with a small relational database, private file storage, a secret store, and monitoring.
Today the repository contains only an empty infrastructure definition, so none of this environment can be reviewed, repeated, or discarded safely.
The owner needs the first non-production environment described as reviewable, repeatable infrastructure that can be validated locally before any cloud resource exists, so that cost, exposure, and secret handling are decided in review instead of discovered after deployment.

## Behavior

- The infrastructure for one non-production environment is defined in the repository and can be validated on the owner's computer with no cloud account and no cloud changes.
- The definition describes these resources, sized as in the guide: monitoring with short log retention, a container environment on consumption billing, the content service container, a relational database at the guide's smallest tier and size cap, private object storage, and a secret store.
- The content service is reachable only over encrypted connections, listens on the port the service uses, may scale to zero, and never runs more than one instance.
- The database accepts only encrypted connections and is reached over its public endpoint, protected by a firewall that allows only the content service's known outbound addresses; the broad "allow all platform services" rule is off.
- Object storage is private, requires secure transfer, and holds the asset container; the content service uses an access key that is stored in the secret store and referenced, never written into the definition.
- Every secret value is supplied at deployment time and never appears in source files, parameter files, outputs, or logs.
- Every resource carries an owner, environment, and purpose tag, and every resource is placed in the guide's chosen region where the platform supports it.
- Parameter files contain only non-secret settings.
- The definition produces no resources the guide excludes: virtual machines, a cache service, and a container registry.
- A change preview against the real platform is produced only by an approved automated workflow; the owner and agents working locally do not change cloud resources.
- The guide's cost and limit warnings are visible to the reviewer: the database's small connection and size caps, and the unverified monthly cost.

## Acceptance criteria

1. **AC1:** The infrastructure definition validates and passes style checks on the owner's computer with no cloud login, and the repository's completion check records that result.
2. **AC2:** The definition contains exactly the resources listed in the behavior section for one non-production environment and none of the excluded resources.
3. **AC3:** The content service resource shows encrypted-only ingress on the service port, 1 vCPU and 2 GiB of memory, a minimum of 0 and a maximum of 1 instance, and a pinned, non-"latest" version reference supplied as a parameter.
4. **AC4:** The database resource has the guide's smallest tier and 2 GB cap, enforces encrypted connections, and has a firewall defined without the broad "allow all platform services" rule.
5. **AC5:** The storage resource has secure transfer required, public blob access disabled, locally redundant replication, and a private asset container.
6. **AC6:** A search of the repository, including parameter files, outputs, and history of this change, finds no database password, storage key, license key, or other secret value; secrets enter only as deployment-time inputs and secret-store references.
7. **AC7:** Every deployed resource has owner, environment, and purpose tags, and every resource that supports a region is set to the guide's chosen region.
8. **AC8:** Log retention is set to a short, explicit period, and the definition contains no verbose logging beyond the platform default.
9. **AC9:** The secret store holds references for the database password and storage key, and the content service reads them only through those references; the access it is granted covers only reading those secrets.
10. **AC10:** The definition exposes only non-secret outputs, and a review of the outputs finds nothing that reveals a secret or a connection string with credentials.
11. **AC11:** A recorded review states, for each of the guide's cost and limit warnings (database size and connection caps, scale-from-zero latency, log ingestion cost), whether the definition addresses it or leaves it as an open question.
12. **AC12:** The independent verifier reports pass, fail, or unproven for each criterion; criteria that require a real cloud deployment are reported as unproven and are not inferred.

## Out of scope

- Creating or changing any real cloud resource, and signing in to the cloud platform from a local session.
- The automated deployment workflow and identity federation, which are a later slice.
- Content service runtime settings, license activation, health probe, and the choice and pinning of its version beyond accepting a version parameter.
- The frontend, custom domain, DNS, and cross-origin settings.
- Network isolation, private connectivity, and the private DNS they require.
- Budget alerts, backup and recovery rehearsal, and long-term backup retention.
- Moving data from the existing PostgreSQL database.
- A production environment or any second environment.

## Open questions

- What are the resource names, especially the globally unique database server and storage account names, and who owns the tags?
- How will the database firewall learn the content service's outbound addresses, given that they can change, and what is the fallback if they cannot be made stable?
- Is the smallest database tier's limit of three concurrent connections enough for the content service in this environment?
- How is the first secret value supplied at deployment without appearing in logs, history, or outputs?
- What access model lets the content service read secrets, and how is that granted before the first deployment can start?
- Is the storage access-key approach acceptable for this environment, or should it be revisited after the service's storage driver is tested with a managed identity?
- What monthly cost estimate for the chosen region and usage will the owner accept before the first deployment?
- Which supported content service version will the parameter default to, and who verifies its requirements?
- Does the monitoring workspace's log retention satisfy the owner's cost limit while keeping enough history to diagnose a failed start?
