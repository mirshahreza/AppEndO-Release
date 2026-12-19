# Branch protection for main

The owner turns these on in GitHub. This repository cannot set them from a pull request.

Repository: `mirshahreza/AppEndO`  
Branch: `main`  
Page: Settings → Rules → Rulesets, or Settings → Branches → Branch protection rules.

1. Require a pull request before merging. Direct pushes to `main` are off.
2. Required status checks, all of them, from the `CI` workflow:
   - `Typecheck`
   - `Unit tests and guards`
   - `Build`
3. Require branches to be up to date before merging.
4. Do not allow bypassing the above settings, including for administrators.
5. Allowed merge method: **Squash**. Turn off merge commits and rebase merges.
6. Do not allow force pushes. Do not allow deletions.

Publish 3 runs only after the commit that will be published has those three checks green on the pull request head before publish 3.
