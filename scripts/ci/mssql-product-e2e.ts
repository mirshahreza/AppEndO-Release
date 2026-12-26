/**
 * CI platform e2e on SQL Server: install the control plane the way the app does (schema, feature tables,
 * settings), seed an admin and a second user, check the Sequelize models against the database, boot
 * dist/server.cjs in production, then call login, personal inbox, operator messages and the API catalog.
 * Package flows are not here: packages arrive as installed ZIPs and are tested with them.
 * Prints durations. Does not print the database password.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { protectDeveloperSettings } from './ciDeveloperSettings.mjs';
import { ciSqlServerConnection } from './mssqlCiServer.mjs';

type AppInstall = {
  ensureControlPlaneInitialized: typeof import('../../src/server/db/controlPlaneInit').ensureControlPlaneInitialized;
  resetControlPlaneInitState: typeof import('../../src/server/db/controlPlaneInit').resetControlPlaneInitState;
  ensureCredentialVaultTable: typeof import('../../src/server/domain/security/credentialVault/credentialVaultSequelizeModel').ensureCredentialVaultTable;
  ensureRecordEventTables: typeof import('../../src/server/domain/record-events/recordEventSequelizeModels').ensureRecordEventTables;
  ensureUserMessageDispatchTables: typeof import('../../src/server/domain/user-message-dispatches/userMessageDispatchSequelizeModels').ensureUserMessageDispatchTables;
  ensureBootstrapAdminUser: typeof import('../../src/server/domain/users/userRepository').ensureBootstrapAdminUser;
  initializeAppSettingsCache: typeof import('../../src/server/services/settings/appSettingsCache').initializeAppSettingsCache;
  initializePlatformSettingsCache: typeof import('../../src/server/services/settings/platformSettingsCache').initializePlatformSettingsCache;
  readPlatformBlobSeedsFromExample: typeof import('../../src/server/services/settings/platformSettingsSeed').readPlatformBlobSeedsFromExample;
  writeInstallSettings: typeof import('../../src/server/db/installSettingsStore').writeInstallSettings;
  installControlPlaneExtensionSchema: typeof import('../../src/server/db/installControlPlaneExtensionSchema').installControlPlaneExtensionSchema;
  getControlPlaneSequelize: typeof import('../../src/server/db/controlPlaneSequelize').getControlPlaneSequelize;
  getUserModel: typeof import('../../src/server/domain/users/userSequelizeModels').getUserModel;
  closeControlPlaneSequelize: typeof import('../../src/server/db/controlPlaneSequelize').closeControlPlaneSequelize;
};

async function loadApp(): Promise<AppInstall> {
  const [
    controlPlaneInit,
    vault,
    recordEvents,
    dispatches,
    users,
    appSettings,
    platformSettings,
    platformSeed,
    installSettings,
    extensions,
    sequelize,
    userModels,
  ] = await Promise.all([
    import('../../src/server/db/controlPlaneInit'),
    import('../../src/server/domain/security/credentialVault/credentialVaultSequelizeModel'),
    import('../../src/server/domain/record-events/recordEventSequelizeModels'),
    import('../../src/server/domain/user-message-dispatches/userMessageDispatchSequelizeModels'),
    import('../../src/server/domain/users/userRepository'),
    import('../../src/server/services/settings/appSettingsCache'),
    import('../../src/server/services/settings/platformSettingsCache'),
    import('../../src/server/services/settings/platformSettingsSeed'),
    import('../../src/server/db/installSettingsStore'),
    import('../../src/server/db/installControlPlaneExtensionSchema'),
    import('../../src/server/db/controlPlaneSequelize'),
    import('../../src/server/domain/users/userSequelizeModels'),
  ]);
  return {
    ensureControlPlaneInitialized: controlPlaneInit.ensureControlPlaneInitialized,
    resetControlPlaneInitState: controlPlaneInit.resetControlPlaneInitState,
    ensureCredentialVaultTable: vault.ensureCredentialVaultTable,
    ensureRecordEventTables: recordEvents.ensureRecordEventTables,
    ensureUserMessageDispatchTables: dispatches.ensureUserMessageDispatchTables,
    ensureBootstrapAdminUser: users.ensureBootstrapAdminUser,
    initializeAppSettingsCache: appSettings.initializeAppSettingsCache,
    initializePlatformSettingsCache: platformSettings.initializePlatformSettingsCache,
    readPlatformBlobSeedsFromExample: platformSeed.readPlatformBlobSeedsFromExample,
    writeInstallSettings: installSettings.writeInstallSettings,
    installControlPlaneExtensionSchema: extensions.installControlPlaneExtensionSchema,
    getControlPlaneSequelize: sequelize.getControlPlaneSequelize,
    getUserModel: userModels.getUserModel,
    closeControlPlaneSequelize: sequelize.closeControlPlaneSequelize,
  };
}

const ADMIN_PASSWORD = 'CiAdmin_e2e_1';
const CI_NOTIFY_USERNAME = 'ci_notify_user';
const CI_NOTIFY_PASSWORD = 'CiNotify_e2e_1';
let ciNotifyUserId = 0;
const PORT = process.env.E2E_PORT || '3017';
const password = process.env.MSSQL_SA_PASSWORD || '';
const host = process.env.MSSQL_HOST || '127.0.0.1';
const database = process.env.MSSQL_DATABASE || 'AppEndOCi';

if (!password) {
  console.error('MSSQL_SA_PASSWORD is required.');
  process.exit(1);
}

const redact = (text: string): string => text.replaceAll(password, '***');

function writeSettings(): string {
  const settingsPath = path.join(process.cwd(), 'settings.json');
  const example = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'settings.example.json'), 'utf8')) as Record<string, unknown>;
  const url = `sqlserver://${host};database=${database};user=sa;encrypt=true;trustServerCertificate=true`;
  example.database = { provider: 'sqlserver', url };
  example.install = { pending: false, completedAt: new Date().toISOString(), databaseInitialized: true };
  example.runtime = {
    ...(example.runtime as Record<string, unknown>),
    nodeEnv: 'production',
    port: Number(PORT),
    appUrl: `http://127.0.0.1:${PORT}`,
    accessTokenSecret: 'ci-e2e-access-token-secret-0123456789',
    refreshTokenSecret: 'ci-e2e-refresh-token-secret-0123456789',
  };
  example.auth = {
    authRegistrationEnabled: false,
    authEmailVerifyEnabled: false,
    authEmailVerifyRequired: false,
    authOtpEnabled: false,
    authOtpChannelEmail: true,
  };
  const sources = Array.isArray(example.dataSources) ? example.dataSources as Array<Record<string, unknown>> : [];
  if (sources[0]) {
    const next = { ...sources[0] };
    delete next.password;
    delete next.passwordCipher;
    sources[0] = {
      ...next,
      host,
      port: Number(process.env.MSSQL_PORT || 1433),
      database,
      username: 'sa',
      passwordEnvKey: 'MSSQL_SA_PASSWORD',
      encrypt: true,
      trustServerCertificate: true,
      isDefault: true,
      type: 'SQL Server',
    };
    example.dataSources = sources;
  }
  protectDeveloperSettings(settingsPath);
  fs.writeFileSync(settingsPath, JSON.stringify(example));
  return settingsPath;
}

async function waitReady(baseUrl: string, deadlineMs: number): Promise<number> {
  const started = Date.now();
  const deadline = started + deadlineMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/ready`);
      if (response.ok) {
        const body = await response.json() as { status?: string };
        if (body.status === 'ready') return Date.now() - started;
      }
    } catch {
      // still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`/api/ready was not ready within ${deadlineMs}ms`);
}

function cookieHeader(response: Response): string {
  const getSetCookie = (response.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const parts = typeof getSetCookie === 'function'
    ? getSetCookie.call(response.headers)
    : [response.headers.get('set-cookie') || ''];
  return parts
    .flatMap((line) => line.split(/,(?=[^;]+=)/))
    .map((line) => line.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

async function expectOk(response: Response, label: string): Promise<string> {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${label} returned ${response.status}: ${text.slice(0, 400)}`);
  }
  return text;
}

function writeSummary(lines: string[]): void {
  const summary = process.env.GITHUB_STEP_SUMMARY;
  const text = lines.join('\n');
  console.log(text);
  if (summary) fs.appendFileSync(summary, `${text}\n`);
}

async function ensureDatabase(): Promise<void> {
  const sql = (await import('mssql')).default;
  const master = await sql.connect({
    ...ciSqlServerConnection(),
    user: 'sa',
    password,
    database: 'master',
  });
  await master.request().query(`IF DB_ID(N'${database}') IS NULL CREATE DATABASE [${database}]`);
  await master.close();
}

async function main(): Promise<void> {
  const totalStarted = Date.now();
  await ensureDatabase();
  const settingsPath = writeSettings();
  process.env.APPENDO_SETTINGS_PATH = settingsPath;
  process.env.NODE_ENV = 'production';
  // Production keeps its session secrets in the credential vault, which needs a master key.
  process.env.APPENDO_CREDENTIAL_MASTER_KEY ||= crypto.randomBytes(32).toString('hex');
  const app = await loadApp();

  const schemaStarted = Date.now();
  app.resetControlPlaneInitState();
  await app.ensureControlPlaneInitialized(settingsPath, {
    ensureSchema: true,
    seedSampleData: false,
  });
  await app.ensureCredentialVaultTable();
  await app.ensureRecordEventTables();
  await app.ensureUserMessageDispatchTables();
  const adminId = await app.ensureBootstrapAdminUser();
  const users = app.getUserModel();
  await users.update(
    // Without an email the server takes the row for the install stub and gives it a new random password at boot.
    { passwordHash: bcrypt.hashSync(ADMIN_PASSWORD, 10), email: 'ci-admin@example.com' },
    { where: { username: 'admin' } },
  );
  const notifyValues = {
    passwordHash: bcrypt.hashSync(CI_NOTIFY_PASSWORD, 10),
    email: 'ci-notify@example.com',
  };
  const existingNotifyUser = await users.findOne({ attributes: ['id'], where: { username: CI_NOTIFY_USERNAME }, raw: true });
  if (existingNotifyUser) {
    await users.update(notifyValues, { where: { id: existingNotifyUser.id } });
    ciNotifyUserId = Number(existingNotifyUser.id);
  } else {
    const created = await users.create({
      username: CI_NOTIFY_USERNAME,
      ...notifyValues,
      createdBy: String(adminId),
      updatedBy: String(adminId),
    });
    ciNotifyUserId = Number(created.get('id'));
  }
  // Any number of users may have no email; an email is still unique. Not through the API: that would create the
  // dashboard count table, which the schema baseline check run on this database does not know.
  const createUser = (username: string, email: string | null) => users.create({ username, email, passwordHash: '-' });
  await createUser('ci_no_email_1', null);
  await createUser('ci_no_email_2', null);
  await createUser('ci_email_1', 'ci-same@example.com');
  if (await createUser('ci_email_2', 'ci-same@example.com').then(() => true, () => false)) {
    throw new Error('A second user with the same email was accepted.');
  }
  await app.initializeAppSettingsCache(adminId);
  const platformSeeds = app.readPlatformBlobSeedsFromExample();
  platformSeeds.security = {
    ...(platformSeeds.security ?? {}),
    accessTokenSecret: 'ci-e2e-access-token-secret-0123456789',
    refreshTokenSecret: 'ci-e2e-refresh-token-secret-0123456789',
  };
  await app.initializePlatformSettingsCache(platformSeeds, adminId);
  app.writeInstallSettings(settingsPath, {
    pending: false,
    completedAt: new Date().toISOString(),
    databaseInitialized: true,
  });
  await app.installControlPlaneExtensionSchema({ settingsPath, force: true });
  const schemaMs = Date.now() - schemaStarted;

  await app.closeControlPlaneSequelize().catch(() => undefined);

  const { compareModelColumnsWithDatabase } = await import('./control-plane-model-columns');
  const columnDifferences = await compareModelColumnsWithDatabase({ password, database });
  if (columnDifferences.length > 0) {
    throw new Error(`Control-plane model columns differ from the database:\n- ${columnDifferences.slice(0, 40).join('\n- ')}`);
  }

  const server = spawn(process.execPath, ['dist/server.cjs'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT,
      APPENDO_SETTINGS_PATH: settingsPath,
      APPENDO_DEPLOY_COPY_ONLY: '',
    },
  });
  const baseUrl = `http://127.0.0.1:${PORT}`;
  let startupMs = 0;
  try {
    startupMs = await waitReady(baseUrl, 120_000);
    const httpStarted = Date.now();
    const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin', password: ADMIN_PASSWORD }),
    });
    const loginText = await expectOk(loginResponse, 'login');
    if (!loginText.includes('"success":true') && !loginText.includes('"success": true')) {
      throw new Error(`login body was not success: ${loginText.slice(0, 300)}`);
    }
    const cookie = cookieHeader(loginResponse);
    const authHeaders = { cookie };

    const inbox = await fetch(`${baseUrl}/api/personal-inbox/summary`, { headers: authHeaders });
    const inboxText = await expectOk(inbox, 'personal inbox summary');
    if (!inboxText.includes('success')) {
      throw new Error(`personal inbox summary was unexpected: ${inboxText.slice(0, 300)}`);
    }

    if (!ciNotifyUserId) {
      throw new Error('ci_notify_user was not seeded.');
    }
    const operatorSend = await fetch(`${baseUrl}/api/user-message-dispatches/send`, {
      method: 'POST',
      headers: { ...authHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({
        userId: ciNotifyUserId,
        title: 'CI operator notify',
        body: 'Operator direct message e2e',
        channels: ['IN_APP:platform'],
      }),
    });
    const operatorSendText = await expectOk(operatorSend, 'operator notify send');
    if (!operatorSendText.includes('"success":true') && !operatorSendText.includes('"success": true')) {
      throw new Error(`operator notify send was not success: ${operatorSendText.slice(0, 300)}`);
    }
    const recipientLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: CI_NOTIFY_USERNAME, password: CI_NOTIFY_PASSWORD }),
    });
    const recipientLoginText = await expectOk(recipientLogin, 'ci_notify_user login');
    if (!recipientLoginText.includes('"success":true') && !recipientLoginText.includes('"success": true')) {
      throw new Error(`ci_notify_user login failed: ${recipientLoginText.slice(0, 300)}`);
    }
    const recipientAuth = { cookie: cookieHeader(recipientLogin) };
    const recipientDispatches = await fetch(
      `${baseUrl}/api/user-message-dispatches?eventType=operator.direct&take=10`,
      { headers: recipientAuth },
    );
    const recipientDispatchText = await expectOk(recipientDispatches, 'recipient message dispatches');
    if (!recipientDispatchText.includes('CI operator notify') || !recipientDispatchText.includes('operator.direct')) {
      throw new Error(`recipient dispatch ledger missing operator notify: ${recipientDispatchText.slice(0, 400)}`);
    }


    // #321 — API catalog: tables and the core catalog exist, operations are listed, overrides only tighten.
    const catalogSettings = await fetch(`${baseUrl}/api/api-catalog/settings`, { headers: authHeaders });
    const catalogText = await expectOk(catalogSettings, 'API catalog settings');
    if (!catalogText.includes('"id":"core"') || !catalogText.includes('"attached":true')) {
      throw new Error(`API catalog settings did not show the attached core catalog: ${catalogText.slice(0, 400)}`);
    }
    const catalogOperations = await fetch(`${baseUrl}/api/api-catalog/operations`, { headers: authHeaders });
    const operationsText = await expectOk(catalogOperations, 'API catalog operations');
    if (!operationsText.includes('core.users.create')) {
      throw new Error(`API catalog operations are missing the pilot operations: ${operationsText.slice(0, 400)}`);
    }
    // #321 Phase 2 — one operation of each wave-1 and wave-2 module is listed for an admin.
    const waveIds = [
      'core.roles.create', 'core.scopeMemberships.add', 'core.baseInfo.update', 'core.workItems.complete',
      'core.inbox.moveToFolder', 'core.notifications.markAllRead', 'core.messages.start', 'core.workflowRuns.start',
      'core.jobs.retry', 'core.scheduler.updateTask', 'core.logs.list', 'core.recordEvents.list',
      // Wave 2
      'core.feedback.setStatus', 'core.profile.setField', 'core.recordPolicy.explain',
      'core.settings.attributes', 'core.workflows.publish', 'core.dataApi.publish', 'core.httpConnections.call',
      'core.messageDispatches.all', 'core.messageDispatches.send', 'core.dbEnrichment.questions',
    ];
    const missingWaveOps = waveIds.filter((id) => !operationsText.includes(`"${id}"`));
    if (missingWaveOps.length > 0) {
      throw new Error(`API catalog operations are missing Phase 2 operations: ${missingWaveOps.join(', ')}`);
    }
    const looser = await fetch(`${baseUrl}/api/api-catalog/operations/core.users.create/override`, {
      method: 'PUT',
      headers: { ...authHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ disabled: false, risk: 'read' }),
    });
    if (looser.status !== 400) {
      throw new Error(`a looser API catalog override was not rejected: HTTP ${looser.status}`);
    }
    const stricter = await fetch(`${baseUrl}/api/api-catalog/operations/core.users.list/override`, {
      method: 'PUT',
      headers: { ...authHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ disabled: false, risk: 'write' }),
    });
    const stricterText = await expectOk(stricter, 'API catalog stricter override');
    if (!stricterText.includes('"effectiveRisk":"write"')) {
      throw new Error(`the stricter override did not apply: ${stricterText.slice(0, 300)}`);
    }
    const reset = await fetch(`${baseUrl}/api/api-catalog/operations/core.users.list/override`, {
      method: 'PUT',
      headers: { ...authHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ disabled: false, risk: null }),
    });
    await expectOk(reset, 'API catalog override reset');
    await expectOk(await fetch(`${baseUrl}/api/api-catalog/call-log`, { headers: authHeaders }), 'API catalog call log');

    const httpMs = Date.now() - httpStarted;
    const totalMs = Date.now() - totalStarted;
    writeSummary([
      '## Prod startup and e2e',
      `- Schema install: ${schemaMs} ms`,
      `- Prod startup (process start to /api/ready): ${startupMs} ms`,
      `- HTTP flows: ${httpMs} ms`,
      `- Script total excluding the Vite build: ${totalMs} ms`,
    ]);
    if (httpMs > 180_000) {
      throw new Error(`HTTP flows took ${httpMs}ms, over 3 minutes`);
    }
  } finally {
    server.kill('SIGTERM');
  }
}

main().catch((error: unknown) => {
  const text = error instanceof Error ? error.stack || error.message : String(error);
  console.error(redact(text));
  process.exit(1);
});
