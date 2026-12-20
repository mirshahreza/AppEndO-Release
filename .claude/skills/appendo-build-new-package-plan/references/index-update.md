# Publishing the plan as a GitHub issue

There is no `plans/` folder: open work lives in GitHub issues (`docs/work-tracking.md`). After the
draft is done, publish it as one issue. Do this every run (the user chose fully automatic
publishing) — never leave a finished plan only in a scratch file.

## 1. Find the package's existing issue

```bash
gh issue list --repo mirshahreza/AppEndO --state all --label area:package --search "<package name>" --limit 50
```

- A **`type:idea`** issue for the package (e.g. "Package idea: Forum") → convert that issue: new
  title, new body, labels below. Do not open a second issue.
- A **`type:epic`** issue with the package's `pkg:<slug>` label → this is a revision run (§4).
- Nothing → open a new issue.

## 2. Title, labels, body

- **Title:** plain English package name, no plan number — e.g. `CRM and support v2`,
  `Forum package`.
- **Labels:** `type:epic`, `area:package`, `pkg:<slug>`, `status:design-only`. Create `pkg:<slug>`
  first if it does not exist (`gh label create pkg:<slug> --color 5319e7`). Never add
  `status:active` — drafting a plan does not make it the active package.
- **Body:** the full plan (Persian prose in `<div dir="rtl">…</div>`). GitHub caps a body at
  65,536 characters: if the plan is longer, put the first part in the body (split at a `##`
  heading) and post the rest as comments that start with `_(continued)_`.
- If the plan has phases that can ship separately, open one `type:task` issue per phase with the
  same `pkg:<slug>` label and attach each as a sub-issue of the epic:

  ```bash
  gh api repos/mirshahreza/AppEndO/issues/<epic>/sub_issues -X POST -F sub_issue_id=<child issue id>
  ```

## 3. What NOT to touch

- Do not edit other packages' issues.
- Do not close or relabel core (`area:core`) issues.
- When a package ships, close its epic; do not keep finished plans open.

## 4. Re-running on an existing plan

If the package already has a `type:epic` issue, treat the run as a **revision**, not a fresh draft:

- Read the existing issue body and comments fully first, including its phase-status table — do
  not regress a phase that's already marked `✅`/`🟡` back to `⬜` by blindly overwriting.
- Preserve the existing status line and phase-status values; only revise the design content
  around them.
- Edit the issue body (and continuation comments) in place, then add one comment that says what
  changed in this revision.
