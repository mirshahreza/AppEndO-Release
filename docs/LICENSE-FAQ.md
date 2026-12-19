# AppEndO license — plain-language FAQ

This FAQ **does not replace** the legal text in [`LICENSE`](../LICENSE). If anything here disagrees with **Section A** of the license, **Section A wins**.

## What is AppEndO’s license?

AppEndO uses a **custom license**: Apache License 2.0 text (Section B) **plus** **Section A** additional terms. It is **not** standard Apache 2.0 software.

## What can I do?

| Activity | Allowed? | Notes |
| --- | :---: | --- |
| **Run AppEndO for your organization** | Yes | Self-host on your infrastructure; configure for your users. |
| **Use official releases from AppEndO-Release** | Yes | Download tagged releases; install package ZIPs as documented. |
| **Operate public-facing portals for your end users** | Yes | Customer portals, public forms, and branded sites **on your deployment of the official platform** are normal use — you are not required to maintain a separate source fork. See LICENSE **A.4** (official Work). |
| **Modify the source for your own deployment** | Yes | Under Section A and B, subject to redistribution rules below. |
| **Contribute back via AppEndO-Release** | Yes | Issues and PRs on the public repo; see [`CONTRIBUTING.md`](../CONTRIBUTING.md). |
| **Keep a fork on a private network only** | Yes | VPN, intranet, or air-gapped — not reachable from the public Internet. |
| **Install ecosystem packages (ZIP)** | Yes | Extensions and domain packages without maintaining a platform source fork. |

## What can I not do?

| Activity | Allowed? | Why |
| --- | :---: | --- |
| **Host a platform source fork on the public Internet** | **No** | Section A forbids making a **Fork** (separate platform source lineage) **publicly reachable**. |
| **Offer “AppEndO-as-a-Service” from your fork’s codebase** | **No** | Public hosting of a forked **platform codebase** is prohibited; operating the **official** release for your org is different from republishing a fork. |
| **Strip or replace Section A** | **No** | Section A is legally controlling. |
| **Redistribute private-vertical / private packages from the commercial monorepo** | **No** | Public snapshots omit private vertical packages by design. |

## Examples

**OK — Acme Corp**

- Downloads `v0.0.12` from [AppEndO-Release](https://github.com/mirshahreza/AppEndO-Release).
- Runs it on `apps.acme.internal` for employees and `portal.acme.com` for customers.
- Installs packages and builds custom Server Functions **without** publishing a modified platform tree on GitHub Pages.

**OK — Contribute a bug fix**

- Fork **AppEndO-Release**, patch `source/`, open a PR; maintainers merge and later sync upstream.

**Not OK — Public fork hosting**

- Clone platform source, customize branding, and host the **modified platform** at `https://appendo-clone.example.com` for unrelated third parties to sign up — that is public Internet hosting of a **Fork**.

**Not OK — “Free AppEndO cloud”**

- Operate a multi-tenant SaaS where customers use **your forked platform repository** as the product — prohibited; consult LICENSE A for fork vs official Work boundaries.

## Where to read the legal terms

- Full license: [`LICENSE`](../LICENSE)
- Contributing: [`CONTRIBUTING.md`](../CONTRIBUTING.md)
- Security: [`SECURITY.md`](../SECURITY.md)