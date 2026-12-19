# Changelog

All notable changes to the AppEndO platform are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
for platform releases published on [AppEndO-Release](https://github.com/mirshahreza/AppEndO-Release/releases).












## [0.0.47] - 2026-11-28

### Fixed

- Gate export parity and expose UI artifact digest

## [0.0.46] - 2026-11-28

### Fixed

- Strip insights dashboard query params from members-all URLs

## [0.0.45] - 2026-11-28

### Added

- Reorganize asset paths and enhance favicon handling
- Add introductory text for members list in Arabic and English
- Enhance designer functionality and improve API interactions
- Enhance database procedures for member management and meeting instances
- Update identity gap documentation and enhance database procedures
- Implement new procedures for member resolution and meeting management
- Enhance database procedures and documentation for geo responsibility and member management
- optional-product identity vs Built repo pipeline
- optional-product linux runtime tar + copy-only server deploy

### Changed

- Merge branch 'main' of https://github.com/mirshahreza/AppEndO
- Install the second DTA recommendation set on optional-product boot.
- Speed up optional-product member reads at ~400k rows.
- Enhance member data retrieval and introduce new procedures
- Enhance profile navigation and loading metrics
- Enhance member portal functionality and update documentation
- Update member portal details and clarify identity gap documentation
- Update identity gap documentation and enhance member portal details
- Style(auth): enhance login page layout and responsiveness
- Prepare platform v0.0.40 for deploy
- Bump platform v0.0.36 for deploy seed release
- Gitignore appendo-optional-product-built-staging

### Fixed

- 404 missing hashed assets and stop PWA precaching index.html
- Optimize DTA boot SQL to prevent startup failures
- Defer DTA boot SQL and cut v0.0.44 for deploy health
- Keep legacy reads on MembersV2 names (#96)
- Update package page loading logic and improve asset attribution timestamp
- Ship source/workspace on deploy; seed all edge layers
- Enhance data API workspace synchronization during deployment
- Integrate designer deployment source into build process
- Always overlay full registry snapshot; detect drift on boot
- Re-exec deploy script from release bundle on each deploy
- Persistent workspace outside release; stop carry stale tree
- Skip dev registry copy on copy-only republish boot
- Stop shipping stale workspace; stamp release-info on build
- Enhance optional-product registry and designer synchronization from release snapshots
- Sync optional-product designer layouts from release source
- Sync optional-product registry from release, avoid stale workspace carry
- Carry source/node_modules on optional-product releases
- Built remote default and git cache reclone
- Build dist only in sibling AppEndO-optional-product-Built
- Do not strip src/features/logs from optional-product snapshot
- Push-appendo-optional-product runs full identity+built pipeline
- Git sync deploy without Docker or release tar
- Update assets attribution timestamp to reflect latest deployment
- Use SSH git remote for optional-product copy-only deploy

## [0.0.34] - 2026-11-25

### Added

- Add GitHub Actions workflow for optional-product deployment
- Add `clone:ensure-dev` script and update documentation

### Changed

- Ship copy-only optional-product deploy script on export

### Fixed

- Enhance optional-product registry seeding and update timestamps
- Update data source IDs and timestamps in edge models
- Ensure packages-storage graph.json paths on upgrade
- Update deployment script and configuration
- Update assets attribution timestamp
- Republish optional-product portal shell when package is installed

## [0.0.33] - 2026-11-24

### Changed

- Release cut (no merged subjects captured in range).

## [0.0.32] - 2026-11-24

### Fixed

- Resolve optional-product SQL paths from install dir on release trees

## [0.0.31] - 2026-11-24

### Fixed

- Chdir to source/ during bootstrap package install

## [0.0.30] - 2026-11-24

### Added

- Enhance deployment process with package sync and root resolution

### Changed

- Update favicon and PWA icon; refresh assets attribution timestamp

## [0.0.29] - 2026-11-24

### Added

- Enhance culture resolution and update branding

### Fixed

- Unblock P5 on Windows and generic .env.example (#95)

## [0.0.28] - 2026-11-24

### Fixed

- Fail incomplete optional-product export and keep reused package versions (#94)

## [0.0.27] - 2026-11-24

### Added

- Release info panel and changelog (#93)
- Choose the site root redirect per deploy (#89)

### Changed

- Compression, incremental export, UI cache, snapshot trim (#92)
- Reuse optional-product UI pages, Vite dist, and server node_modules (#88)

### Fixed

- Resolve release paths for optional-product SQL install and PWA assets (#91)
- Fix HTTP deploy auth cookies and install status gate. (#90)

## [0.0.12] - 2026-11-22

### Added

- GitHub Issues–only community contact (SECURITY, CONTRIBUTING, Code of Conduct); security and conduct issue templates; blank unsolicited issues disabled.

### Changed

- Public OSS release gate scans the full release tree for cookie jars, `.env`, and session token material; snapshot excludes cookie files at any path depth.
- Unified release tag helpers: `release/vX.Y.Z` (private monorepo) vs `vX.Y.Z` (AppEndO-Release).

## [0.0.11] - 2026-11-21

### Added

- Vertical product member social screen management (APIs, queues, localization) and ETL sync for social screen months.
- Vertical product payment documents filters (document ID, grant period, legacy filter panel improvements).
- Unified portal route loading (logo + orbital ring) and related UI standards updates.

### Changed

- Vertical product meetings SQL/UI for attendee management and member picker dialogs.
- Release-cut clone dev port expectations in snapshot tests (optional-product profile on port 3200).

## [0.0.10] - 2026-11-15

### Added

- Release-cut server deploy tooling (incremental deploy scripts, deploy target examples, RCUT-9 documentation).
- optional-product meetings and courses/activities UI and workflow refinements.

### Fixed

- Exclude `.appendo-clone-work` from release source snapshots.

## [0.0.9] - 2026-11-12

### Fixed

- Package pack SQL login preference during release cut on Windows clone environments.

## [0.0.8] - 2026-11-12

### Fixed

- Package pack SQL for release cut on Windows clone login.

## [0.0.7] - 2026-11-12

### Added

- Release-cut P9 clone database structure sync.

### Changed

- Clone edge model `dataSourceId` and schema fingerprint updates for optional-product clone line.

## [0.0.6] - 2026-11-11

### Added

- Release-cut clone profiles, headless provision, and `APPENDO_SETTINGS_PATH` support for clone dev/ETL.
- optional-product message audit portal, and record event logging.

### Changed

- SQL Server clone recommended settings templates and identity interaction states.

## [0.0.5] - 2026-11-09

### Fixed

- optional-product package zip SQL install order with parity gate.
- optional-product registration file sync procedure coverage for DB object audit.

### Changed

- Sidebar logo alignment; package artifact refresh.

## [0.0.4] - 2026-11-09

### Added

- `appendo-operator-run` skill for local dev/testing menus.
- optional-product ETL and schema enhancements for electoral geo, courses, and meetings.
- Updated AppEndO logo branding assets.

## [0.0.3] - 2026-11-08

### Fixed

- Public export assemble `cutVersions` definition.
- Platform build snapshot excludes `dist/release-cut`; cut artifacts stored outside `dist`.
- Dist copy for P6 under legacy run directory layout.

## [0.0.2] - 2026-11-08

### Added

- Public release tree assembly (`source/`, `dist/`) and public README generation.
- Local release-cut orchestrator documentation (Persian operator menu).

### Fixed

- Release-cut Windows npm spawn, optional test pillars, and platform build heap/resilience.
- optional-product Arabic spelling and RTL public portal About dialog.

### Changed

- Repository rename / branding continuity (`RepoRename`).

## [0.0.1] - 2026-11-08

### Added

- Local release-cut orchestrator (`npm run release:cut`) and operator skill entry point.
- Initial public OSS release pipeline groundwork (`p-130`).

### Changed

- optional-product package parity, ETL commands, member list filters, geo responsibility, and related studio features shipping with the first cut.

[0.0.12]: https://github.com/mirshahreza/AppEndO-Release/compare/v0.0.10...v0.0.12
[0.0.10]: https://github.com/mirshahreza/AppEndO-Release/compare/v0.0.9...v0.0.10
[0.0.9]: https://github.com/mirshahreza/AppEndO-Release/compare/v0.0.5...v0.0.9
[0.0.5]: https://github.com/mirshahreza/AppEndO-Release/compare/v0.0.4...v0.0.5
[0.0.4]: https://github.com/mirshahreza/AppEndO-Release/compare/v0.0.3...v0.0.4
[0.0.3]: https://github.com/mirshahreza/AppEndO-Release/compare/v0.0.2...v0.0.3
[0.0.2]: https://github.com/mirshahreza/AppEndO-Release/compare/v0.0.1...v0.0.2
[0.0.1]: https://github.com/mirshahreza/AppEndO-Release/releases/tag/v0.0.1