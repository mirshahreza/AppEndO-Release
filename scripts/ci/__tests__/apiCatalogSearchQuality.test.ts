import { beforeAll, describe, expect, it } from 'vitest';
import { operationRegistry, type OperationDefinition } from '../../../src/server/services/api-catalog/operationRegistry';
import { awaitBuiltInOperationsRegistered } from '../../../src/server/services/api-catalog/builtInOperations';
import { searchOperations } from '../../../src/server/services/api-catalog/operationSearch';

/**
 * #31 Phase 2 — find_operations search quality in Persian and English. Each case is one request
 * said both ways, worded the way people ask rather than like the stored example prompts, across
 * every operation family. The rates below are floors: raise them when search gets better, never
 * lower them to let a change through.
 */

type SearchCase = { operation: string; en: string; fa: string };

const CASES: SearchCase[] = [
  { operation: 'core.about.get', en: 'which release of the platform is running', fa: 'نسخهٔ فعلی پلتفرم چند است' },
  { operation: 'core.apiCatalog.callLog', en: 'which API calls did the assistant make today', fa: 'دستیار امروز چه APIهایی را صدا زد' },
  { operation: 'core.apiCatalog.listQuotas', en: 'how many API calls is each user allowed', fa: 'سقف تعداد فراخوانی API برای کاربران چقدر است' },
  { operation: 'core.baseInfo.tree', en: 'show the whole list of cities in base info', fa: 'فهرست کامل شهرها در اطلاعات پایه را نشان بده' },
  { operation: 'core.baseInfo.create', en: 'add Tabriz to the cities list', fa: 'تبریز را به فهرست شهرها اضافه کن' },
  { operation: 'core.baseInfo.delete', en: 'remove the duplicate city entry', fa: 'شهر تکراری را از اطلاعات پایه پاک کن' },
  { operation: 'core.businessHours.get', en: 'what are our office working hours', fa: 'ساعت کاری اداره چیست' },
  { operation: 'core.cache.clear', en: 'flush the whole cache', fa: 'کل کش را خالی کن' },
  { operation: 'core.cache.status', en: 'is the cache healthy and how full is it', fa: 'وضعیت کش چطور است' },
  { operation: 'core.dashboard.summary', en: 'give me the home page numbers', fa: 'آمار صفحهٔ اصلی را بده' },
  { operation: 'core.dataApi.publish', en: 'make the customers data API live', fa: 'API دادهٔ مشتریان را منتشر کن' },
  { operation: 'core.dataApi.list', en: 'which data APIs do we have', fa: 'چه APIهای داده‌ای داریم' },
  { operation: 'core.dataSources.testAll', en: 'check that every database connection works', fa: 'همهٔ اتصال‌های پایگاه داده را امتحان کن' },
  { operation: 'core.feedback.send', en: 'tell the team the save button does nothing', fa: 'به تیم بگو دکمهٔ ذخیره کار نمی‌کند' },
  { operation: 'core.feedback.mine', en: 'what happened to the issues I reported', fa: 'گزارش‌هایی که فرستادم به کجا رسید' },
  { operation: 'core.feedback.vote', en: 'upvote the dark mode suggestion', fa: 'به پیشنهاد حالت تاریک رأی بده' },
  { operation: 'core.httpConnections.list', en: 'which outside services are connected', fa: 'به چه سرویس‌های بیرونی وصل هستیم' },
  { operation: 'core.inbox.list', en: 'what is new in my inbox', fa: 'صندوق ورودی من چه چیز تازه‌ای دارد' },
  { operation: 'core.inbox.markDone', en: 'I finished this inbox item, close it', fa: 'این مورد صندوق را انجام‌شده بزن' },
  { operation: 'core.inbox.deleteFolder', en: 'get rid of the old projects folder in my inbox', fa: 'پوشهٔ پروژه‌های قدیمی صندوقم را حذف کن' },
  { operation: 'core.jobs.cancel', en: 'stop the export job that is still running', fa: 'کار خروجی گرفتن که هنوز در حال اجراست را لغو کن' },
  { operation: 'core.jobs.list', en: 'which background jobs are queued', fa: 'چه کارهای پس‌زمینه‌ای در صف هستند' },
  { operation: 'core.logs.list', en: 'show me the latest server errors', fa: 'آخرین خطاهای سرور را نشان بده' },
  { operation: 'core.messageDispatches.mine', en: 'emails and texts that were sent to me', fa: 'ایمیل‌ها و پیامک‌هایی که برای من فرستاده شده' },
  { operation: 'core.messages.send', en: 'reply to Sara in our conversation', fa: 'در گفتگو با سارا جواب بده' },
  { operation: 'core.messages.list', en: 'my chats with other users', fa: 'گفتگوهای من با کاربران دیگر' },
  { operation: 'core.notifications.list', en: 'what alerts did I get', fa: 'چه اعلان‌هایی برایم آمده' },
  { operation: 'core.notifications.preferences', en: 'how am I notified about new tasks', fa: 'تنظیمات اعلان من برای کارهای جدید چیست' },
  { operation: 'core.platform.listPageModules', en: 'which pages are registered in the platform', fa: 'چه صفحه‌هایی در پلتفرم ثبت شده' },
  { operation: 'core.platform.listNavigations', en: 'list the menus of the portals', fa: 'منوهای پورتال‌ها را فهرست کن' },
  { operation: 'core.platform.addPageToPortalMenu', en: 'put the reports page in the portal menu', fa: 'صفحهٔ گزارش‌ها را به منوی پورتال اضافه کن' },
  { operation: 'core.platform.listWebFonts', en: 'which web fonts are installed', fa: 'چه فونت‌هایی نصب شده' },
  { operation: 'core.profile.get', en: 'show my profile', fa: 'پروفایل من را نشان بده' },
  { operation: 'core.profile.setField', en: 'update my email address', fa: 'نشانی ایمیلم را عوض کن' },
  { operation: 'core.profile.linkedIdentities', en: 'which logins are linked to my account', fa: 'چه حساب‌های ورودی به حساب من وصل است' },
  { operation: 'core.recordEvents.list', en: 'what changed on invoice 12 and who did it', fa: 'چه کسی فاکتور ۱۲ را تغییر داد' },
  { operation: 'core.recordPolicy.explain', en: 'why can Ali not see this contract', fa: 'چرا علی این قرارداد را نمی‌بیند' },
  { operation: 'core.recordPolicy.policies', en: 'list the record access policies', fa: 'سیاست‌های دسترسی رکورد را فهرست کن' },
  { operation: 'core.retention.dryRun', en: 'what would be deleted by the data retention rules', fa: 'قوانین نگهداری داده چه چیزهایی را پاک می‌کند' },
  { operation: 'core.roles.list', en: 'what roles are there', fa: 'چه نقش‌هایی تعریف شده' },
  { operation: 'core.roles.create', en: 'make a new auditors role', fa: 'یک نقش جدید به نام حسابرسان بساز' },
  { operation: 'core.scheduler.list', en: 'which tasks run on a timetable', fa: 'چه کارهایی زمان‌بندی شده‌اند' },
  { operation: 'core.scheduler.previewCron', en: 'when would the cron expression 0 2 * * * run', fa: 'عبارت کرون ۰ ۲ * * * کی اجرا می‌شود' },
  { operation: 'core.scheduler.runNow', en: 'start the nightly report task now', fa: 'کار گزارش شبانه را همین حالا اجرا کن' },
  { operation: 'core.scopeMemberships.remove', en: 'take Ali out of the sales unit', fa: 'علی را از واحد فروش خارج کن' },
  { operation: 'core.scopeMemberships.history', en: 'who joined or left the finance unit', fa: 'چه کسانی به واحد مالی آمدند یا رفتند' },
  { operation: 'core.settings.performance', en: 'show the performance settings', fa: 'تنظیمات کارایی را نشان بده' },
  { operation: 'core.users.list', en: 'who are the users of the system', fa: 'کاربران سیستم چه کسانی هستند' },
  { operation: 'core.users.create', en: 'add an account for the new hire Reza', fa: 'برای رضا که تازه استخدام شده حساب کاربری بساز' },
  { operation: 'core.users.lock', en: 'block Ali from signing in', fa: 'ورود علی را مسدود کن' },
  { operation: 'core.users.unlock', en: 'let the locked user sign in again', fa: 'قفل حساب کاربر را باز کن' },
  { operation: 'core.users.resetPassword', en: 'Sara forgot her password, give her a new one', fa: 'سارا رمزش را فراموش کرده، رمز تازه بده' },
  { operation: 'core.users.setRoles', en: 'make Reza a manager', fa: 'به رضا نقش مدیر بده' },
  { operation: 'core.workflowRuns.start', en: 'kick off the purchase approval process', fa: 'فرایند تأیید خرید را راه بینداز' },
  { operation: 'core.workflowRuns.cancel', en: 'abort workflow run 31', fa: 'اجرای گردش کار ۳۱ را لغو کن' },
  { operation: 'core.workflowRuns.resume', en: 'continue the paused workflow run', fa: 'اجرای متوقف‌شدهٔ گردش کار را ادامه بده' },
  { operation: 'core.workflowRuns.inspect', en: 'where is run 31 stuck', fa: 'اجرای ۳۱ کجا گیر کرده' },
  { operation: 'core.workflows.list', en: 'what workflows have we built', fa: 'چه گردش‌کارهایی ساخته‌ایم' },
  { operation: 'core.workflows.validate', en: 'check the leave workflow for mistakes', fa: 'گردش کار مرخصی را از نظر خطا بررسی کن' },
  { operation: 'core.workflows.revisions', en: 'older versions of the purchase workflow', fa: 'نسخه‌های قبلی گردش کار خرید' },
  { operation: 'core.workflows.delete', en: 'throw away the test workflow', fa: 'گردش کار آزمایشی را حذف کن' },
  { operation: 'core.workflowDesign.applyDraftOperations', en: 'put a manager approval step into the leave workflow', fa: 'یک مرحلهٔ تأیید مدیر در گردش کار مرخصی بگذار' },
  { operation: 'core.workflowDesign.authoringGuide', en: 'how do I design a workflow here', fa: 'چطور اینجا گردش کار طراحی کنم' },
  { operation: 'core.workItems.inbox', en: 'what is on my to-do list', fa: 'چه کارهایی روی میز من است' },
  { operation: 'core.workItems.claim', en: 'I will take task 18 myself', fa: 'کار ۱۸ را خودم برمی‌دارم' },
  { operation: 'core.workItems.history', en: 'everything that happened on task 18', fa: 'سابقهٔ کامل کار ۱۸' },
  { operation: 'core.workItems.comment', en: 'leave a note on task 18', fa: 'روی کار ۱۸ یادداشت بگذار' },
];

