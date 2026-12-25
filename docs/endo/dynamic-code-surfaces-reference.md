# رفرنس سطوح اجرای کد دینامیک در AppEndO

> **هدف سند:** نقشه‌ی دقیق تمام جاهایی در پلتفرم (سرور + کلاینت) که کد/عبارت نوشته‌شده توسط کاربر، طراح، یا نویسنده‌ی پکیج — نه سورس خود پلتفرم — در زمان اجرا (runtime) اجرا می‌شه؛ و این‌که در هرکدوم چه یوتیلیتی‌هایی (چه از قبل بوده، چه تازه اضافه‌شده) در دسترسه و چطور استفاده می‌شن.
>
> **تاریخ نگارش:** ۲۰۲۶-۰۷-۱۶. اگر بعداً سطح جدیدی اضافه شد یا یوتیلیتی جدیدی به یکی از سندباکس‌ها وصل شد، این سند رو به‌روز کنید — منبع حقیقت کد است، این سند فقط نقشه‌ست.

---

## خلاصه‌ی سریع

| سطح | کجا | کد رو کی می‌نویسه؟ | ایزوله‌سازی | دسترسی به npm packages |
|---|---|---|---|---|
| Server Functions (+ کد inline ورک‌فلو و edge domain action) | `src/core/api/sandboxWorkerPool.ts` روی موتور `src/core/api/isolate/` | کاربر (Edge Function author) | ایزوله‌ی QuickJS (WebAssembly) داخل `worker_threads` + سقف حافظه و CPU | `require` فقط برای پکیج‌های Libraries (سورس CommonJS از پوشه‌ی libs، بدون ماژول‌های داخلی Node) |
| Package API Handlers (+ install hook و workflow action پکیج) | `src/server/services/package-runtime/packageApiRuntime.service.ts` و `packageInstallHookRuntime.service.ts` و `src/server/domain/workflow/actions/packageActionSandboxExecutor.ts` روی موتور `src/core/api/isolate/` | نویسنده‌ی پکیج نصب‌شده | همان ایزوله‌ی QuickJS (WebAssembly) داخل `worker_threads` + سقف حافظه ۱۲۸ مگابایت و CPU | فقط API: `require` برای پکیج‌های Libraries (سورس CommonJS از پوشه‌ی libs، بدون ماژول‌های داخلی Node)؛ hook و action بدون `require` |
| Package UI Module Compile | `src/server/services/package-runtime/packageUiModuleCompile.service.ts` | نویسنده‌ی پکیج نصب‌شده | فقط esbuild bundling، بدون sandbox اجرایی جدا | **بله** — هر import در `node_modules` هاست در زمان build واقعاً bundle می‌شه |
| Workflow corePack Actions | `src/server/domain/workflow/actions/corePack/*.ts` | نه کد آزاد — طراح Workflow فقط Action آماده رو انتخاب/کانفیگ می‌کنه | Action registry بسته (closed contract)، بدون eval | فقط از طریق Actionهای از پیش ثبت‌شده |
| Designer Expressions (client) | `src/domain/component-designer/*.ts` (۴ فایل، پایین توضیح داده شده) | طراح UI (متن عبارت در JSON سند ذخیره می‌شه) | evaluator کوچک با فهرست مجاز (`designerExpressionEvaluator.ts`)، بدون `new Function` | فقط `Math`، `Number`، `Date`، `JSON` و چند تابع ساده؛ نه `window` و نه `fetch` |

---

## ۱. Server Functions — ایزوله‌ی QuickJS

**فایل‌ها:** `src/core/api/sandbox.ts` (نقطه‌ی ورود `executeServerFunction`) → `sandboxCompileCache.ts` (کامپایل TS/JS با esbuild) → `sandboxWorkerPool.ts` (سطح Server Function: prelude و قابلیت‌های هاست) → `isolate/isolatePool.ts` + `isolate/isolateWorkerSource.ts` (اجرای واقعی داخل QuickJS کامپایل‌شده به WebAssembly، درون یک pool از `worker_threads`). هر اجرا یک runtime و context تازه می‌گیره؛ worker فقط میزبانه و کد کاربر هیچ‌وقت روی V8 خود Node اجرا نمی‌شه. کد inline ورک‌فلو (`inlineCodeExecutor.ts`) و edge domain action (`edgeDomainManagedFunction.ts`، با proxy برای Sequelize) هم روی همین موتور اجرا می‌شن. هندلرهای API پکیج، install hookها و workflow actionهای پکیج هم روی همین موتور اجرا می‌شن (بخش ۲).

