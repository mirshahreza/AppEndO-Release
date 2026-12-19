---
tags: [logs, how-to]
status: reviewed
review: doc7-enriched
pageKey: logs
route: /studio/logs
ui_coverage: conditional
---

# چطور Logs را export کنیم (اگر UI دارد)

> **صفحه:** Logs · **نقش:** ADMIN · **viewport:** desktop

## پیش‌نیاز
- وارد Studio شده باشید (یا برای auth از مسیر عمومی استفاده کنید).
- دسترسی RBAC کافی برای این صفحه.
- این قابلیت ممکن است در همهٔ نسخه‌ها یا نقش‌ها در UI دیده نشود.

## مراحل
1. اقدام «Logs را export کنیم (اگر UI دارد)» را در UI انجام دهید.
2. در صورت وجود، مرحلهٔ تأیید را بزنید.

[screenshot: logs-export-logs-step-1]

## نتیجه مورد انتظار
- اگر UI موجود باشد، عملیات بدون خطای دسترسی انجام می‌شود؛ در غیر این صورت با ADMIN هماهنگ کنید.

## عیب‌یابی
| مشکل | راه‌حل |
|------|--------|
| منو/دکمه نیست | نقش و RBAC را بررسی کنید |
| 403 / خطای شبکه | دوباره وارد شوید |

## مرتبط
- [فهرست HowToها](../README.md)
- [راهنمای محصول](../product/overview.md)
