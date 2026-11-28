---
name: spec
description: Interview the requester and write a reviewable specification for a non-trivial feature or large change. Do not use for small edits or bug fixes.
---

# Write a feature specification

1. Read the repository instructions and inspect the current working tree, relevant project guidance, and affected code before asking questions.
   Preserve existing work.
2. Interview the requester about the problem, affected people, desired behavior, boundaries, edge cases, and evidence of success.
   Ask no more than five questions at a time.
   Ask only for decisions that repository evidence cannot answer.
   Continue the interview when material uncertainty remains, especially for large or vague work.
3. Use the path the requester specifies.
   Otherwise, choose the next unused three-digit number under `specs/` and a short descriptive slug.
   Never overwrite an existing specification.
4. Write `spec.md` with exactly these sections after one title: `Problem`, `Behavior`, `Acceptance criteria`, `Out of scope`, and `Open questions`.
   Number each testable acceptance criterion `AC1`, `AC2`, and so on.
   State unresolved decisions in `Open questions` instead of guessing.
   Keep file names, commands, tools, and technology choices out of the specification; those belong in the implementation plan.
5. Review the specification against the interview and repository evidence.
   Run the repository's documented check when it applies and report any check that is unavailable.
   Show the requester the specification for human review.
   Stop without planning or implementing the change.