/** Questions about a number, for lists across the catalog: the answer is the total of the list. */
const COUNT_CASES: Array<SearchCase & { ar: string }> = [
  { operation: 'core.users.list', en: 'how many active users do we have', fa: 'چند کاربر فعال در سامانه داریم؟', ar: 'كم عدد المستخدمين النشطين' },
  { operation: 'core.users.list', en: 'count users', fa: 'تعداد کاربران', ar: 'كم مستخدم لدينا' },
  { operation: 'core.roles.list', en: 'how many roles are there', fa: 'چند نقش داریم', ar: 'كم عدد الأدوار' },
  { operation: 'core.workflows.list', en: 'number of workflows', fa: 'تعداد گردش‌کارها', ar: 'كم عدد سير العمل' },
  { operation: 'core.dataSources.list', en: 'how many databases are there', fa: 'چند پایگاه داده داریم', ar: 'كم قاعدة بيانات لدينا' },
  { operation: 'core.dataApi.list', en: 'how many data APIs do we have', fa: 'چند Data API داریم', ar: 'كم عدد واجهات البيانات' },
  { operation: 'core.jobs.list', en: 'how many background jobs are there', fa: 'چند کار پس‌زمینه داریم', ar: 'كم عدد المهام الخلفية' },
  { operation: 'core.scheduler.list', en: 'how many scheduled tasks do we have', fa: 'چند کار زمان‌بندی‌شده داریم', ar: 'كم عدد المهام المجدولة' },
  { operation: 'core.documents.list', en: 'how many documents do I have', fa: 'چند سند دارم', ar: 'كم عدد مستنداتي' },
  { operation: 'core.serverFunctions.list', en: 'how many server functions do we have', fa: 'چند سرور فانکشن داریم', ar: 'كم عدد دوال الخادم' },
  { operation: 'core.httpConnections.list', en: 'how many HTTP connections are there', fa: 'چند اتصال HTTP داریم', ar: 'كم عدد اتصالات HTTP' },
  { operation: 'core.notifications.unreadCount', en: 'how many unread notifications do I have', fa: 'چند اعلان خوانده‌نشده دارم', ar: 'كم عدد الإشعارات غير المقروءة' },
  { operation: 'core.platform.listWebFonts', en: 'how many web fonts are there', fa: 'چند قلم وب داریم', ar: 'كم عدد خطوط الويب' },
];

