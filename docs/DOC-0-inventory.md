# DOC-0 — Markdown inventory (generated)

Generated: 2026-12-10

Run `node scripts/ci/doc-0-inventory.mjs` to refresh. Dispositions: `scripts/ci/doc-0-disposition.json`.

## Summary

- Repository root `.md` files: **8**
- `docs/`: **350**
- `specs/`: **69**
- Disposition — keep: **422**, merge: **1**, deprecate: **4**

## Disposition table (keep / merge / deprecate)

| Path | Action | Canonical / target | Note |
| --- | --- | --- | --- |
| `AGENTS.md` | keep | — | AI agent hub |
| `CHANGELOG.md` | keep | — | Release history |
| `CLAUDE.md` | keep | — | Pointer to AGENTS.md |
| `CODE_OF_CONDUCT.md` | keep | — | Community governance |
| `CONTRIBUTING.md` | keep | — | Contributor entry |
| `README.md` | keep | — | Product README |
| `SECURITY.md` | keep | — | Security reporting |
| `document.md` | merge | docs/product/overview.md | Legacy product essay |
| `docs/ai/CODEBASE_INDEX.md` | keep | — | Review in next DOC pass |
| `docs/analysis/component-designer-complete-analysis-fa.md` | deprecate | docs/archive/ | Historical |
| `docs/analysis/theme-options-catalog-review-fa.md` | deprecate | docs/archive/ | Historical |
| `docs/analysis/theme-options-research-fa.md` | deprecate | docs/archive/ | Historical |
| `docs/appendo-architecture.md` | keep | — | Review in next DOC pass |
| `docs/appendo-features.md` | keep | — | Review in next DOC pass |
| `docs/architecture/artifacts.md` | keep | — | Architecture contracts |
| `docs/architecture/control-plane-vs-edge.md` | keep | — | Architecture contracts |
| `docs/architecture/experience-routing.md` | keep | — | Architecture contracts |
| `docs/architecture/identity-engine.md` | keep | — | Architecture contracts |
| `docs/architecture/multi-node-deployment.md` | keep | — | Architecture contracts |
| `docs/architecture/navigation-v2-adr.md` | keep | — | Architecture contracts |
| `docs/architecture/package-binding-resolver.md` | keep | — | Architecture contracts |
| `docs/architecture/runtime-workflow.md` | keep | — | Architecture contracts |
| `docs/architecture/schema-ddl-inventory.md` | keep | — | Architecture contracts |
| `docs/architecture/settings-scopes.md` | keep | — | Architecture contracts |
| `docs/architecture/system-extensions.md` | keep | — | Architecture contracts |
| `docs/architecture/ui-fluent2-audit.md` | keep | — | Architecture contracts |
| `docs/architecture/vertical-boundaries.md` | keep | — | Architecture contracts |
| `docs/architecture/vibe-coding-benchmarks.md` | keep | — | Architecture contracts |
| `docs/architecture/workflow-designer-frontend-wiring.md` | keep | — | Architecture contracts |
| `docs/architecture/zed-lessons-for-appendo.md` | keep | — | Architecture contracts |
| `docs/archive/component-designer/component-designer-dev.md` | keep | — | Review in next DOC pass |
| `docs/archive/component-designer/user-guide.md` | keep | — | Review in next DOC pass |
| `docs/archive/internal/vibe-coding-howto-fa.md` | keep | — | Review in next DOC pass |
| `docs/backlog/api-exposure-and-rate-limit-plan.md` | deprecate | https://github.com/mirshahreza/AppEndO/issues | Use issues |
| `docs/compare/competitive-landscape.md` | keep | — | Positioning pack |
| `docs/compare/decision-matrix.md` | keep | — | Positioning pack |
| `docs/compare/positioning-one-pager.md` | keep | — | Positioning pack |
| `docs/deploy/appendo-cli.md` | keep | — | Review in next DOC pass |
| `docs/deploy/branch-protection.md` | keep | — | Review in next DOC pass |
| `docs/deploy/private-vertical-copy-only-deploy.md` | keep | — | Review in next DOC pass |
| `docs/deploy/private-vertical-github-pull.md` | keep | — | Review in next DOC pass |
| `docs/deploy/private-vertical-zero-downtime.md` | keep | — | Review in next DOC pass |
| `docs/deploy/http-production.md` | keep | — | Review in next DOC pass |
| `docs/deploy/manual-script-triage.md` | keep | — | Review in next DOC pass |
| `docs/deploy/root-redirect.md` | keep | — | Review in next DOC pass |
| `docs/dev/local-two-node-gate.md` | keep | — | Review in next DOC pass |
| `docs/developer/ai-and-mcp-dev.md` | keep | — | Developer onboarding |
| `docs/developer/architecture-overview.md` | keep | — | Developer onboarding |
| `docs/developer/auto-crud-dev.md` | keep | — | Developer onboarding |
| `docs/developer/coding-standards.md` | keep | — | Developer onboarding |
| `docs/developer/deployment.md` | keep | — | Developer onboarding |
| `docs/developer/faq-dev.md` | keep | — | Developer onboarding |
| `docs/developer/getting-started.md` | keep | — | Developer onboarding |
| `docs/developer/plugins-dev.md` | keep | — | Developer onboarding |
| `docs/developer/project-structure.md` | keep | — | Developer onboarding |
| `docs/developer/server-functions-dev.md` | keep | — | Developer onboarding |
| `docs/developer/testing.md` | keep | — | Developer onboarding |
| `docs/DOC-0-inventory.md` | keep | — | Review in next DOC pass |
| `docs/endo/decision-log.md` | keep | — | Review in next DOC pass |
| `docs/endo/dynamic-code-surfaces-reference.md` | keep | — | Review in next DOC pass |
| `docs/endo/OVERNIGHT-REPORT.md` | keep | — | Review in next DOC pass |
| `docs/endo/reality-audit.md` | keep | — | Review in next DOC pass |
| `docs/endo/workflow-engine-20-scenario-challenge.md` | keep | — | Review in next DOC pass |
| `docs/governance/deprecated-docs-index.md` | keep | — | Doc governance |
| `docs/governance/doc-maintenance.md` | keep | — | Doc governance |
| `docs/governance/glossary.md` | keep | — | Doc governance |
| `docs/governance/release-notes-template.md` | keep | — | Doc governance |
| `docs/guides/identity-providers-runbook.md` | keep | — | Review in next DOC pass |
| `docs/how-to/ai-assistant/confirm-agent-destructive-action.md` | keep | — | Task HowTos |
| `docs/how-to/ai-assistant/open-ai-panel.md` | keep | — | Task HowTos |
| `docs/how-to/ai-assistant/resume-ai-session.md` | keep | — | Task HowTos |
| `docs/how-to/ai-assistant/select-agent-capabilities.md` | keep | — | Task HowTos |
| `docs/how-to/ai-assistant/start-new-ai-chat.md` | keep | — | Task HowTos |
| `docs/how-to/ai-assistant/switch-ai-mode-plan-ask-agent.md` | keep | — | Task HowTos |
| `docs/how-to/ai-assistant/view-ai-trace-or-tool-calls.md` | keep | — | Task HowTos |
| `docs/how-to/auth/change-own-password.md` | keep | — | Task HowTos |
| `docs/how-to/auth/delete-own-account.md` | keep | — | Task HowTos |
| `docs/how-to/auth/forgot-password.md` | keep | — | Task HowTos |
| `docs/how-to/auth/login.md` | keep | — | Task HowTos |
| `docs/how-to/auth/logout.md` | keep | — | Task HowTos |
| `docs/how-to/auth/register.md` | keep | — | Task HowTos |
| `docs/how-to/auth/reset-password.md` | keep | — | Task HowTos |
| `docs/how-to/auth/revoke-a-session.md` | keep | — | Task HowTos |
| `docs/how-to/auth/revoke-all-sessions.md` | keep | — | Task HowTos |
| `docs/how-to/auth/verify-email.md` | keep | — | Task HowTos |
| `docs/how-to/auth/view-active-sessions.md` | keep | — | Task HowTos |
| `docs/how-to/auth/view-my-audit-logs.md` | keep | — | Task HowTos |
| `docs/how-to/auto-crud/auto-crud-configure-routes.md` | keep | — | Task HowTos |
| `docs/how-to/auto-crud/auto-crud-create-functions-from-wizard.md` | keep | — | Task HowTos |
| `docs/how-to/auto-crud/auto-crud-pick-schema-table.md` | keep | — | Task HowTos |
| `docs/how-to/auto-crud/auto-crud-preview-generated-code.md` | keep | — | Task HowTos |
| `docs/how-to/auto-crud/launch-auto-crud-wizard.md` | keep | — | Task HowTos |
| `docs/how-to/base-info/create-base-info-entry.md` | keep | — | Task HowTos |
| `docs/how-to/base-info/delete-base-info-entry.md` | keep | — | Task HowTos |
| `docs/how-to/base-info/edit-base-info-entry.md` | keep | — | Task HowTos |
| `docs/how-to/base-info/expand-collapse-base-info-tree.md` | keep | — | Task HowTos |
| `docs/how-to/base-info/reorder-base-info-tree.md` | keep | — | Task HowTos |
| `docs/how-to/base-info/search-base-info.md` | keep | — | Task HowTos |
| `docs/how-to/cache/clear-logs.md` | keep | — | Task HowTos |
| `docs/how-to/cache/export-logs.md` | keep | — | Task HowTos |
| `docs/how-to/cache/filter-application-logs.md` | keep | — | Task HowTos |
| `docs/how-to/cache/flush-all-cache.md` | keep | — | Task HowTos |
| `docs/how-to/cache/flush-cache-namespace.md` | keep | — | Task HowTos |
| `docs/how-to/cache/open-cache-settings-modal.md` | keep | — | Task HowTos |
| `docs/how-to/cache/view-application-logs.md` | keep | — | Task HowTos |
| `docs/how-to/cache/view-cache-stats.md` | keep | — | Task HowTos |
| `docs/how-to/chat-history/create-my-api-connection.md` | keep | — | Task HowTos |
| `docs/how-to/chat-history/customize-dashboard-widgets.md` | keep | — | Task HowTos |
| `docs/how-to/chat-history/delete-chat-session.md` | keep | — | Task HowTos |
| `docs/how-to/chat-history/open-chat-session-detail.md` | keep | — | Task HowTos |
| `docs/how-to/chat-history/view-chat-history.md` | keep | — | Task HowTos |
| `docs/how-to/chat-history/view-dashboard.md` | keep | — | Task HowTos |
| `docs/how-to/chat-history/view-my-apis.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/add-component-from-palette.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/create-new-layout.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/delete-layout.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/duplicate-layout.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/edit-component-properties.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/edit-layout-canvas.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/edit-style-class-names.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/export-layout-to-git.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/how-to-bind-component-data.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/how-to-connect-api-binding.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/how-to-customize-layout-grid-columns.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/open-component-designer.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/preview-layout.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/publish-layout.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/rename-layout.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/save-layout-draft.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/search-palette-components.md` | keep | — | Task HowTos |
| `docs/how-to/component-designer/undo-redo-designer-changes.md` | keep | — | Task HowTos |
| `docs/how-to/data-sources/create-data-source.md` | keep | — | Task HowTos |
| `docs/how-to/data-sources/delete-data-source.md` | keep | — | Task HowTos |
| `docs/how-to/data-sources/edit-data-source.md` | keep | — | Task HowTos |
| `docs/how-to/data-sources/filter-sort-data-sources-grid.md` | keep | — | Task HowTos |
| `docs/how-to/data-sources/test-all-data-sources.md` | keep | — | Task HowTos |
| `docs/how-to/data-sources/test-data-source-connection.md` | keep | — | Task HowTos |
| `docs/how-to/git/configure-git-preferences.md` | keep | — | Task HowTos |
| `docs/how-to/git/connect-git-repository.md` | keep | — | Task HowTos |
| `docs/how-to/git/create-branch.md` | keep | — | Task HowTos |
| `docs/how-to/git/discard-local-changes.md` | keep | — | Task HowTos |
| `docs/how-to/git/fetch-remote.md` | keep | — | Task HowTos |
| `docs/how-to/git/pull-from-remote.md` | keep | — | Task HowTos |
| `docs/how-to/git/push-to-remote.md` | keep | — | Task HowTos |
| `docs/how-to/git/stage-and-commit-changes.md` | keep | — | Task HowTos |
| `docs/how-to/git/switch-branch.md` | keep | — | Task HowTos |
| `docs/how-to/git/view-diff.md` | keep | — | Task HowTos |
| `docs/how-to/git/view-git-status.md` | keep | — | Task HowTos |
| `docs/how-to/platform-portals/create-portal.md` | keep | — | Task HowTos |
| `docs/how-to/platform-portals/delete-portal.md` | keep | — | Task HowTos |
| `docs/how-to/platform-portals/edit-navigation.md` | keep | — | Task HowTos |
| `docs/how-to/platform-portals/edit-portal.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/create-extension-package.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/create-plugin-via-builder.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/create-vertical-app-package.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/delete-plugin.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/disable-plugin.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/enable-plugin.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/export-functions-to-package.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/export-mount-to-package.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/export-theme-package.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/open-package-studio.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/preview-package-before-install.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/refresh-plugins-list.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/review-plugin-deployment-proposal.md` | keep | — | Task HowTos |
| `docs/how-to/plugins/upload-install-plugin.md` | keep | — | Task HowTos |
| `docs/how-to/README.md` | keep | — | Task HowTos |
| `docs/how-to/roles/create-role.md` | keep | — | Task HowTos |
| `docs/how-to/roles/delete-role.md` | keep | — | Task HowTos |
| `docs/how-to/roles/edit-role.md` | keep | — | Task HowTos |
| `docs/how-to/roles/filter-sort-roles-grid.md` | keep | — | Task HowTos |
| `docs/how-to/roles/manage-role-attributes.md` | keep | — | Task HowTos |
| `docs/how-to/scheduled-tasks/cancel-running-job.md` | keep | — | Task HowTos |
| `docs/how-to/scheduled-tasks/create-scheduled-task.md` | keep | — | Task HowTos |
| `docs/how-to/scheduled-tasks/delete-scheduled-task.md` | keep | — | Task HowTos |
| `docs/how-to/scheduled-tasks/edit-scheduled-task.md` | keep | — | Task HowTos |
| `docs/how-to/scheduled-tasks/enable-disable-scheduled-task.md` | keep | — | Task HowTos |
| `docs/how-to/scheduled-tasks/filter-jobs-grid.md` | keep | — | Task HowTos |
| `docs/how-to/scheduled-tasks/retry-failed-job.md` | keep | — | Task HowTos |
| `docs/how-to/scheduled-tasks/view-jobs-list.md` | keep | — | Task HowTos |
| `docs/how-to/server-functions/configure-edge-function-settings.md` | keep | — | Task HowTos |
| `docs/how-to/server-functions/create-edge-function.md` | keep | — | Task HowTos |
| `docs/how-to/server-functions/delete-edge-function.md` | keep | — | Task HowTos |
| `docs/how-to/server-functions/duplicate-edge-function.md` | keep | — | Task HowTos |
| `docs/how-to/server-functions/edit-edge-function-code.md` | keep | — | Task HowTos |
| `docs/how-to/server-functions/filter-sort-server-functions-grid.md` | keep | — | Task HowTos |
| `docs/how-to/server-functions/test-edge-function.md` | keep | — | Task HowTos |
| `docs/how-to/server-functions/view-edge-function-openapi.md` | keep | — | Task HowTos |
| `docs/how-to/settings/configure-auth-security-settings.md` | keep | — | Task HowTos |
| `docs/how-to/settings/configure-cache-settings-section.md` | keep | — | Task HowTos |
| `docs/how-to/settings/configure-email-smtp.md` | keep | — | Task HowTos |
| `docs/how-to/settings/configure-logging-settings.md` | keep | — | Task HowTos |
| `docs/how-to/settings/configure-mcp-builtin-pack.md` | keep | — | Task HowTos |
| `docs/how-to/settings/configure-mcp-http-allowlist.md` | keep | — | Task HowTos |
| `docs/how-to/settings/configure-mcp-inbound-host.md` | keep | — | Task HowTos |
| `docs/how-to/settings/configure-mcp-web-search.md` | keep | — | Task HowTos |
| `docs/how-to/settings/configure-pwa-settings.md` | keep | — | Task HowTos |
| `docs/how-to/settings/configure-server-functions-settings.md` | keep | — | Task HowTos |
| `docs/how-to/settings/create-ai-model.md` | keep | — | Task HowTos |
| `docs/how-to/settings/create-ai-provider.md` | keep | — | Task HowTos |
| `docs/how-to/settings/create-mcp-server.md` | keep | — | Task HowTos |
| `docs/how-to/settings/create-role-attribute-definition.md` | keep | — | Task HowTos |
| `docs/how-to/settings/create-user-attribute-definition.md` | keep | — | Task HowTos |
| `docs/how-to/settings/delete-ai-model.md` | keep | — | Task HowTos |
| `docs/how-to/settings/delete-ai-provider.md` | keep | — | Task HowTos |
| `docs/how-to/settings/delete-mcp-server.md` | keep | — | Task HowTos |
| `docs/how-to/settings/delete-role-attribute-definition.md` | keep | — | Task HowTos |
| `docs/how-to/settings/delete-user-attribute-definition.md` | keep | — | Task HowTos |
| `docs/how-to/settings/edit-ai-model.md` | keep | — | Task HowTos |
| `docs/how-to/settings/edit-ai-provider.md` | keep | — | Task HowTos |
| `docs/how-to/settings/edit-mcp-server.md` | keep | — | Task HowTos |
| `docs/how-to/settings/edit-role-attribute-definition.md` | keep | — | Task HowTos |
| `docs/how-to/settings/edit-user-attribute-definition.md` | keep | — | Task HowTos |
| `docs/how-to/settings/manage-profile-fields.md` | keep | — | Task HowTos |
| `docs/how-to/settings/save-settings-changes.md` | keep | — | Task HowTos |
| `docs/how-to/shell/change-grid-page-size.md` | keep | — | Task HowTos |
| `docs/how-to/shell/collapse-expand-sidebar.md` | keep | — | Task HowTos |
| `docs/how-to/shell/how-to-configure-shell-navigation.md` | keep | — | Task HowTos |
| `docs/how-to/shell/how-to-customize-shell-logo.md` | keep | — | Task HowTos |
| `docs/how-to/shell/how-to-design-app-shell.md` | keep | — | Task HowTos |
| `docs/how-to/shell/navigate-sidebar.md` | keep | — | Task HowTos |
| `docs/how-to/shell/open-profile-drawer.md` | keep | — | Task HowTos |
| `docs/how-to/shell/sort-filter-grid-column.md` | keep | — | Task HowTos |
| `docs/how-to/shell/switch-grid-paging-infinite.md` | keep | — | Task HowTos |
| `docs/how-to/shell/use-about-app-modal.md` | keep | — | Task HowTos |
| `docs/how-to/themes/activate-theme.md` | keep | — | Task HowTos |
| `docs/how-to/themes/delete-theme.md` | keep | — | Task HowTos |
| `docs/how-to/themes/preview-theme.md` | keep | — | Task HowTos |
| `docs/how-to/themes/set-default-theme.md` | keep | — | Task HowTos |
| `docs/how-to/themes/upload-theme.md` | keep | — | Task HowTos |
| `docs/how-to/users/assign-user-roles.md` | keep | — | Task HowTos |
| `docs/how-to/users/change-user-password-admin.md` | keep | — | Task HowTos |
| `docs/how-to/users/create-user.md` | keep | — | Task HowTos |
| `docs/how-to/users/delete-user.md` | keep | — | Task HowTos |
| `docs/how-to/users/edit-user-profile.md` | keep | — | Task HowTos |
| `docs/how-to/users/filter-sort-page-users-grid.md` | keep | — | Task HowTos |
| `docs/how-to/users/lock-user.md` | keep | — | Task HowTos |
| `docs/how-to/users/login-as-user.md` | keep | — | Task HowTos |
| `docs/how-to/users/manage-user-attributes.md` | keep | — | Task HowTos |
| `docs/how-to/users/reset-user-password-admin.md` | keep | — | Task HowTos |
| `docs/how-to/users/unlock-user.md` | keep | — | Task HowTos |
| `docs/how-to/users/upload-user-profile-image.md` | keep | — | Task HowTos |
| `docs/how-to/users/view-user-session-preview.md` | keep | — | Task HowTos |
| `docs/how-to/_inventory.md` | keep | — | Task HowTos |
| `docs/how-to/_template.md` | keep | — | Task HowTos |
| `docs/vertical/vertical-perf-indexes.md` | keep | — | Review in next DOC pass |
| `docs/images/README.md` | keep | — | Review in next DOC pass |
| `docs/LICENSE-FAQ.md` | keep | — | Review in next DOC pass |
| `docs/outreach/startup-supporter-message.md` | keep | — | Review in next DOC pass |
| `docs/outreach/why-appendo-fa.md` | keep | — | Review in next DOC pass |
| `docs/outreach/why-appendo.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/agent-context.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/db-objects-execution-plan.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/db-write-audit.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/execution-prompts.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/extraction.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/finance-masoolin-socialscreens.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/imagefix-legacy-spec.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/institute-dossier-display-contract.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/legacy-controller-methods-inventory.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/legacy-parity.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/member-after-create-audit.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/members-column-schema.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/members-phase1.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/production-deploy-lessons.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/README.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/record-level-access-legacy-vs-appendo.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/scenarios-studio-matrix.md` | keep | — | Review in next DOC pass |
| `docs/packages/private-vertical/self-registration.md` | keep | — | Review in next DOC pass |
| `docs/perf/p-51-baseline.md` | keep | — | Review in next DOC pass |
| `docs/perf/p-56-startup-baseline.md` | keep | — | Review in next DOC pass |
| `docs/product/ai-assistant-user.md` | keep | — | User conceptual docs |
| `docs/product/component-designer-user.md` | keep | — | User conceptual docs |
| `docs/product/data-sources.md` | keep | — | User conceptual docs |
| `docs/product/faq-user.md` | keep | — | User conceptual docs |
| `docs/product/feature-list.md` | keep | — | User conceptual docs |
| `docs/product/getting-started-admin.md` | keep | — | User conceptual docs |
| `docs/product/git-workspace-user.md` | keep | — | User conceptual docs |
| `docs/product/jobs-and-scheduler-user.md` | keep | — | User conceptual docs |
| `docs/product/overview.md` | keep | — | User conceptual docs |
| `docs/product/package-studio-user.md` | keep | — | User conceptual docs |
| `docs/product/plugins-user.md` | keep | — | User conceptual docs |
| `docs/product/server-functions-user.md` | keep | — | User conceptual docs |
| `docs/product/settings-and-security-user.md` | keep | — | User conceptual docs |
| `docs/product/users-and-roles.md` | keep | — | User conceptual docs |
| `docs/README.md` | keep | — | Review in next DOC pass |
| `docs/refactor-spec/19-REUSABLE-COMPONENT-RESOLUTION-ENGINE.md` | keep | — | Review in next DOC pass |
| `docs/refactor-spec/20-DESIGNER-ELEMENT-PARITY-AUDIT.md` | keep | — | Review in next DOC pass |
| `docs/refactor-spec/21-DESIGNER-BUGFIX-EXECUTION-PHASES.md` | keep | — | Review in next DOC pass |
| `docs/refactor-spec/22-INSPECTOR-TOOLBOX-UX-AUDIT-fa.md` | keep | — | Review in next DOC pass |
| `docs/refactor-spec/23-INSPECTOR-TOOLBOX-UX-EXECUTION-PHASES.md` | keep | — | Review in next DOC pass |
| `docs/refactor-spec/client-components-gap-analysis-fa.md` | keep | — | Review in next DOC pass |
| `docs/refactor-spec/client-components-per-element-gap-analysis-fa.md` | keep | — | Review in next DOC pass |
| `docs/refactor-spec/README.md` | keep | — | Review in next DOC pass |
| `docs/release/appendo-release.md` | keep | — | Review in next DOC pass |
| `docs/spikes/sea-0-dialect-matrix.md` | keep | — | Review in next DOC pass |
| `docs/standards/access-assistant.md` | keep | — | Constraint shards |
| `docs/standards/agents-hub.md` | keep | — | Constraint shards |
| `docs/standards/ai-mcp.md` | keep | — | Constraint shards |
| `docs/standards/api-exposure.md` | keep | — | Constraint shards |
| `docs/standards/api-inventory.md` | keep | — | Constraint shards |
| `docs/standards/cache-keys.md` | keep | — | Constraint shards |
| `docs/standards/component-designer.md` | keep | — | Constraint shards |
| `docs/standards/confirmations.md` | keep | — | Constraint shards |
| `docs/standards/crud-pages.md` | keep | — | Constraint shards |
| `docs/standards/crud-set.md` | keep | — | Constraint shards |
| `docs/standards/dashboard-ai-assist.md` | keep | — | Constraint shards |
| `docs/standards/dashboard-sharing.md` | keep | — | Constraint shards |
| `docs/standards/dashboard-widget-comments.md` | keep | — | Constraint shards |
| `docs/standards/data-api-pivot.md` | keep | — | Constraint shards |
| `docs/standards/data-model.md` | keep | — | Constraint shards |
| `docs/standards/data-studio-modeler.md` | keep | — | Constraint shards |
| `docs/standards/data-studio.md` | keep | — | Constraint shards |
| `docs/standards/deep-linking.md` | keep | — | Constraint shards |
| `docs/standards/dev-auth.md` | keep | — | Constraint shards |
| `docs/standards/elasticsearch-analytics-provider.md` | keep | — | Constraint shards |
| `docs/standards/greenfield.md` | keep | — | Constraint shards |
| `docs/standards/identity-profile.md` | keep | — | Constraint shards |
| `docs/standards/INDEX.md` | keep | — | Constraint shards |
| `docs/standards/mongodb-analytics-provider.md` | keep | — | Constraint shards |
| `docs/standards/olap-bridge.md` | keep | — | Constraint shards |
| `docs/standards/optimization.md` | keep | — | Constraint shards |
| `docs/standards/package-base-info-vocab.md` | keep | — | Constraint shards |
| `docs/standards/package-private-vertical-db.md` | keep | — | Constraint shards |
| `docs/standards/package-private-vertical-domain-invariants.md` | keep | — | Constraint shards |
| `docs/standards/package-private-vertical-legacy-filter-panel-layout.md` | keep | — | Constraint shards |
| `docs/standards/package-private-vertical-locale-policy.md` | keep | — | Constraint shards |
| `docs/standards/package-private-vertical-member-face-caption.md` | keep | — | Constraint shards |
| `docs/standards/package-private-vertical-member-list-legacy-filters.md` | keep | — | Constraint shards |
| `docs/standards/package-private-vertical-ui-vocab.md` | keep | — | Constraint shards |
| `docs/standards/package-ui.md` | keep | — | Constraint shards |
| `docs/standards/personalizable-dashboard-canvas.md` | keep | — | Constraint shards |
| `docs/standards/pivot-threshold-alerts.md` | keep | — | Constraint shards |
| `docs/standards/platform-ops-dashboards.md` | keep | — | Constraint shards |
| `docs/standards/record-event-log.md` | keep | — | Constraint shards |
| `docs/standards/record-policy.md` | keep | — | Constraint shards |
| `docs/standards/release-cut.md` | keep | — | Constraint shards |
| `docs/standards/rolap-star-schema.md` | keep | — | Constraint shards |
| `docs/standards/server-functions-openapi.md` | keep | — | Constraint shards |
| `docs/standards/ui-core.md` | keep | — | Constraint shards |
| `docs/standards/ui-design-system.md` | keep | — | Constraint shards |
| `docs/standards/ui-dialog.md` | keep | — | Constraint shards |
| `docs/standards/ui-fluent2-audit.md` | keep | — | Constraint shards |
| `docs/standards/ui-grid.md` | keep | — | Constraint shards |
| `docs/standards/ui-i18n.md` | keep | — | Constraint shards |
| `docs/standards/ui-inspector-rail.md` | keep | — | Constraint shards |
| `docs/standards/ui-responsive.md` | keep | — | Constraint shards |
| `docs/standards/ui-route-loading.md` | keep | — | Constraint shards |
| `docs/standards/ui-toolbar.md` | keep | — | Constraint shards |
| `docs/standards/user-message-inbox.md` | keep | — | Constraint shards |
| `docs/standards/vibe-coding-workflows.md` | keep | — | Constraint shards |
| `docs/standards/vibe-crud.md` | keep | — | Constraint shards |
| `docs/standards/vibe-designer-edit.md` | keep | — | Constraint shards |
| `docs/standards/vibe-operator-playbook.md` | keep | — | Constraint shards |
| `docs/standards/vibe-server-function.md` | keep | — | Constraint shards |
| `docs/standards/workflow-engine-testing.md` | keep | — | Constraint shards |
| `docs/verification/creative-shell-manual-accessibility.md` | keep | — | Review in next DOC pass |
| `docs/work-tracking.md` | keep | — | Review in next DOC pass |
| `specs/api-catalog/plan.md` | keep | — | Feature specs |
| `specs/api-catalog/spec.md` | keep | — | Feature specs |
| `specs/api-catalog/tasks.md` | keep | — | Feature specs |
| `specs/base-components-expansion/plan.md` | keep | — | Feature specs |
| `specs/base-components-expansion/spec.md` | keep | — | Feature specs |
| `specs/base-components-expansion/tasks.md` | keep | — | Feature specs |
| `specs/base-info-culture-translations/README.md` | keep | — | Feature specs |
| `specs/component-designer/01-spec.md` | keep | — | Feature specs |
| `specs/component-designer/02-plan.md` | keep | — | Feature specs |
| `specs/component-designer/03-tasks.md` | keep | — | Feature specs |
| `specs/component-designer/04-visualization-data-model.md` | keep | — | Feature specs |
| `specs/contextual-ai-chat/01-launch-surfaces-and-contract.md` | keep | — | Feature specs |
| `specs/contextual-ai-chat/02-endo-integration-audit.md` | keep | — | Feature specs |
| `specs/data-model-query-surfaces/README.md` | keep | — | Feature specs |
| `specs/endo/spec.md` | keep | — | Feature specs |
| `specs/feedback-ops/README.md` | keep | — | Feature specs |
| `specs/home-module-widgets/01-metadata-contract.md` | keep | — | Feature specs |
| `specs/home-module-widgets/02-decisions.md` | keep | — | Feature specs |
| `specs/home-module-widgets/03-file-map.md` | keep | — | Feature specs |
| `specs/vertical-business-rules-reference/01-scope-contract.md` | keep | — | Feature specs |
| `specs/internal-chat/01-decisions.md` | keep | — | Feature specs |
| `specs/internal-chat/02-phase-1-dm-inbox.md` | keep | — | Feature specs |
| `specs/internal-chat/plan.md` | keep | — | Feature specs |
| `specs/internal-chat/spec.md` | keep | — | Feature specs |
| `specs/internal-chat/tasks.md` | keep | — | Feature specs |
| `specs/optional-product/01-overview.md` | keep | — | Feature specs |
| `specs/optional-product/02-platform-appendo-and-deployment.md` | keep | — | Feature specs |
| `specs/optional-product/03-data-model.md` | keep | — | Feature specs |
| `specs/optional-product/04-types-and-profiles.md` | keep | — | Feature specs |
| `specs/optional-product/05-field-dictionaries.md` | keep | — | Feature specs |
| `specs/optional-product/06-dynamic-forms-and-form-builder.md` | keep | — | Feature specs |
| `specs/optional-product/07-dates-vocabularies-parties-places.md` | keep | — | Feature specs |
| `specs/optional-product/08-modules-and-acceptance.md` | keep | — | Feature specs |
| `specs/optional-product/09-security-roles-workflow-audit.md` | keep | — | Feature specs |
| `specs/optional-product/10-search-import-export-integrations.md` | keep | — | Feature specs |
| `specs/optional-product/11-nfr-i18n-backup-settings.md` | keep | — | Feature specs |
| `specs/optional-product/12-build-phases.md` | keep | — | Feature specs |
| `specs/optional-product/13-assumptions-and-open-questions.md` | keep | — | Feature specs |
| `specs/optional-product/14-appendo-mapping.md` | keep | — | Feature specs |
| `specs/optional-product/15-incremental-delivery.md` | keep | — | Feature specs |
| `specs/optional-product/16-decisions.md` | keep | — | Feature specs |
| `specs/optional-product/17-security-review.md` | keep | — | Feature specs |
| `specs/optional-product/18-operator-runbook.md` | keep | — | Feature specs |
| `specs/optional-product/19-platform-sync.md` | keep | — | Feature specs |
| `specs/optional-product/20-calligraphy-museum-form.md` | keep | — | Feature specs |
| `specs/optional-product/plan.md` | keep | — | Feature specs |
| `specs/optional-product/README.md` | keep | — | Feature specs |
| `specs/optional-product/tasks.md` | keep | — | Feature specs |
| `specs/record-policy/01-domain.md` | keep | — | Feature specs |
| `specs/record-policy/02-decisions.md` | keep | — | Feature specs |
| `specs/record-policy/03-threat-model.md` | keep | — | Feature specs |
| `specs/record-policy/04-file-map.md` | keep | — | Feature specs |
| `specs/record-policy/05-hard-tenancy.md` | keep | — | Feature specs |
| `specs/record-policy/06-deferred-backlog.md` | keep | — | Feature specs |
| `specs/template/01-spec-template.md` | keep | — | Feature specs |
| `specs/template/02-plan-template.md` | keep | — | Feature specs |
| `specs/template/03-tasks-template.md` | keep | — | Feature specs |
| `specs/unified-personal-inbox/01-decisions.md` | keep | — | Feature specs |
| `specs/unified-personal-inbox/02-phase-b-projection.md` | keep | — | Feature specs |
| `specs/unified-personal-inbox/03-phase-c-interface-union.md` | keep | — | Feature specs |
| `specs/unified-personal-inbox/04-message-envelope.md` | keep | — | Feature specs |
| `specs/user-message-inbox/01-scope-contract.md` | keep | — | Feature specs |
| `specs/user-message-inbox/02-decisions.md` | keep | — | Feature specs |
| `specs/vibe-coding/01-spec.md` | keep | — | Feature specs |
| `specs/vibe-coding/02-zed-acp-mapping.md` | keep | — | Feature specs |
| `specs/vibe-coding/03-implementation-roadmap.md` | keep | — | Feature specs |
| `specs/workbooks/plan.md` | keep | — | Feature specs |
| `specs/workbooks/spec.md` | keep | — | Feature specs |
| `specs/workbooks/tasks.md` | keep | — | Feature specs |

