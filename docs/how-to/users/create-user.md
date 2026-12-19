---
tags: [users, how-to]
status: reviewed
pageKey: users
route: /studio/users
---

# چطور کاربر جدید ایجاد کنیم

> **صفحه:** Users · **نقش:** ADMIN · **viewport:** desktop

## پیش‌نیاز
- نقش ADMIN (یا دسترسی Create روی صفحه Users)

## مراحل
1. وارد Studio شوید.
2. از sidebar بخش **Records → Users** را باز کنید (`/studio/users`).
3. در toolbar یکی از دکمه‌های افزودن کاربر را بزنید (فرد / شرکت — **Add** / نوع شخص).
4. در ویزارد یا مودال، فیلدهای الزامی (نام کاربری، رمز، …) را پر کنید.
5. **Save** / **Create** را بزنید.

[screenshot: users-create-wizard-step-1]

## نتیجه مورد انتظار
- کاربر جدید در grid ظاهر می‌شود و می‌تواند (در صورت تنظیم) وارد شود.

## عیب‌یابی
| مشکل | راه‌حل |
|------|--------|
| دکمه Add نیست | RBAC — نقش خود را با ADMIN بررسی کنید |
| خطای duplicate username | نام کاربری دیگر انتخاب کنید |

## مرتبط
- [کاربران — مفاهیم](../../product/users-and-roles.md)
- [نقش به کاربر](./assign-user-roles.md)