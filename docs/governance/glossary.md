# Glossary (EN with FA gloss where helpful)

Terms used across product, how-to, and developer documentation.

| English | Persian (optional) | Definition |
| --- | --- | --- |
| AppEndO | اپندو | Self-hosted enterprise application platform (studio + portals). |
| Studio | استودیو | Authenticated back-office UI at `/studio/…`. |
| Portal | پورتال | Front-office experience keyed by culture and portal id. |
| Control plane | کنترل‌پلین | Default database holding users, settings, registry, metadata. |
| Edge data source | منبع دادهٔ لبه | Registered external DB for application tables. |
| Data Studio | دیتا استودیو | Schema/model tool and Data API generator. |
| Data API | — | REST operations generated from edge models. |
| Server Function | تابع سرور | TypeScript HTTP handler in platform runtime. |
| Package / plugin | پکیج / پلاگین | ZIP artifact extending platform (extension, theme, vertical app). |
| Vertical app | اپ عمودی | Package delivering a product (portal + domain data). |
| System extension | توسعهٔ سیستمی | Culture, identity provider, or MCP pack (lighter than vertical app). |
| Page module | ماژول صفحه | Published Component Designer output (`@vN` pin). |
| Component Designer | طراح کامپوننت | Visual page layout tool. |
| Base Components | کامپوننت‌های پایه | Catalog of approved UI controls. |
| CRUD Set | — | Unified list + RecordForm pattern for CRUD pages. |
| Function access | دسترسی تابع | Role gate for studio pages and server functions. |
| Record policy | سیاست رکورد | Row-level capability and scope rules. |
| Record event | رویداد رکورد | Append-only audit in `base_record_events`. |
| Culture pack | پک فرهنگ | Locale, calendar, direction, translations overlay. |
| Experience routing | مسیریابی تجربه | culture × portal × page URL model. |
| MCP | — | Model Context Protocol; tool packs for AI agent. |
| AppEndO Agent / EndO | عامل اپندو | In-app AI (Ask / Plan / Agent). |
| Git workspace | فضای گیت | In-studio git for workspace files. |
| Scheduled task | وظیفهٔ زمان‌بندی‌شده | Cron-like definition for background jobs. |
| Job run | اجرای job | Single execution instance of work. |
| Workflow Engine | موتور گردش‌کار | Human tasks and durable process runtime. |
| Credential vault | خزانهٔ اعتبار | Encrypted secrets store (`APPENDO_CREDENTIAL_MASTER_KEY`). |
| Platform Transfer | — | Move packages/settings between nodes. |
| private-vertical | محصول-خصوصی | Domain vertical package (electoral/membership). |
| AGENTS.md | — | AI coding standards hub at repo root. |
| Shard | شارد | Single topic standards file under `docs/standards/`. |
| HowTo | راهنمای عملی | One UI task per markdown file in `docs/how-to/`. |

## Related

- [product/overview.md](../product/overview.md)
- [doc-maintenance.md](./doc-maintenance.md)