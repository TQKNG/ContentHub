# Cost estimate: non-production environment

Status: **not yet reviewed.** The prices below are blank on purpose. Fill them from the [Azure pricing calculator](https://azure.microsoft.com/pricing/calculator/) for Canada Central, USD, and record the review before the first provisioning.

Do not assume any Azure free offer or Container Apps allowance applies to this subscription.

| Resource | Setting from `main.bicep` | Monthly estimate (USD) | Notes to confirm |
| --- | --- | --- | --- |
|  Azure SQL Database | Basic, 5 DTUs, 2 GB cap |  | Backup storage and retention |
| Container Apps | Consumption, 1 vCPU, 2 GiB, 0 to 1 replicas |  | Active time, requests; idle time scales to zero |
| Blob Storage | Standard LRS, Hot, one container |  | Capacity, transactions, outbound traffic |
| Log Analytics | 30-day retention |  | Ingestion volume |
| Virtual network | One network, two subnets |  | Network itself has no charge; check traffic |
| Private endpoint | One, for the SQL server |  | Hourly charge plus data processed |
| Private DNS zone | `privatelink.database.windows.net` |  | Zone and query charges |
| **Total** |  |  |  |

## Review

- Reviewed by:
- Date:
- Calculator link or export:
