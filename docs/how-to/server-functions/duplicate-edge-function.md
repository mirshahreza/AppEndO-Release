---
tags: [server-functions, how-to]
status: reviewed
review: doc7-enriched
pageKey: server-functions
route: /studio/server-functions
ui_coverage: conditional
---

# چطور function را duplicate کنیم (اگر UI دارد)

> **صفحه:** Server Functions · **نقش:** ADMIN · **viewport:** desktop

## پیش‌نیاز
- وارد Studio شده باشید (یا برای auth از مسیر عمومی استفاده کنید).
- دسترسی RBAC کافی برای این صفحه.
- این قابلیت ممکن است در همهٔ نسخه‌ها یا نقش‌ها در UI دیده نشود.

## مراحل
1. اقدام «function را duplicate کنیم (اگر UI دارد)» را در UI انجام دهید.
2. در صورت وجود، مرحلهٔ تأیید را بزنید.

[screenshot: server-functions-duplicate-edge-function-step-1]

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
