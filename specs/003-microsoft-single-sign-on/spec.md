# Microsoft single sign-on

Source: the owner's request to configure single sign-on with Microsoft for the Directus content service, narrowed in an interview to one tenant, pre-created users only, local login kept, and the admin app as the only sign-in destination.

## Problem

People who manage content sign in to the content service with a separate email and password that the service stores itself.
The owner wants them to sign in with their Microsoft work account instead, so that access follows the owner's Microsoft tenant and no extra password has to be created or managed for it.
The service is public and the repository is public, so the sign-in must accept only the owner's tenant, must never create access automatically, and must not expose the Microsoft client secret in source, logs, or run summaries.

## Behavior

- The service's sign-in page offers a Microsoft sign-in option in addition to the existing email and password form.
- Choosing it sends the person to Microsoft to authenticate and returns them to the service's admin app, signed in.
- Only accounts from the owner's Microsoft tenant can complete sign-in; an account from any other tenant, or a personal Microsoft account, is refused and is not signed in.
- Sign-in succeeds only for a person who already exists in the service with the same email address; no user is created by signing in, and an account with no matching user is refused with no access.
- A person's access in the service is whatever role the owner has given their existing user; Microsoft sign-in grants no role of its own.
- The existing email and password sign-in stays available, so the owner can still sign in when Microsoft sign-in fails, and the first administrator is not required to use Microsoft.
- The service's public address is the only place sign-in returns to; no other return address is accepted, and the planned separate frontend is not a sign-in destination.
- The Microsoft client secret is supplied only through the same secret settings that already hold the other deployment secrets, is passed to the service as a secret, and never appears in source files, parameter files, outputs, logs, or run summaries.
- The non-secret values that identify the Microsoft application and tenant are kept in the committed parameter file, reviewed with the code, and recorded in one place.
- Deploying this change leaves existing users, content, and the email and password sign-in unchanged.
- A deployment before the owner's one-time Microsoft application setup is finished fails visibly or leaves Microsoft sign-in unavailable, and in either case does not stop email and password sign-in from working.
- The owner creates the Microsoft application registration, its return address, and its secret once, by documented steps that can be reviewed before they are run; no agent runs a command that changes the cloud environment or sees a real secret value.
- Removing a person's Microsoft account or their user in the service ends their ability to sign in with Microsoft.

## Acceptance criteria

- AC1: The sign-in page shows a Microsoft sign-in option alongside the email and password form.
- AC2: A person from the owner's tenant whose email matches an existing user completes Microsoft sign-in and lands signed in on the admin app with that user's existing role.
- AC3: A person from the owner's tenant whose email matches no existing user is refused, is not signed in, and no user is created.
- AC4: A person from a different tenant, or with a personal Microsoft account, is refused and is not signed in.
- AC5: Microsoft sign-in never changes a user's role or creates a user.
- AC6: Email and password sign-in still works after the change, including when Microsoft sign-in is unavailable or misconfigured.
- AC7: Sign-in returns only to the service's public address; a request asking to return anywhere else is refused.
- AC8: The Microsoft client secret is read only from the repository environment's secret settings, reaches the service as a secret, and a search of the repository and of a deployment run's output finds no real value.
- AC9: The non-secret Microsoft application and tenant identifiers are read only from the committed parameter file.
- AC10: A deployment with the Microsoft secret unset or wrong fails visibly or disables only Microsoft sign-in, and the service stays reachable with email and password sign-in working.
- AC11: Existing users and content are unchanged after the change is deployed.
- AC12: The owner's setup steps are documented and reviewable before they are run, and cover creating the application registration, its return address, and its secret, and recording the secret in the repository environment.
- AC13: The repository's documented checks pass, and any criterion that needs a live Microsoft tenant is marked unproven until verified in a real deployment.

## Out of scope

- Signing in from the planned Vercel frontend, and any return address other than the service's own.
- Creating users automatically, mapping Microsoft groups to roles, and any default role for new users.
- Disabling email and password sign-in.
- Guest accounts from other tenants and personal Microsoft accounts.
- Other sign-in providers.
- Creating the Microsoft application registration from automation; the owner does it by hand.
- Defining Directus roles and permissions.
- Narrowing the deployment identity's rights or other changes to the deployment pipeline.

## Open questions

- What is the exact return address the Microsoft application must register, given that the service's public address is the generated domain and may change if the environment is recreated?
- Should the service refuse a person whose Microsoft email differs in case from the user's stored email, or treat them as the same person?
- Should the owner rotate the Microsoft client secret on a schedule, and if so how is the next secret recorded without a failed deployment?
- Which Microsoft-supplied claim identifies a person when their email changes, and should a changed email lock them out until the owner updates their user?