- **محدودیت‌ها:** timeout بین ۱۰۰ تا ۱۵۰۰۰ میلی‌ثانیه (پیش‌فرض ۳۰۰۰) به‌عنوان زمان CPU داخل ایزوله (انتظار برای جواب دیتابیس یا connector حساب نمی‌شه، ولی حلقه‌ی بی‌نهایت بعد از `await` هم متوقف می‌شه)، حافظه ۶۴/۱۲۸/۲۵۶ مگابایت به‌عنوان سقف heap ایزوله (`runtime.setMemoryLimit`)، stack یک مگابایت. پیام‌ها: `Server function timed out after Nms.` و `Memory limit exceeded (NMB).` بعد از OOM، worker کنار گذاشته می‌شه.
- **globalهای در دسترس کد کاربر** (دقیقاً همینا به‌علاوه‌ی built-inهای استاندارد جاوااسکریپت — prelude داخل ایزوله اون‌ها رو می‌سازه؛ داده به‌صورت JSON رد و بدل می‌شه و `Date` حفظ می‌شه):

```js
req        // body, query, params, method, headers, auth: { userId, email, roles }
res        // res.json(data) / res.status(code) / res.send(data) / res.headersSent()
db.query(operation, params?, context?)   // به هاست proxy می‌شه (postMessage)
ctx.get(key) / ctx.server.get(key) / ctx.client.get(key)   // session context
console.log(...) / console.error(...)
util.regexMatch(pattern, text, options?)     // <-- جدید، ۲۰۲۶-۰۷-۱۶
util.validateSchema(schema, value)           // <-- جدید، ۲۰۲۶-۰۷-۱۶
workflow.start(name, input?) / workflow.startAndWait(name, input?)
connectors.call(connectionName, operationId, params?)
require(name)                                // فقط پکیج‌های Libraries (CommonJS)
```

هیچ `process`/`module`/`global`/`Buffer`/`fetch`/`setTimeout`/`Intl` در ایزوله وجود نداره؛ `import()` چیزی بارگذاری نمی‌کنه و `require` فقط سورس پکیج‌های Libraries رو از پوشه‌ی libs می‌خونه (ماژول‌های داخلی Node و مسیرهای بیرون از اون پوشه رد می‌شن). تست‌های `src/core/api/isolate/__tests__/isolateEscape.test.ts` این‌ها رو (به‌علاوه‌ی فرارهای `constructor.constructor('return process')`، جدا بودن globalها بین اجراها، timeout و سقف حافظه) تأیید می‌کنن.

### `util.regexMatch(pattern, text, options?)`

Regex ایمن در برابر ReDoS، بک‌اند آن RE2 (از طریق `re2-wasm`، بدون نیاز به کامپایل native). محدودیت: الگو حداکثر ۵۰۰ کاراکتر، متن ورودی حداکثر ۱۰۰٬۰۰۰ کاراکتر.

```js
const result = util.regexMatch('(\\w+)@(\\w+)', 'contact: ada@example', { flags: 'i' });
// { ok: true, matched: true, matches: [{ match: 'ada@example', index: 9, groups: ['ada','example'], namedGroups: {} }] }

res.json(result);
```

خروجی خطا (بدون throw کردن):

```js
util.regexMatch('[', 'abc');
// { ok: false, errorCode: 'INVALID_PATTERN', message: '...' }
```

### `util.validateSchema(schema, value)`

اعتبارسنجی مقدار در برابر یک JSON Schema خام (بک‌اند: `ajv` + `ajv-formats`، پس فرمت‌های استاندارد مثل `email`/`date-time` هم پشتیبانی می‌شن).

