# Azure infrastructure baseline

Source: the Notion guide "Deployment Path — Azure Container Apps (Planned)", sections 1, 2, 5 and 6. The guide is a plan, not a record of tested resources.

## Problem

ContentHub is planned as a personal content service that runs as a container on a low-cost cloud platform, with a small relational database, private file storage, and monitoring.
The repository has no reviewable definition of that environment, so its cost, exposure, and secret handling cannot be checked, repeated, or discarded safely.
The owner needs the first non-production environment described as repeatable infrastructure that can be validated on their own computer before any cloud resource exists.

## Behavior

- One non-production environment is defined in the repository and can be validated locally with no cloud account and no cloud changes.
- The definition covers: monitoring, a container environment on consumption billing, the content service container, a relational database at the smallest tier with a 2 GB size cap, private object storage, and the private network that connects the content service to the database.
- The content service is reachable only over encrypted connections, listens on the port the service uses, can scale to zero, and never runs more than one instance.
- The content service has 1 vCPU and 2 GiB of memory.
- The content service image is pinned to an explicit version, which is the latest stable release at the time the implementation plan is written; a floating version is not accepted.
- The database accepts only encrypted connections with a verified server certificate.
- The database is reachable only through a private endpoint inside the private network, with name resolution handled privately; its public endpoint is not reachable from the internet.
- The only network path to the database is the private endpoint inside this deployment's private network; the definition grants no firewall rule or other access to any address or resource outside it.
- Object storage is private, requires secure transfer, has public access disabled, and holds one asset container.
- Secrets, including the database password, the storage account key, the content service license key, and the content service's two signing secrets, are set directly on the content service at deployment time.
- The license key is obtained by the owner from the content service vendor and is supplied only at deployment time, never from a source file or a plain, non-secret setting.
- The license is active when the content service starts, with no interactive activation step after deployment.
- Secret values never appear in source files, parameter files, outputs, or logs.
- Parameter files contain only non-secret settings.
- Monitoring logs are retained for 30 days.
- Every resource carries owner, environment, and purpose tags.
- Every regional resource is placed in Canada Central; resources that the platform defines as global, such as the private name-resolution zone and its network link, are exempt.
- Names of the database server and storage account are stable and globally unique.
- Before the first provisioning, a cost estimate that includes the private network and private endpoint is recorded in the repository and reviewed.

## Acceptance criteria

- AC1: The infrastructure definition validates on a computer with no cloud account and makes no cloud changes.
- AC2: The definition contains each of: monitoring, container environment, content service, database, object storage, and the private network with a private database endpoint and private name resolution.
- AC3: The content service is configured with 1 vCPU, 2 GiB memory, a minimum of 0 and a maximum of 1 instance.
- AC4: The content service accepts only encrypted external requests on the service port.
- AC5: The content service image reference names an explicit version, matching the latest stable release at planning time, and is not a floating tag.
- AC6: The database is at the smallest tier with a 2 GB maximum size and requires encrypted connections.
- AC7: Public network access to the database is disabled, the content service reaches it only through the private endpoint, and the definition contains no firewall rule or other access grant to any address or resource outside the private network.
- AC8: Object storage has public access disabled, requires secure transfer, and contains one private asset container.
- AC9: The database password, storage account key, license key, and the content service's two signing secrets are supplied at deployment time and set as secrets on the content service, which reads each one through a secret reference; none of the values appears in the definition.
- AC10: After a fresh deployment, the content service reports an active license without any manual activation step.
- AC11: A search of source files, parameter files, and validation output finds no secret values.
- AC12: Parameter files contain no secret settings.
- AC13: Every resource has owner, environment, and purpose tags.
- AC14: Every regional resource specifies Canada Central; only platform-global resources, the private name-resolution zone and its network link, use the global location.
- AC15: Monitoring retention is set to 30 days.
- AC16: A reviewed cost estimate including the private network and private endpoint is recorded in the repository before the first provisioning.

## Out of scope

- Automated deployment, delivery pipelines, and identity federation for them.
- Detection and upgrade of new service releases.
- Frontend hosting, custom domain, DNS for the public service name, and cross-origin settings.
- Migration of existing PostgreSQL data.
- Backup, restore, and recovery rehearsal.
- A dedicated secret store; the owner intends to move secrets there in a later change.
- Managed-identity access to object storage.
- Production environments and multiple environments.

## Open questions

None.
