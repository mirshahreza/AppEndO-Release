---
tags: [data-sources, how-to]
status: reviewed
pageKey: sources
route: /studio/data-sources
---

# چطور data source جدید اضافه کنیم

> **صفحه:** Data sources · **نقش:** ADMIN · **viewport:** desktop

## پیش‌نیاز
- مشخصات اتصال DB (host، نام DB، کاربر، رمز)
- دسترسی به صفحه **Data → Data sources**

## مراحل
1. **Data → Data sources** را باز کنید (`/studio/data-sources`).
2. **Create** (یا Add data source) را بزنید.
3. نوع موتور (SQL Server، PostgreSQL، …) و فیلدهای اتصال را پر کنید.
4. در صورت وجود، **Test connection** را قبل از save بزنید.
5. **Save** کنید.

## نتیجه مورد انتظار
- source در grid لیست می‌شود و در Data Studio قابل انتخاب است.

## مرتبط
- [Data sources (product)](../../product/data-sources.md)
- [تست اتصال](./test-data-source-connection.md)