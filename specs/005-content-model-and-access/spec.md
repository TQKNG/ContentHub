# Content model and access

Source: the owner's requests to manage the content of the Portfolio, and of any application added later, in the one content service, with media kept in the content service's own central storage, and with the content structure defined in the repository.
The owner answered the planning questions in conversation instead of an interview, and confirmed the resulting defaults in review.
Publishing to other platforms is specified separately; this specification covers what is stored, who can see it, and how that is kept in the repository.

## Problem

The content service runs, but it holds no content structure.
The Portfolio's blog posts are files in the Portfolio's own repository, its images sit in a storage account that belongs to the Portfolio, and its publishing to DEV is a workflow that lives there.
Each new application would repeat that, with its own copy of the content, the images, and the sync.

The owner needs one place that manages the content of every application, now and later, with the media stored once, centrally, and with each application able to read only its own published content.
Adding an application should be a matter of adding data, not rebuilding the structure.

The repository also says the content service owns its structure and the repository holds none, so today the structure cannot be reviewed, repeated on an empty instance, or restored after a loss.

## Behavior

- The content service keeps a registry of applications.
  Each entry has a name, a short name that is unique, a public address, a preview address, an address that triggers a rebuild of that application, and its non-secret settings.
  The Portfolio is the first entry.
- Posts and projects each belong to exactly one application.
  Two applications may use the same short title in their addresses; one application may not use it twice.
- A post has a title, address name, summary, body, cover image with a text description, category, tags, up to four DEV tags, an optional series, an editorial publication date,, and a status of draft, ready, published or archived.
- A project has a title, subtitle, address name, year, role, hero image, body, technologies, links, an order, and the same status values.
- The owner's profile is one shared record that every application can read.
  It is the only shared content; posts and projects are never shared.
- The structure also records the places content is published to, the schedules for publishing, and one publication record per content item per place, with its status, outside identifier, outside address, number of attempts and last error.
  A content item can be published to a place at most once.
  This specification stores these records; the behavior that acts on them is specified separately.
- Every record in every collection records who created it, when it was created, who last changed it, and when, filled in automatically and not editable.
- Media is stored in the content service's own central storage and referenced from content as files, not as outside addresses.
  Files are organized in folders per application and per content item.
  Files in the public folder can be loaded without signing in, through the content service's own address for now, and files elsewhere cannot.
- Each application reads through its own read-only account.
  That account sees only its application's published posts and projects, the profile, and public files.
  It cannot see drafts, ready or archived items, the places, schedules or publications, or the rebuild address of any application.
- Each application also has a preview account that can additionally see that application's drafts and nothing of other applications.
- Each editor is assigned to one or more applications.
  Assignments are made and changed in the content service's own administration.
  An editor can create and change the content and files of the assigned applications only, and cannot see the content or files of the others.
  The owner has full access.
- A visitor who is not signed in can read no content, only public files.
- Adding another application needs only data: a registry entry, its two accounts, and its folders.
  Adding a new kind of content for one application needs one new collection that follows the same conventions, and no change to the existing ones.
- The content structure and the access rules are kept in the repository as reviewable files.
  They can recreate the structure and the access rules on an empty instance, and applying them again to an existing instance changes nothing and leaves content untouched.
  An agent may apply them to the live instance, but only in a session the owner starts for that purpose, through a dedicated account that the owner can revoke at any time, and only after the owner has approved the change.
- The project's own instructions are updated, with the owner's approval, to say that the repository now holds the content structure and the access rules; they no longer say it holds none.
- No secret, access token, or key is stored in the repository or in content.
- Existing users, Microsoft sign-in, email and password sign-in, and the deployed infrastructure are unchanged.

## Acceptance criteria

- AC1: On an empty instance, applying the repository's definitions creates the registry, posts, projects, profile, places, schedules and publications with the fields described above.
- AC2: Every collection has the four automatic record-keeping fields, they are filled in on create and on change, and an editor cannot modify them.
- AC3: Two posts in different applications can share an address name; a second post with the same address name in the same application is refused.
- AC4: A second publication record for the same content item and the same place is refused.
- AC5: The Portfolio's read account lists only the Portfolio's published posts and projects and the profile; draft, ready and archived items and other applications' content are not returned.
- AC6: With a second test application added, its read account cannot see the Portfolio's content and the Portfolio's account cannot see the test application's.
- AC7: A read account cannot read places, schedules, publications, or the rebuild address of any application.
- AC8: A preview account lists its own application's drafts and nothing from other applications.
- AC9: An editor assigned to the Portfolio can create and change Portfolio content and cannot see or change another application's content or files; an editor assigned to two applications can work in both.
- AC10: A request that is not signed in cannot read any content collection, can load a file in the public folder, and cannot load a file outside it.
- AC11: A file uploaded through the content service is stored in the central storage and is referenced as a post's cover image.
- AC12: Adding the second test application needs no change to the repository's structure files, only data.
- AC13: Applying the definitions twice in a row leaves the instance and its content unchanged on the second run.
- AC14: No secret, token or key appears in the repository's definitions or in the seeded data, and the account used to apply them can be revoked without affecting any other account.
- AC15: Existing users and their sign-in methods, and the deployed infrastructure, are unchanged after the definitions are applied.
- AC16: The project's instructions state that the repository holds the content structure and access rules, and no longer say that it holds none.
- AC17: The repository's documented checks pass, and criteria that need a live instance, real accounts, or the live storage are marked unproven until they are run against it.

## Out of scope

- The behavior that publishes content, runs schedules, retries, notifies, or calls other platforms, including DEV and the rebuild of an application.
- Importing the Portfolio's existing posts and images, changing the Portfolio to read from the content service, and retiring its current publishing workflow.
- Moving the Portfolio's project images and video.
- Brand and design data, a page builder, testimonials, contact form submissions, translations, analytics, and recurring schedules.
- Different content for different platforms from the same item.
- A content delivery network in front of the media, and changes to the storage account or the deployment pipeline.
- A separate production environment.

## Open questions

None. The owner confirmed the earlier defaults in review. Whether the current database enforces the two uniqueness rules is checked by AC3 and AC4 and stays unproven until run against the live instance.