```js
const schema = { type: 'object', properties: { email: { type: 'string', format: 'email' } }, required: ['email'] };
const check = util.validateSchema(schema, req.body);
if (!check.valid) {
  res.status(400).json({ success: false, errors: check.errors });
  return;
}
```

**پیاده‌سازی:** این دو تابع sync داخل worker میزبان (نه داخل ایزوله) اجرا می‌شن. چون کل worker source (`isolate/isolateWorkerSource.ts`) یک رشته‌ی خام هست که با `new Worker(source, { eval: true })` اجرا می‌شه (بدون فایل واقعی برای import کردن)، منطق `regexMatch`/`validateSchema` این‌جا به‌صورت inline (نه import از فایل‌های canonical) نوشته شده — اما دقیقاً همون semantics و محدودیت‌های `src/server/utils/safeRegex.ts`/`jsonSchemaValidate.ts` رو دنبال می‌کنه. اگر یکی از این دو رو تغییر دادید، اون یکی رو هم sync کنید (کامنت بالای این بخش در خود کد هم همین رو یادآوری می‌کنه).

---

## ۲. Package API Handlers — سندباکس مشابه، برای هندلرهای پکیج‌های نصب‌شده

**فایل:** `src/server/services/package-runtime/packageApiRuntime.service.ts`

روی همان ایزوله‌ی QuickJS سرور فانکشن‌ها اجرا می‌شه (prelude و قابلیت‌های هاست جدا)، سقف حافظه ۱۲۸ مگابایت، timeout زمان CPU بین ۱۰۰۰ تا ۶۰۰۰۰ میلی‌ثانیه (پیش‌فرض ۳۰۰۰). سورس رو هاست از فایل API entry در پوشه‌ی runtime همان پکیج می‌خونه؛ کد پکیج به فایل دسترسی نداره و پکیج‌ها فایل‌های هم رو نمی‌بینن. پاسخ (`res.json` / `res.send`) داخل ایزوله نگه داشته می‌شه و بعد از تمام شدن هندلر نوشته می‌شه؛ هندلری که پاسخی نفرسته 500 می‌گیره.

install hook پکیج (`packageInstallHookRuntime.service.ts`) فقط `api.baseInfo.insertNode`، `api.navigation.addGroupWithItems` (قابلیت‌های هاست، محدود به همان پکیج) و `api.log` داره؛ timeout پیش‌فرض ۳۰ ثانیه. workflow action پکیج (`packageActionSandboxExecutor.ts`) فقط `{ config, input }` می‌گیره و خروجی برمی‌گردونه، بدون هیچ قابلیت هاست.

**globalهای در دسترس:**

```js
module, exports         // برای module.exports = async function handler(req, res) {...}
req, res                // status/json/send/headersSent
util.regexMatch(...)    // همان پیاده‌سازی Server Functions داخل worker ایزوله
util.validateSchema(...) // همان پیاده‌سازی Server Functions داخل worker ایزوله
require(name)           // فقط پکیج‌های Libraries (CommonJS)
```

```js
// edge/health.js داخل پکیج
module.exports = async function handler(req, res) {
  const check = util.validateSchema({ type: 'object', required: ['name'] }, req.body);
  if (!check.valid) return res.status(400).json({ success: false, errors: check.errors });
  res.json({ success: true });
};
```

برخلاف Server Functions، این‌جا چون فایل واقعی TS است (نه رشته‌ی eval‌شده)، `util.regexMatch`/`util.validateSchema` مستقیماً از `src/server/utils/safeRegex.ts`/`jsonSchemaValidate.ts` import شدن — بدون تکرار کد.

---

## ۳. Package UI Module Compile — تنها جایی که واقعاً به `node_modules` هاست دسترسی داره

**فایل:** `src/server/services/package-runtime/packageUiModuleCompile.service.ts`

