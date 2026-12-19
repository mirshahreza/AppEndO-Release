---
tags: [how-to, example-tag]
status: draft
---

# چطور [کار] انجام دهیم

> **صفحه:** Studio — [pageKey یا مسیر] · **نقش:** ADMIN · **viewport:** desktop

## پیش‌نیاز

- حساب با دسترسی لازم به همان بخش در Studio
- (اختیاری) پیش‌شرط دامنه‌ای دیگر

## مراحل

1. وارد Studio شوید.
2. از نوار کناری به **[بخش]** بروید.
3. **[اقدام UI]** را انجام دهید.
4. در پنجره/فرم، فیلدهای لازم را پر کنید.

   `[screenshot: example-step-modal]`

5. **Confirm** / **Save** را بزنید.

## نتیجه مورد انتظار

- پیام موفقیت یا به‌روز شدن grid
- رکورد/تغییر در حالت قابل مشاهده برای نقش شما

## عیب‌یابی

| مشکل | راه‌حل |
| --- | --- |
| دکمه یا منو دیده نمی‌شود | نقش شما function access ندارد — با admin تماس بگیرید |
| خطای 403 / Forbidden | نقش یا record policy را بررسی کنید |
| خطای اتصال یا timeout | `/api/ready` و لاگ اپ را ببینید |

## مرتبط

- [فهرست HowToها](./README.md)
- [AppEndO overview — product](../product/overview.md)
- چطور [کار مجاور](./README.md) — لینک HowTo هم‌مجاور