# Changesets

This folder holds [changesets](https://github.com/changesets/changesets): one Markdown
file per pending change, declaring which packages bump and by how much.

- Add one with `pnpm changeset` (pick packages + bump type, write a summary).
- All `@motioncore/*` packages are **fixed** together (they ship as one product in
  lockstep), so any changeset bumps them to the same version.
- The example and the test harness are private/ignored and never published.
- `pnpm version-packages` consumes the changesets into version bumps + CHANGELOGs;
  `pnpm release` builds and publishes.
