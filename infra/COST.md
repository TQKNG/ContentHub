# Cost estimate: non-production environment

Status: **drafted, not yet reviewed by the owner.**
The figures come from the public Azure Retail Prices API, queried on 2026-11-28 for USD list prices.
They are planning estimates, not a quote, and they depend on the usage assumptions below.
The owner must check them in the [Azure pricing calculator](https://azure.microsoft.com/pricing/calculator/) for Canada East and complete the review before the first provisioning.

The region changed from Canada Central to Canada East on 2026-11-30, because Azure refused to create the SQL server in Canada Central for this subscription.
The figures below were queried for Canada Central and have not been re-queried for Canada East, so treat every line as unconfirmed until the calculator check is done.

Do not assume any Azure free offer applies to this subscription.
The low case below applies the Container Apps free grant and the Log Analytics free allowance.
The high case applies neither.

## Estimate

| Resource | Setting from `main.bicep` | Low (USD/month) | High (USD/month) | Notes to confirm |
| --- | --- | --- | --- | --- |
| Azure SQL Database | Basic, 5 DTUs, 2 GB cap | 5.38 | 5.38 | 0.177 per day; backup storage and retention not included |
| Container Apps | Consumption, 1 vCPU, 2 GiB, 0 to 1 replicas | 7.56 | 15.12 | 100 active hours per month; scales to zero when idle |
| Blob Storage | Standard LRS, Hot, one container | 0.87 | 0.87 | 5 GB stored, 100,000 writes, 500,000 reads |
| Log Analytics | 30-day retention | 0.00 | 2.76 | 1 GB ingested per month; 30 days is inside the no-charge retention |
| Virtual network | One network, two subnets | 0.00 | 0.00 | The network itself is free |
| Private endpoint | One, for the SQL server | 7.31 | 7.31 | 0.01 per hour for 730 hours, plus about 1 GB processed |
| Private DNS zone | `privatelink.database.windows.net` | 0.90 | 0.90 | 0.50 per zone plus up to 1 million queries |
| **Total** |  | **22.02** | **32.34** |  |

## Unit prices used

All prices are USD list prices for Canada Central (the Canada East prices are still to be confirmed) unless noted.

- SQL Database Single Basic, B DTU: 0.177 per day.
- Container Apps Standard: vCPU active 0.000034 per second, memory active 0.000004 per GiB-second, requests 0.40 per million.
- Container Apps free grant: the first 180,000 vCPU-seconds, 360,000 GiB-seconds, and 2 million requests per subscription per month.
- Blob Storage Hot LRS: data stored 0.02 per GB-month, write operations 0.055 per 10,000, read operations 0.0044 per 10,000.
- Log Analytics Analytics Logs: ingestion 2.76 per GB; the first 5 GB per month per billing account are free; 31 days of retention are included.
- Private Link standard private endpoint: 0.01 per hour and 0.01 per GB processed.
  The API lists these under the "Global" region group, not a specific region, so confirm them in the calculator.
- Azure DNS private zone: 0.50 per zone per month and 0.40 per million queries.

## Usage assumptions

- The service is active 100 hours per month and scales to zero the rest of the time.
- Traffic stays under 2 million requests per month.
- The file library stays near 5 GB.
- Logs stay near 1 GB per month.

## Items to confirm before provisioning

- The Retail Prices API lists an "Environment Management Hour" meter for Container Apps at 0.10 per hour.
  It was not included in the totals because it is unclear whether it applies to a workload profiles environment that uses only the Consumption profile.
  If it applies, it would add about 73 per month, so confirm it in the calculator first.
- Azure SQL Basic backup storage beyond the included amount is not in the estimate.
- The private endpoint hourly price was found only under "Global".
- Outbound data transfer from the content service is not in the estimate.

## Review

- Reviewed by:
- Date:
- Calculator link or export:
