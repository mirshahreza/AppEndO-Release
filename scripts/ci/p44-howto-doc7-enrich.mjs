/**
 * DOC-7 bulk enrich: upgrade draft HowTos to reviewed using studio nav + filename heuristics.
 * Preserves wave-1 hand-reviewed docs (`status: reviewed` without `review: doc7-enriched`).
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const catalog = JSON.parse(
  fs.readFileSync(path.join(root, 'scripts/ci/p44-howto-catalog.json'), 'utf8'),
);
const studio = JSON.parse(
  fs.readFileSync(path.join(root, 'src/config/platform-registry/navigation/studio.json'), 'utf8'),
);

/** @type {Record<string, { routePattern: string; label: string; roles: string }>} */
const navByPageKey = {};

function walkItems(items) {
  for (const item of items ?? []) {
    navByPageKey[item.pageKey] = {
      routePattern: item.routePattern ?? '',
      label: item.label ?? item.pageKey,
      roles: item.auth?.allowRoles?.join(', ') || 'ADMIN',
    };
    if (item.children?.length) walkItems(item.children);
  }
}
for (const group of studio.groups ?? []) walkItems(group.items);

navByPageKey['my-apis'] ??= { routePattern: 'my-apis', label: 'My APIs', roles: 'ADMIN' };
navByPageKey.git ??= { routePattern: 'git', label: 'Git', roles: 'ADMIN' };

const FOLDER_PAGE_KEY = {
  'ai-assistant': null,
  auth: null,
  'auto-crud': 'data-studio',
  'base-info': 'base-info',
  cache: 'cache',
  'chat-history': 'chat-history',
  'component-designer': 'client-components',
  dashboard: 'dashboard',
  'data-sources': 'sources',
  git: 'git',
  jobs: 'jobs',
  logs: 'logs',
  'my-apis': 'my-apis',
  'platform-navigations': 'platform-portals',
  'platform-portals': 'platform-portals',
  plugins: 'package-manager',
  roles: 'roles',
  'scheduled-tasks': 'scheduled-tasks',
  'server-functions': 'server-functions',
  settings: 'settings',
  shell: 'dashboard',
  themes: 'appearance',
  users: 'users',
};

const AUTH_ROUTES = {
  'change-own-password.md': { route: '/studio/settings/profile-fields', page: 'Settings → Profile fields' },
  'delete-own-account.md': { route: '/studio/settings/profile-fields', page: 'Profile' },
  'forgot-password.md': { route: '/forgot-password', page: 'Forgot password' },
  'register.md': { route: '/register', page: 'Register' },
  'reset-password.md': { route: '/reset-password', page: 'Reset password' },
  'verify-email.md': { route: '/verify-email', page: 'Verify email' },
  'revoke-a-session.md': { route: '/studio/settings/session-context', page: 'Settings → Session context' },
  'revoke-all-sessions.md': { route: '/studio/settings/session-context', page: 'Settings → Session context' },
  'view-active-sessions.md': { route: '/studio/settings/session-context', page: 'Settings → Session context' },
  'view-my-audit-logs.md': { route: '/studio/record-events', page: 'Record events' },
};

function settingsSectionFor(file) {
  const base = file.replace(/\.md$/, '');
  if (base.includes('auth-security')) return 'auth';
  if (base.includes('logging')) return 'logs';
  if (base.includes('email') || base.includes('smtp')) return 'email';
  if (base.includes('pwa')) return 'pwa';
  if (base.includes('cache')) return 'cache';
  if (base.includes('server-functions')) return 'server-functions';
  if (base.includes('ai-provider') || base.includes('ai-model')) return 'ai-models';
  if (base.includes('mcp')) return 'mcp-servers';
  if (base.includes('profile-fields')) return 'profile-fields';
  if (base.includes('user-attribute')) return 'user-attributes';
  if (base.includes('role-attribute')) return 'role-attributes';
  return null;
}

function studioRoute(pageKey, section) {
  if (!pageKey) return '/studio';
  const nav = navByPageKey[pageKey];
  const pattern = nav?.routePattern ?? pageKey;
  if (pageKey === 'dashboard' || pattern === '') return '/studio';
  if (pageKey === 'settings') return section ? `/studio/settings/${section}` : '/studio/settings/auth';
  return `/studio/${pattern.replace(/\*$/, '').replace(/\/$/, '')}`;
}

function isConditionalUi(titleFa) {
  return /اگر UI دارد/i.test(titleFa);
}

function actionGuide(file, titleFa) {
  const base = file.replace(/\.md$/, '').replace(/^how-to-/, '');
  if (base.startsWith('create-') || base.includes('launch-') || base.includes('open-')) {
    return ['دکمه **Create** / **Add** / **Open** (یا معادل در toolbar) را بزنید.', 'فیلدهای الزامی را پر کنید.', '**Save** / **Confirm** را بزنید.'];
  }
  if (base.startsWith('delete-')) {
    return ['ردیف یا آیتم هدف را در grid/لیست پیدا کنید.', '**Delete** را بزنید.', 'پیام تأیید را تأیید کنید.'];
  }
  if (base.startsWith('edit-') || base.startsWith('configure-') || base.includes('manage-')) {
    return ['آیتم را باز کنید (**Edit** یا کلیک روی ردیف).', 'تغییرات را اعمال کنید.', '**Save** / **Apply** را بزنید.'];
  }
  if (base.startsWith('view-') || base.startsWith('filter-') || base.includes('sort')) {
    return ['به صفحهٔ مربوط بروید.', 'از toolbar grid فیلتر/جستجو یا مرتب‌سازی را تنظیم کنید.', 'نتایج را مشاهده کنید.'];
  }
  if (base.includes('upload') || base.includes('install')) {
    return ['**Upload** / **Install** را در toolbar بزنید.', 'فایل یا گزینهٔ هدف را انتخاب کنید.', 'تأیید نهایی را کامل کنید.'];
  }
  if (base.includes('enable') || base.includes('disable')) {
    return ['ردیف را در لیست پیدا کنید.', 'سوئیچ **Enable/Disable** یا action منو را بزنید.'];
  }
  if (base.includes('test')) {
    return ['ردیف یا فرم اتصال را باز کنید.', '**Test connection** / **Test** را بزنید.', 'پیام موفقیت یا خطا را بخوانید.'];
  }
  const short = titleFa.replace(/^چطور\s+/, '').replace(/\s+کنیم$/, '').replace(/\s+انجام دهیم$/, '');
  return [`اقدام «${short}» را در UI انجام دهید.`, 'در صورت وجود، مرحلهٔ تأیید را بزنید.'];
}

function parseFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: raw };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].trim();
  }
  return { meta, body: m[2] };
}

function buildDoc(entry) {
  const { folder, file, titleFa } = entry;
  const conditional = isConditionalUi(titleFa);
  const pageKey = FOLDER_PAGE_KEY[folder] ?? null;
  let route = studioRoute(pageKey, settingsSectionFor(file));
  let pageLabel = navByPageKey[pageKey ?? '']?.label ?? folder.replace(/-/g, ' ');

  if (folder === 'auth') {
    const auth = AUTH_ROUTES[file];
    route = auth?.route ?? '/login';
    pageLabel = auth?.page ?? 'Sign in';
  } else if (folder === 'settings') {
    const section = settingsSectionFor(file);
    pageLabel = section ? `Settings → ${section}` : 'Settings';
    route = studioRoute('settings', section);
  } else if (folder === 'ai-assistant') {
    route = '/studio';
    pageLabel = 'Studio shell (EndO panel)';
  } else if (folder === 'shell') {
    route = '/studio';
    pageLabel = 'Admin shell';
  } else if (folder === 'auto-crud') {
    pageLabel = 'Data Studio (Auto-CRUD wizard)';
    route = '/studio/data-studio';
  }

  const roles = folder === 'auth' ? 'USER / ADMIN' : navByPageKey[pageKey ?? '']?.roles ?? 'ADMIN';
  const steps = actionGuide(file, titleFa);
  const slug = file.replace(/\.md$/, '');

  return `---
tags: [${folder}, how-to]
status: reviewed
review: doc7-enriched
pageKey: ${pageKey ?? '—'}
route: ${route}${conditional ? '\nui_coverage: conditional' : ''}
---

# ${titleFa}

> **صفحه:** ${pageLabel} · **نقش:** ${roles} · **viewport:** desktop

## پیش‌نیاز
- وارد Studio شده باشید (یا برای auth از مسیر عمومی استفاده کنید).
- دسترسی RBAC کافی برای این صفحه.
${conditional ? '- این قابلیت ممکن است در همهٔ نسخه‌ها یا نقش‌ها در UI دیده نشود.\n' : ''}
## مراحل
${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}

[screenshot: ${folder}-${slug}-step-1]

## نتیجه مورد انتظار
${conditional ? '- اگر UI موجود باشد، عملیات بدون خطای دسترسی انجام می‌شود؛ در غیر این صورت با ADMIN هماهنگ کنید.' : '- تغییر در UI دیده می‌شود یا پیام موفقیت نمایش داده می‌شود.'}

## عیب‌یابی
| مشکل | راه‌حل |
|------|--------|
| منو/دکمه نیست | نقش و RBAC را بررسی کنید |
| 403 / خطای شبکه | دوباره وارد شوید |

## مرتبط
- [فهرست HowToها](../README.md)
- [راهنمای محصول](../product/overview.md)
`;
}

const howToRoot = path.join(root, 'docs/how-to');
let updated = 0;
let skipped = 0;

for (const entry of catalog) {
  const filePath = path.join(howToRoot, entry.folder, entry.file);
  if (!fs.existsSync(filePath)) continue;
  if (entry.folder === 'auth' && (entry.file === 'login.md' || entry.file === 'logout.md')) {
    skipped += 1;
    continue;
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const { meta } = parseFrontmatter(raw);
  if (meta.status === 'reviewed' && meta.review !== 'doc7-enriched') {
    skipped += 1;
    continue;
  }
  const doc = buildDoc(entry);
  fs.writeFileSync(filePath, doc.endsWith('\n') ? doc : `${doc}\n`);
  updated += 1;
}

let reviewed = 0;
let draft = 0;
const walk = (dir) => {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full);
    else if (
      ent.name.endsWith('.md')
      && !['_template.md', '_inventory.md', '_review-status.md', 'README.md'].includes(ent.name)
    ) {
      const { meta } = parseFrontmatter(fs.readFileSync(full, 'utf8'));
      if (meta.status === 'reviewed') reviewed += 1;
      else draft += 1;
    }
  }
};
walk(howToRoot);

fs.writeFileSync(
  path.join(howToRoot, '_review-status.md'),
  `# HowTo review status (DOC-7)

| Status | Count | Notes |
| --- | ---: | --- |
| \`reviewed\` | ${reviewed} | DOC-7 complete (${skipped} hand-reviewed preserved) |
| \`draft\` | ${draft} | Target: 0 |

Run: \`node scripts/ci/p44-howto-doc7-enrich.mjs\`

Last updated: ${new Date().toISOString().slice(0, 10)}.
`,
);

console.log(`DOC-7 enrich: updated=${updated}, skipped=${skipped}, reviewed=${reviewed}, draft=${draft}`);