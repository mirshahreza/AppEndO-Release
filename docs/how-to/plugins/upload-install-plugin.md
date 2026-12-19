---
tags: [plugins, how-to]
status: reviewed
pageKey: package-manager
route: /studio/package-manager
---

# چطور plugin ZIP نصب کنیم

> **صفحه:** Package Manager · **نقش:** ADMIN · **viewport:** desktop

## پیش‌نیاز
- فایل ZIP معتبر package (manifest + امضای نسخه)
- `requiredAppVersion` پکیج با نسخهٔ پلتفرم سازگار باشد

## مراحل
1. **Extensions → Package Manager** را در sidebar باز کنید.
2. در toolbar **Upload** را بزنید و فایل ZIP را انتخاب کنید.
3. پیش‌نمایش manifest / تعارض را بخوانید؛ در صورت **block** دلیل را برطرف کنید.
4. در صورت نیاز، Install modal: data source هدف و گزینه‌های اختیاری را تنظیم کنید.
5. **Install** / تأیید نهایی را بزنید و تا پایان نصب صبر کنید.

[screenshot: package-manager-upload-install]

## نتیجه مورد انتظار
- package در لیست با وضعیت نصب‌شده دیده می‌شود؛ صفحات/توابع جدید در دسترس‌اند (بعد از refresh در صورت نیاز).

## عیب‌یابی
| مشکل | راه‌حل |
|------|--------|
| `required_app_version_mismatch` | پلتفرم را به‌روز کنید یا ZIP سازگار بگیرید |
| Upload blocked — نسخه تکراری | نسخهٔ جدید ZIP یا حذف artifact قبلی |

## مرتبط
- [Plugins (user)](../../product/plugins-user.md)
- [فعال کردن plugin](./enable-plugin.md)