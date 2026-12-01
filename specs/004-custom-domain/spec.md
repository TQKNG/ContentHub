# Custom domain

Source: the owner's request to serve the Directus content service at `cms.khanhng.com`, defined in the repository, with the Directus license linked to the new address and Microsoft sign-in following it.
The owner declined an interview, so the decisions marked "assumed" below are defaults for the owner to confirm in review.

## Problem

The content service answers only at a long generated address.
The owner has set up the name `cms.khanhng.com` by hand in the cloud portal, and moved the service's public address to it by hand, but none of that is in the repository.
The next deployment from the repository would reset the public address and may drop the name and its certificate, which also breaks the Directus license, because the license is bound to the public address, and Microsoft sign-in, because its return address is built from the public address.
The owner needs the name, its certificate, the public address, the license binding, and the Microsoft return address to agree and to survive every deployment.

## Behavior

- The service is reachable over an encrypted connection at `cms.khanhng.com` with a certificate issued and renewed for that name without a stored certificate or key.
- The service's public address is `https://cms.khanhng.com`; the administration app, redirects after sign-in, and Microsoft sign-in all use it.
- The name and its non-secret settings are kept in one place in the reviewed parameter file, and no real secret is added.
- A deployment keeps the name bound and the certificate attached on every run, and does not drop them.
- The generated address keeps reaching the service (assumed), but sign-in and redirects work only on the custom name.
- A deployment made while the name's DNS records are missing or wrong fails visibly and changes nothing (assumed), rather than deploying without the name.
- The DNS records stay with the owner in the DNS provider and are not created by the deployment; the name points at the service's address with the provider's proxy off (assumed), plus the ownership verification record.
- The Directus license is linked to the new public address by a documented owner step after the first deployment with the new address (assumed), and the deployment never stores or prints the license key beyond today's handling.
- The Microsoft application's return address for the custom name is added by the owner by documented steps before the deployment that changes the public address; the old return address stays registered until the new one is confirmed.
- Existing users, content, and email and password sign-in are unchanged.
- The deployment summary shows the custom address as the service's public address, and the check after deployment tests the custom address.
- The first deployment that adds the name can complete even though the certificate cannot exist before the name is attached.

## Acceptance criteria

- AC1: After a deployment, `https://cms.khanhng.com` answers with a valid certificate issued for that name and a success or redirect response.
- AC2: The service's public address, as configured, is `https://cms.khanhng.com`, and the administration app and redirects after sign-in work on it.
- AC3: A signed-in Microsoft login on the custom address succeeds for an existing user and is refused for an unknown account, as before.
- AC4: Two consecutive deployments leave the name bound and the certificate attached, with no manual step between them.
- AC5: The name appears only in the committed parameter file, and no secret, key, or certificate value is added to the repository.
- AC6: A deployment with the name's DNS records missing fails with a visible reason and changes nothing.
- AC7: The generated address still reaches the service after the change.
- AC8: The setup steps cover the DNS records, the Microsoft return address, and the license re-link, can be reviewed before they are run, and state the order.
- AC9: The Directus license shows as active for the custom address after the documented owner step.
- AC10: The deployment summary lists the custom address, and the post-deployment check requests it.
- AC11: Existing users, content, and email and password sign-in are unchanged after the change.
- AC12: The repository's documented checks pass, and criteria that need the real name, DNS, certificate, or license are marked unproven until a live deployment.

## Out of scope

- Creating or changing DNS records from the deployment, and any DNS provider other than the owner's current one.
- Putting a proxy or content delivery network in front of the service.
- Bring-your-own certificates and apex or wildcard names.
- Redirecting or retiring the generated address.
- More than one custom name.
- Changing the license plan or its activation limit.
- The planned separate frontend.

## Open questions

- Should the generated address keep answering (assumed) or redirect to the custom name?
- Should a missing DNS record fail the deployment (assumed) or skip the name with a warning?
- Is the proxy-off DNS setup (assumed) acceptable, or must the provider's proxy stay on?
- Should the old Directus license activation be released first, or left until support or the limit requires it?
- Can the certificate be created in the same deployment that attaches the name, or must it take two deployments?
