---
tags: [auth, how-to]
status: reviewed
pageKey: —
route: /login
---

# چطور وارد سیستم شویم

> **صفحه:** Sign in · **نقش:** هر کاربر فعال · **viewport:** desktop / mobile

## پیش‌نیاز
- نصب اولیه یا seed انجام شده باشد
- نام کاربری و رمز از مدیر سیستم دریافت کرده باشید

## مراحل
1. مرورگر را باز کنید و به آدرس نود بروید (مثلاً `http://localhost:3000/login`).
2. فیلد **Username** (یا ایمیل، اگر اجازه داده شده) را پر کنید.
3. **Password** را وارد کنید.
4. **Sign in** را بزنید.
5. پس از موفقیت به shell استودیو (Home) هدایت می‌شوید.

[screenshot: login-form-filled]

## نتیجه مورد انتظار
- کوکی احراز هویت HttpOnly ست می‌شود و sidebar استودیو دیده می‌شود.

## عیب‌یابی
| مشکل | راه‌حل |
|------|--------|
| صفحه Install به‌جای Login | ویزارد نصب را تمام کنید یا به `/login` بروید |
| Invalid credentials | قفل کاربر یا رمز اشتباه — با ADMIN هماهنگ کنید |

## مرتبط
- [خروج](./logout.md)
- [شروع admin](../../product/getting-started-admin.md)