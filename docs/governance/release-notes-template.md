# Release notes template

Copy this section into [CHANGELOG.md](../../CHANGELOG.md) or AppEndO-Release notes for a tagged version. Replace placeholders.

```markdown
## [X.Y.Z] — YYYY-MM-DD

### Summary

One paragraph: theme of the release (stability, package, vertical app, platform feature).

### Added

- …

### Changed

- …

### Fixed

- …

### Security

- … (or "None.")

### Breaking / migrations

- … (or "None — greenfield installs use install wizard.")

### Packages

- Package id@version — short note

### Documentation

- Link notable doc pack updates (`docs/product/`, how-tos, …)

### Upgrade notes

1. Backup control-plane DB and `settings.json`
2. `npm install` / deploy new `dist/server.cjs`
3. Run migration scripts if listed
4. Verify `GET /api/ready`
5. Smoke critical portals and studio pages

### CI / quality (engineering)

Local `npm run ci:local` results for merge commit:

| Check | Result |
| --- | --- |
| Typecheck | pass/fail |
| Unit + guards | pass/fail |
| Build | pass/fail |
| Model columns | pass/fail |
| SQL Server e2e | pass/fail |
| Prod startup | pass/fail |

### Contributors

- Thanks …
```

## Related

- [doc-maintenance.md](./doc-maintenance.md)
- [../release/appendo-release.md](../release/appendo-release.md)