/** Floors per language (share of cases), at the rates of 2026-12-19 with every platform route described; raise them when search gets better. */
const FLOORS = {
  en: { top1: 0.73, top5: 0.88 },
  fa: { top1: 0.67, top5: 0.88 },
};

let OPERATIONS: OperationDefinition[];

beforeAll(async () => {
  await awaitBuiltInOperationsRegistered();
  OPERATIONS = operationRegistry.list();
});

const rank = (prompt: string, expected: string): number => (
  searchOperations(prompt, OPERATIONS, 5).findIndex((operation) => operation.id === expected)
);

describe('find_operations search quality, Persian and English (#31 Phase 2)', () => {
  it('only asks for operations that exist', () => {
    const ids = new Set(OPERATIONS.map((operation) => operation.id));
    expect(CASES.filter((item) => !ids.has(item.operation)).map((item) => item.operation)).toEqual([]);
  });

  for (const language of ['en', 'fa', 'ar'] as const) {
    it(`${language}: a question about a number finds the list it counts among the first five`, () => {
      const ranks = COUNT_CASES.map((item) => `${item.operation} "${item[language]}": ${rank(item[language], item.operation) + 1}`);
      console.log(`[count questions] ${language}\n${ranks.join('\n')}`);
      expect(ranks.filter((line) => line.endsWith(': 0'))).toEqual([]);
      expect(rank(COUNT_CASES[0]![language], 'core.users.list')).toBe(0);
    });
  }

  for (const language of ['en', 'fa'] as const) {
    it(`${language}: finds the right operation often enough`, () => {
      const ranks = CASES.map((item) => ({ item, at: rank(item[language], item.operation) }));
      const share = (hit: (at: number) => boolean) => ranks.filter(({ at }) => hit(at)).length / CASES.length;
      const top1 = share((at) => at === 0);
      const top5 = share((at) => at >= 0);
      const misses = ranks.filter(({ at }) => at < 0).map(({ item }) => `${item.operation}: "${item[language]}"`);
      console.log(`[search quality] ${language}: top-1 ${(top1 * 100).toFixed(0)}% · top-5 ${(top5 * 100).toFixed(0)}% of ${CASES.length}\n${misses.join('\n')}`);
      expect(top1, 'top-1 rate').toBeGreaterThanOrEqual(FLOORS[language].top1);
      expect(top5, `top-5 rate; misses:\n${misses.join('\n')}`).toBeGreaterThanOrEqual(FLOORS[language].top5);
    });
  }
});
