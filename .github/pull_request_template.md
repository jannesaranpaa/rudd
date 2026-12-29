<!--
The PR description explains WHAT the feature is and WHY.
The commits explain HOW it got there.
PRs are merged with a merge commit (no squash), so keep commits atomic and
use Conventional Commits.
-->

## What

<!-- What this PR adds or changes, from the user's or developer's point of view. -->

Closes #

## Why

<!-- The motivation, and any decisions or trade-offs a reviewer should know. -->

## Reviewer notes

<!-- Anything left out on purpose, follow-ups, risky spots, screenshots or Storybook links for UI. -->

## Checklist

- [ ] Code is documented literately (module, type and function docs explain what and why)
- [ ] API changes have full `utoipa` docs, and `just openapi` was run
- [ ] Every user-visible string is in both `en.json` and `fi.json`
- [ ] New components have stories (light and dark) and tests
- [ ] Integration tests cover the logic, and e2e tests cover touched journeys
- [ ] `just check` passes locally
