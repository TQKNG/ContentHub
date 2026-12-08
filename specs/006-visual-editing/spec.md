# Visual editing

Source: TQKNG/ContentHub#20, which asks the content service to let its studio frame the Portfolio preview so the Directus Visual Editor works, and TQKNG/Portfolio#17, the Portfolio side of the same feature.
The owner asked for the change without an interview, so the decisions marked "assumed" below are defaults for the owner to confirm in review.

## Problem

Editors want to click content on a preview of the Portfolio site and edit it in place, using the Visual Editor in the Directus studio.
The Visual Editor shows the site inside a frame in the studio.
The studio's browser security policy only lets it frame its own pages, so the browser refuses to show the Portfolio preview, and the Visual Editor cannot be used.
The Portfolio side is already built and waits only on this change.

## Behavior

- The studio can frame two addresses besides its own pages: the Portfolio preview site at `https://staging.khanhng.com`, and a local development server at `http://localhost:8080`.
- No other new address can be framed.
- What the studio could frame before, its own pages and in-browser generated content, it can still frame (assumed).
- Every other part of the studio's browser security policy is unchanged: which scripts and workers it runs, where it connects, and which sites may frame the studio.
- The studio, email and password sign-in, and Microsoft sign-in keep working.
- The service does not start accepting browser requests from other sites; its cross-origin request rules stay as they are, because the Portfolio preview reaches the content through its own server and talks to the studio only through messages between the frame and the page.
- The owner's steps are written down: enable the Visual Editor in the studio, add the two addresses, and set the Portfolio's public and preview addresses on its registry entry.
- The allowed addresses are reviewed values in the repository, not secrets and not settings made by hand.

## Acceptance criteria

- AC1: The definitions allow framing exactly `https://staging.khanhng.com` and `http://localhost:8080` as new addresses, plus what the studio could frame before.
- AC2: The definitions set no other browser security directive and no cross-origin request rule.
- AC3: After a deployment, the security policy header on `https://cms.khanhng.com` lists both allowed frame addresses.
- AC4: After a deployment, the script, worker, connect and frame-ancestors directives of that header are the same as before.
- AC5: After a deployment, the studio's Visual Editor shows the Portfolio preview, and clicking an editable element opens it for editing.
- AC6: After a deployment, the studio, email and password sign-in, and Microsoft sign-in still work.
- AC7: The owner's steps cover enabling the Visual Editor, adding both addresses, and setting the Portfolio's public and preview addresses, in order.
- AC8: The repository's documented checks pass, and criteria that need a live deployment are marked unproven until one.

## Out of scope

- Changes to the Portfolio repository.
- Response caching in Directus.
- Changing the cross-origin request rules.
- A separate preview address such as `preview.khanhng.com`; moving the preview there needs a new allowed address.
- Framing by addresses other than the two above, including Vercel preview deployments.

## Open questions

- Should the studio keep framing its own pages and in-browser generated content (assumed), or only the two new addresses?
- Should the local development address stay allowed on the deployed service (assumed, as the issue asks), given that it lets any page served from that port on an editor's machine be framed?