این سندباکس اجرایی نیست — یک **مرحله‌ی build-time** با `esbuild.build({ bundle: true, format: 'esm', platform: 'browser' })` است که سورس UI پکیج نصب‌شده رو به یک ماژول ESM واقعی برای مرورگر تبدیل می‌کنه. فقط `react`/`react/jsx-runtime` به globalهای هاست map می‌شن؛ هر import دیگه‌ای (مثل `import { z } from 'zod'` یا `import dayjs from 'dayjs'`) با resolution عادی Node در `node_modules` سرور جست‌وجو و **واقعاً bundle** می‌شه.

> این دقیقاً جواب سؤال اولیه‌ی این گفتگو («میشه در پروداکشن کاربر پکیج نصب کنه؟») برای مسیر UI پکیج‌هاست: تا وقتی پکیج در `node_modules` هاست موجوده (یعنی موقع build/deploy نصب شده، نه در لحظه توسط کاربر نهایی)، کد UI پکیج نصب‌شده می‌تونه ازش import کنه. این با ریسک‌های بحث‌شده در ابتدای گفتگو (نصب runtime توسط کاربر نهایی) فرق داره — این یک مسیر build-time کنترل‌شده است، نه نصب دلخواه در لحظه.

---

## ۴. Workflow corePack Actions — بلوک‌های آماده‌ی بدون کد برای طراح Workflow

**پوشه:** `src/server/domain/workflow/actions/corePack/` (ثبت در `index.ts`)

این‌جا طراح Workflow کد آزاد نمی‌نویسه — یک Action از رجیستری بسته انتخاب و کانفیگ می‌کنه. عبارت‌های شرطی/نگاشت داخل تعریف Workflow هم یک AST بسته و از پیش‌تعیین‌شده هستن (`engine/expressionEvaluator.ts`)، **نه** کد آزاد JS — پس این سطح از نظر امنیتی کاملاً متفاوت با سه‌تای بالاست.

Actionهای مرتبط با این گفتگو:

| Action key | وضعیت | توضیح |
|---|---|---|
| `text.regex-match` | **AVAILABLE** (تازه فعال شد، ۲۰۲۶-۰۷-۱۶ — قبلاً به‌خاطر نبود پریمیتیو ReDoS-safe غیرفعال بود) | همون `util.regexMatch` بالا، پشت یک Action |
| `ai.llm-structured` / `ai.classify` / `ai.extract` | AVAILABLE (خروجی مدل حالا در برابر `outputSchema` پین‌شده با ajv چک می‌شه) | |
| `ai.embedding` | همچنان UNAVAILABLE | provider embedding در پلتفرم وجود نداره — یک پکیج npm این gap رو نمی‌بنده |
| `communication.notification-send` | همچنان UNAVAILABLE | کانال notification عمومی در پلتفرم وجود نداره |

مثال کانفیگ یک نود ACTION در تعریف Workflow (JSON، نه کد):

```json
{
  "kind": "ACTION",
  "actionRef": { "key": "text.regex-match", "version": "1" },
  "config": { "pattern": "(\\w+)@(\\w+)", "flags": "i" },
  "input": { "text": { "type": "PATH", "path": "$.trigger.emailBody" } }
}
```

---

## ۵. Designer Expressions (کلاینت) — evaluator با فهرست مجاز

**فایل‌ها** (هر ۴ تا مسیر واقعی runtime، نه فقط ابزار داخلی طراحی):

| فایل | چه عبارتی رو ارزیابی می‌کنه | متغیرهای در دسترس |
|---|---|---|
| `visibilityConditionEngine.ts` | شرط "Visible When" کامپوننت | `designerStore, dataContext, item, index` |
| `previewFieldValidation.ts` | قانون validation فیلد | `designerStore, dataContext, value` |
| `designerGridRowDisableRules.ts` | شرط غیرفعال بودن ردیف گرید | `designerStore, item` |
| `bindingDynamicActionsRuntime.ts` | `valueExpression` یک dynamic action (مثل setValue) | `designerStore, event, value` |

عبارت به‌صورت متن در JSON سند طراحی ذخیره می‌شه و با `designerExpressionEvaluator.ts` (فقط یک عبارت، نام‌ها و متدهای مجاز، بدون `new Function`) در مرورگر واقعیِ کاربر نهایی (نه فقط محیط طراحی) اجرا می‌شه؛ صفحه‌ی `DesignerPublishedPage`/`DesignerPublishedShell` همین عبارت‌ها رو برای هر بازدیدکننده اجرا می‌کنه.

**نکته‌ی مهم و صادقانه:** این سطح **هیچ ارتباطی با `util.regexMatch`/`util.validateSchema` نداره و نباید هم داشته باشه** — دلایل:
1. مدل اعتماد فرق داره: این عبارت‌ها رو طراح UI (نه یک کاربر نهایی ناشناس) می‌نویسه، و فقط دادهٔ صفحه را می‌بینند؛ اضافه کردن RE2/ajv این‌جا فقط وزن بروزر رو (با WASM) زیاد می‌کنه بدون این‌که مرز امنیتی جدیدی اضافه کنه.
2. اگر یک عبارت طراحی حاوی regex باشه، از `RegExp` بومی جاوااسکریپت مرورگر استفاده می‌کنه — همون ریسک ReDoS بومی JS هنوز این‌جا صادقانه باقی مونده (مستند نشده جای دیگه، این سند اولین جاییه که این gap رو صریح می‌گه).

---

## ۶. فهرست پکیج‌های یوتیلیتی — قدیمی و جدید

| پکیج | از قبل بود؟ | کجا واقعاً استفاده می‌شه |
|---|---|---|
| `zod` | قبلی | schema های runtime سمت سرور (`AiModelGatewayAdapter`, corePack aiActions, بسیاری جای دیگه) |
| `ajv` / `ajv-formats` | **این‌ها به‌صورت transitive از قبل بودن** (از `@modelcontextprotocol/sdk`/`prisma`/`vite-plugin-pwa`، همون نسخه‌ی ۸.۲۰.۰/۳.۰.۱) — امروز صریح/پین‌شده کردیم | `src/server/utils/jsonSchemaValidate.ts`، از اون‌جا در corePack `ai.llm-structured` و هر دو سندباکس (`util.validateSchema`) |
| `re2-wasm` | **جدید، ۲۰۲۶-۰۷-۱۶** | `src/server/utils/safeRegex.ts`، از اون‌جا در corePack `text.regex-match` و هر دو سندباکس (`util.regexMatch`) |
| `cron-parser` | قبلی | زمان‌بندی‌های سرور (خارج از scope این سند) |
| `adm-zip` / `jszip` | قبلی | استخراج/ساخت آرتیفکت‌های پکیج |
| `bcryptjs`, `jsonwebtoken`, `nodemailer` | قبلی | auth، ایمیل — خارج از scope این سند |

---

## قاعده‌ی کلی برای اضافه کردن یوتیلیتی جدید در آینده

اگر یک قابلیت جدید (مثلاً یک پارسر CSV یا یک تولیدکننده‌ی ID) نیاز شد:
1. اول در `src/server/utils/` یک پریمیتیو کانونیک بسازید (مثل الگوی `safeRegex.ts`/`jsonSchemaValidate.ts`) — یک‌بار، در کل پلتفرم قابل استفاده.
2. اگر لازمه در Server Functions هم در دسترس باشه، چون آن سندباکس یک رشته‌ی مستقل (`eval: true`) است، منطق باید **inline duplicate** بشه (نه import) — دقیقاً مثل کاری که برای `util.regexMatch`/`validateSchema` انجام شد.
3. Package API handlers هم روی همان ایزوله اجرا می‌شن: یوتیلیتی رو در prelude خودشان (`PACKAGE_API_PRELUDE` در `packageApiRuntime.service.ts`) به همان handler همگام worker وصل کنید — پیاده‌سازی دوم نسازید.
4. هیچ‌وقت `require`/`import` خام رو در دسترس کد کاربر (سندباکس‌های بخش ۱ و ۲) قرار ندید — فقط تابع‌های صریح و bounded از طریق `util.*` یا مشابه.
