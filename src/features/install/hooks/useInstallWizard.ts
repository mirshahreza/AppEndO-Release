import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { AppToastType } from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import type {
  InstallDatabasePayload,
  InstallEmailPayload,
  InstallRedisPayload,
} from '../../../shared/api/contracts/install/types';
import { INSTALL_WIZARD_API_VERSION, INSTALL_COMPLETE_REDIRECT_PATH } from '../../../shared/api/contracts/install/types';
import { DEFAULT_EMAIL_SMTP } from '../../../shared/api/contracts/messaging/constants';
import type { CacheDriver } from '../../../shared/api/contracts/cache/types';
import {
  fetchInstallStatus,
  installQueryKeys,
  setInstallSetupToken,
  useInstallCompleteMutation,
  useInstallConfigureAdminMutation,
  useInstallInitDatabaseMutation,
  useInstallSaveCapabilitiesMutation,
  useInstallSaveCacheMutation,
  useInstallSaveDatabaseMutation,
  useInstallSaveEmailMutation,
  useInstallSkipEmailMutation,
  useInstallStatusQuery,
  useInstallTestDatabaseMutation,
  useInstallTestEmailMutation,
  useInstallTestRedisMutation,
} from '../../../shared/api/queries/install';
import { refetchPlatformBootQueries } from '../../../shared/api/queries/platform';
import { queryClient } from '../../../shared/api/queryClient';
import {
  findInstallNodeType,
  INSTALL_NODE_TYPE_CAPABILITIES,
  nodeTypeJoinsInstallation,
  suggestNodeName,
  type InstallNodeType,
  type InstallWizardStepId,
} from '../../../shared/install/installWizardSteps';
import { installKey } from '../../../core/culture/translations/cultureKeyHelpers';
import {
  getInstallCacheModeOptions,
  getInstallNodeTypeOptions,
  getInstallWizardStepMeta,
  installErrorDetail,
  installText,
} from '../installWizardI18n';
import { validateInstallWizardStep, validateEmailStep, defaultDatabasePortForProvider } from '../installWizardValidation';
import {
  getAdminFieldErrors,
  getCacheFieldErrors,
  getCapabilitiesFieldErrors,
  getDatabaseFieldErrors,
  getEmailFieldErrors,
} from '../installWizardFieldErrors';
import {
  getInstallWizardStepIds,
  isInstallAdminStepEnabled,
} from '../installWizardStepOrder';
import {
  clearInstallWizardSession,
  readInitialInstallWizardState,
} from '../installWizardSession';
import {
  CONTROL_PLANE_PROVIDER_OPTIONS,
  DEFAULT_CONTROL_PLANE_PROVIDER,
  defaultControlPlaneInstallFields,
  defaultDatabaseNameForProvider,
  defaultDatabaseUsernameForProvider,
  type ControlPlaneProviderId,
} from '../../../shared/api/contracts/install/controlPlaneProviders';
import type { InstallProgressState, InstallProgressStepStatus } from '../InstallProgressDialog';
import { createInstallExecutionStepsWithSkips, resolveInstallExecutionSkipFlags } from '../installExecutionSteps';
import { isSqlServerNamedInstanceHost } from '../../../shared/lib/sqlServerAddress';

const initialWizardState = readInitialInstallWizardState();

const defaultRedis = (): InstallRedisPayload => ({
  host: '127.0.0.1',
  port: 6379,
  password: '',
  dbIndex: 0,
});

const defaultDatabase = (): InstallDatabasePayload => ({
  ...defaultControlPlaneInstallFields(),
  overrideExistingObjects: false,
  seedSampleData: false,
});

const defaultEmail = (): InstallEmailPayload => ({
  smtpHost: '',
  smtpPort: DEFAULT_EMAIL_SMTP.port,
  smtpUser: '',
  smtpPass: '',
  smtpFromEmail: '',
  smtpFromName: '',
  smtpSecure: false,
});

const deriveFromNameFromEmail = (email: string): string => {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  return atIndex > 0 ? trimmed.slice(0, atIndex) : trimmed;
};

const deriveSmtpHostFromEmail = (email: string): string => {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex < 0) {
    return '';
  }
  const domainPart = trimmed.slice(atIndex + 1);
  return domainPart ? `smtp.${domainPart}` : 'smtp.';
};

/** A refused action, shown inside the step until the next attempt. `detail` is the server's own reason. */
export type InstallStepError = { text: string; detail: string | null };

export function useInstallWizard() {
  const t = useCultureT();
  const statusQuery = useInstallStatusQuery();

  const [setupToken, setSetupTokenState] = useState('');
  const [stepIndex, setStepIndex] = useState(initialWizardState.stepIndex);
  const [furthestStepIndex, setFurthestStepIndex] = useState(initialWizardState.furthestStepIndex);
  const [databaseForm, setDatabaseForm] = useState<InstallDatabasePayload>(defaultDatabase());
  const [overrideExistingObjects, setOverrideExistingObjects] = useState(false);
  const [seedSampleData, setSeedSampleDataState] = useState(false);
  const [adminUsername, setAdminUsername] = useState('Admin');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [adminFirstName, setAdminFirstName] = useState('Sys');
  const [adminLastName, setAdminLastName] = useState('Admin');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminProfileImageBody, setAdminProfileImageBody] = useState<string | null>(null);
  const [adminProfileImageBodyXs, setAdminProfileImageBodyXs] = useState<string | null>(null);
  const [adminProfileImageMime, setAdminProfileImageMime] = useState<string | null>(null);
  const adminUsernameManuallyEditedRef = useRef(false);
  const adminEmailManuallyEditedRef = useRef(false);
  const emailSmtpFromEmailManuallyEditedRef = useRef(false);
  const emailFromNameManuallyEditedRef = useRef(false);
  const emailSmtpUserManuallyEditedRef = useRef(false);
  const emailSmtpHostManuallyEditedRef = useRef(false);
  const databaseFormManuallyEditedRef = useRef(false);
  const [nodeType, setNodeTypeState] = useState<InstallNodeType>('full');
  const joinsInstallation = nodeTypeJoinsInstallation(nodeType);
  const [nodeName, setNodeNameState] = useState(() => suggestNodeName('full'));
  const nodeNameManuallyEditedRef = useRef(false);
  const savedStateRestoredRef = useRef(false);
  const [cacheDriver, setCacheDriver] = useState<CacheDriver>('memory');
  const [redisForm, setRedisForm] = useState<InstallRedisPayload>(defaultRedis);
  const [emailForm, setEmailForm] = useState<InstallEmailPayload>(defaultEmail);
  const [emailPasswordSaved, setEmailPasswordSaved] = useState(false);
  const [emailConnectionTested, setEmailConnectionTested] = useState(false);
  const [installServerWarning, setInstallServerWarning] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: AppToastType; text: string } | null>(null);
  const [stepError, setStepError] = useState<InstallStepError | null>(null);
  const [installProgress, setInstallProgress] = useState<InstallProgressState | null>(
    initialWizardState.installProgress,
  );

  const testDatabase = useInstallTestDatabaseMutation();
  const saveDatabase = useInstallSaveDatabaseMutation();
  const initDatabase = useInstallInitDatabaseMutation();
  const configureAdmin = useInstallConfigureAdminMutation();
  const saveCapabilities = useInstallSaveCapabilitiesMutation();
  const testRedis = useInstallTestRedisMutation();
  const saveCache = useInstallSaveCacheMutation();
  const testEmail = useInstallTestEmailMutation();
  const saveEmail = useInstallSaveEmailMutation();
  const skipEmail = useInstallSkipEmailMutation();
  const completeInstall = useInstallCompleteMutation();

  const setupTokenRequired = statusQuery.data?.setupTokenRequired === true;
  const setSetupToken = useCallback((value: string) => {
    setSetupTokenState(value);
    setInstallSetupToken(value);
  }, []);

  const showToast = useCallback((type: AppToastType, text: string) => {
    setStepError(null);
    setToast({ type, text });
  }, []);

  const showStepError = useCallback((text: string, detail?: string | null) => {
    const reason = detail?.trim() || null;
    setStepError({ text, detail: reason && reason !== text ? reason : null });
  }, []);

  const syncAdminFieldsFromEmailStep = useCallback(() => {
    if (!adminEmailManuallyEditedRef.current) {
      const fromEmail = String(emailForm.smtpFromEmail ?? '').trim().toLowerCase();
      if (fromEmail) {
        setAdminEmail(fromEmail);
      }
    }
  }, [emailForm.smtpFromEmail]);

  const setAdminEmailValue = useCallback((value: string) => {
    adminEmailManuallyEditedRef.current = true;
    setAdminEmail(value);
  }, []);

  const setAdminUsernameValue = useCallback((value: string) => {
    adminUsernameManuallyEditedRef.current = true;
    setAdminUsername(value);
  }, []);

  const setEmailFromEmail = useCallback((value: string) => {
    emailSmtpFromEmailManuallyEditedRef.current = true;
    setEmailForm((prev) => ({
      ...prev,
      smtpFromEmail: value,
      smtpFromName: emailFromNameManuallyEditedRef.current
        ? prev.smtpFromName
        : deriveFromNameFromEmail(value),
      smtpUser: emailSmtpUserManuallyEditedRef.current
        ? prev.smtpUser
        : deriveFromNameFromEmail(value),
      smtpHost: emailSmtpHostManuallyEditedRef.current
        ? prev.smtpHost
        : deriveSmtpHostFromEmail(value),
    }));
  }, []);

  const prefillEmailFromAdmin = useCallback(() => {
    if (emailSmtpFromEmailManuallyEditedRef.current) {
      return;
    }
    const fromEmail = adminEmail.trim().toLowerCase();
    if (!fromEmail) {
      return;
    }
    setEmailForm((prev) => ({
      ...prev,
      smtpFromEmail: fromEmail,
      smtpFromName: emailFromNameManuallyEditedRef.current
        ? prev.smtpFromName
        : deriveFromNameFromEmail(fromEmail),
      smtpUser: emailSmtpUserManuallyEditedRef.current
        ? prev.smtpUser
        : deriveFromNameFromEmail(fromEmail),
      smtpHost: emailSmtpHostManuallyEditedRef.current
        ? prev.smtpHost
        : deriveSmtpHostFromEmail(fromEmail),
    }));
  }, [adminEmail]);

  const setEmailFromName = useCallback((value: string) => {
    emailFromNameManuallyEditedRef.current = true;
    setEmailForm((prev) => ({ ...prev, smtpFromName: value }));
  }, []);

  const setEmailSmtpUser = useCallback((value: string) => {
    emailSmtpUserManuallyEditedRef.current = true;
    setEmailForm((prev) => ({ ...prev, smtpUser: value }));
  }, []);

  const setEmailSmtpHost = useCallback((value: string) => {
    emailSmtpHostManuallyEditedRef.current = true;
    setEmailForm((prev) => ({ ...prev, smtpHost: value }));
  }, []);

  useEffect(() => {
    setEmailConnectionTested(false);
  }, [
    emailForm.smtpHost,
    emailForm.smtpPort,
    emailForm.smtpUser,
    emailForm.smtpPass,
    emailForm.smtpSecure,
  ]);

  const setDatabaseProvider = useCallback((provider: ControlPlaneProviderId) => {
    databaseFormManuallyEditedRef.current = true;
    setDatabaseForm((prev) => {
      const port = defaultDatabasePortForProvider(provider);
      const switchingProvider = prev.provider !== provider;
      const username = switchingProvider
        ? defaultDatabaseUsernameForProvider(provider)
        : prev.username;
      const database = switchingProvider
        ? defaultDatabaseNameForProvider(provider)
        : prev.database;
      if (provider === 'sqlite') {
        return {
          ...prev,
          provider,
          host: 'localhost',
          port: 0,
          database,
          username: '',
          password: '',
        };
      }
      if (provider === 'mysql') {
        return {
          ...prev,
          provider,
          host: prev.host || 'localhost',
          port: prev.provider === 'mysql' ? prev.port : port,
          database,
          username,
        };
      }
      if (provider === 'sqlserver') {
        const host = prev.host || 'localhost';
        const namedInstance = isSqlServerNamedInstanceHost(host);
        const resolvedPort = namedInstance
          ? 0
          : prev.provider === 'sqlserver'
            ? prev.port
            : port;
        return {
          ...prev,
          provider,
          host,
          port: resolvedPort,
          database,
          username,
        };
      }
      return {
        ...prev,
        provider,
        host: prev.host || 'localhost',
        port: prev.provider === 'postgresql' ? prev.port : port,
        database,
        username,
      };
    });
  }, []);

  const setDatabaseHost = useCallback((host: string) => {
    databaseFormManuallyEditedRef.current = true;
    setDatabaseForm((prev) => {
      if (prev.provider !== 'sqlserver') {
        return { ...prev, host };
      }

      const namedInstance = isSqlServerNamedInstanceHost(host);
      const wasNamedInstance = isSqlServerNamedInstanceHost(prev.host);

      return {
        ...prev,
        host,
        port: namedInstance
          ? 0
          : wasNamedInstance && prev.port === 0
            ? defaultDatabasePortForProvider('sqlserver')
            : prev.port,
      };
    });
  }, []);

  const setDatabaseFormValue = useCallback((
    value: InstallDatabasePayload | ((prev: InstallDatabasePayload) => InstallDatabasePayload),
  ) => {
    databaseFormManuallyEditedRef.current = true;
    setDatabaseForm(value);
  }, []);

  useEffect(() => {
    // Once: a later refetch must not undo what the user has chosen since.
    if (!statusQuery.data?.install || savedStateRestoredRef.current) {
      return;
    }
    savedStateRestoredRef.current = true;
    const savedNodeType = findInstallNodeType(statusQuery.data?.install?.capabilities ?? []);
    const savedName = statusQuery.data?.install?.nodeName;
    if (savedNodeType && savedName) {
      setNodeTypeState(savedNodeType);
      setNodeNameState(savedName);
      nodeNameManuallyEditedRef.current = savedName.trim() !== suggestNodeName(savedNodeType);
    }
    const savedOverride = statusQuery.data?.install?.overrideExistingObjects;
    if (savedOverride !== undefined) {
      setOverrideExistingObjects(savedOverride);
      setDatabaseForm((prev) => ({ ...prev, overrideExistingObjects: savedOverride }));
    }
    const savedSeedSampleData = statusQuery.data?.install?.seedSampleData;
    if (savedSeedSampleData !== undefined) {
      setSeedSampleDataState(savedSeedSampleData);
      setDatabaseForm((prev) => ({ ...prev, seedSampleData: savedSeedSampleData }));
    }
  }, [statusQuery.data?.install]);

  useEffect(() => {
    const draft = statusQuery.data?.defaultCache;
    if (!draft) return;
    setCacheDriver(draft.driver);
    if (draft.redis) {
      setRedisForm((prev) => ({
        ...prev,
        host: draft.redis!.host,
        port: draft.redis!.port,
        dbIndex: draft.redis!.dbIndex,
        password: draft.redis!.hasPassword ? prev.password : '',
      }));
    }
  }, [statusQuery.data?.defaultCache]);

  useEffect(() => {
    syncAdminFieldsFromEmailStep();
  }, [syncAdminFieldsFromEmailStep]);

  useEffect(() => {
    const apiVersion = statusQuery.data?.apiVersion;
    if (!statusQuery.data || apiVersion === INSTALL_WIZARD_API_VERSION) {
      setInstallServerWarning(null);
      return;
    }
    setInstallServerWarning(
      t(installKey('devServerWarning')),
    );
  }, [statusQuery.data, t]);

  useEffect(() => {
    setStepError(null);
  }, [stepIndex]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (statusQuery.data?.install?.completed) {
      clearInstallWizardSession();
    }
  }, [statusQuery.data?.install?.completed]);

  const adminStepEnabled = !joinsInstallation
    && isInstallAdminStepEnabled(overrideExistingObjects, databaseForm.provider);

  const stepIds = getInstallWizardStepIds(nodeType);
  const wizardSteps = useMemo(
    () => stepIds.map((id) => getInstallWizardStepMeta(id, t, joinsInstallation)),
    [joinsInstallation, stepIds, t],
  );
  const nodeTypeOptions = useMemo(() => getInstallNodeTypeOptions(t), [t]);
  const cacheModeOptions = useMemo(() => getInstallCacheModeOptions(t), [t]);
  const currentStepId = stepIds[stepIndex] ?? 'welcome';
  const isLastStep = stepIndex >= stepIds.length - 1;

  useEffect(() => {
    if (currentStepId !== 'email') {
      return;
    }
    prefillEmailFromAdmin();
  }, [currentStepId, prefillEmailFromAdmin]);

  const currentStepValidation = useMemo(
    () => validateInstallWizardStep(currentStepId, {
      databaseForm,
      adminEmail,
      adminUsername,
      adminPassword,
      adminConfirmPassword,
      nodeName,
      cacheDriver,
      redisForm,
      emailForm,
      emailPasswordSaved,
      adminStepEnabled,
    }, t),
    [
      adminConfirmPassword,
      adminEmail,
      adminUsername,
      adminPassword,
      adminStepEnabled,
      cacheDriver,
      currentStepId,
      databaseForm,
      emailForm,
      emailPasswordSaved,
      nodeName,
      redisForm,
      t,
    ],
  );

  const databaseFieldErrors = useMemo(
    () => getDatabaseFieldErrors(databaseForm),
    [databaseForm],
  );

  const cacheFieldErrors = useMemo(
    () => getCacheFieldErrors({ driver: cacheDriver, redisForm }),
    [cacheDriver, redisForm],
  );

  const emailFieldErrors = useMemo(
    () => getEmailFieldErrors({
      form: emailForm,
      passwordSaved: emailPasswordSaved,
    }, t),
    [emailForm, emailPasswordSaved, t],
  );

  const adminFieldErrors = useMemo(
    () => getAdminFieldErrors({
      username: adminUsername,
      email: adminEmail,
      password: adminPassword,
      confirmPassword: adminConfirmPassword,
    }, t),
    [adminConfirmPassword, adminEmail, adminPassword, adminUsername, t],
  );

  const capabilitiesFieldErrors = useMemo(() => getCapabilitiesFieldErrors(nodeName), [nodeName]);

  const canProceedFromCurrentStep = currentStepValidation.valid
    && (currentStepId !== 'welcome' || !setupTokenRequired || Boolean(setupToken.trim()));

  const canActivateStep = useCallback(
    (index: number) => index <= furthestStepIndex,
    [furthestStepIndex],
  );

  const invalidateInstall = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: installQueryKeys.all });
  }, []);

  const buildDatabaseTestPayload = useCallback(() => ({
    ...databaseForm,
    overrideExistingObjects: !joinsInstallation && overrideExistingObjects,
    seedSampleData: !joinsInstallation && seedSampleData,
  }), [databaseForm, joinsInstallation, overrideExistingObjects, seedSampleData]);

  const verifyDatabaseConnection = useCallback(async (options?: { showSuccessToast?: boolean }): Promise<boolean> => {
    setStepError(null);
    try {
      const test = await testDatabase.mutateAsync(buildDatabaseTestPayload());
      if (test.status !== 'connected') {
        showStepError(installText('toast.databaseFailed', t), test.message);
        return false;
      }
      if (joinsInstallation && !test.hasSchema) {
        showStepError(installText('validation.installationNotFound', t));
        return false;
      }
      if (options?.showSuccessToast) {
        showToast('success', installText('toast.databaseSucceeded', t));
      }
      return true;
    } catch (error) {
      showStepError(installText('toast.databaseFailed', t), installErrorDetail(error, t));
      return false;
    }
  }, [buildDatabaseTestPayload, joinsInstallation, showStepError, showToast, t, testDatabase]);

  const testDatabaseConnection = useCallback(async () => {
    await verifyDatabaseConnection({ showSuccessToast: true });
  }, [verifyDatabaseConnection]);

  const testRedisConnection = useCallback(async () => {
    setStepError(null);
    try {
      const result = await testRedis.mutateAsync(redisForm);
      if (!result.result?.success) {
        showStepError(installText('toast.redisFailed', t), result.result?.message);
        return;
      }
      showToast('success', installText('toast.redisConnected', t));
    } catch (error) {
      showStepError(installText('toast.redisFailed', t), installErrorDetail(error, t));
    }
  }, [redisForm, showStepError, showToast, t, testRedis]);

  const testEmailConnection = useCallback(async () => {
    setStepError(null);
    const validation = validateEmailStep({
      ...emailForm,
      passwordSaved: emailPasswordSaved,
    }, t);
    if (!validation.valid) {
      showStepError(validation.message || installText('toast.emailFieldsRequired', t));
      return;
    }

    try {
      const result = await testEmail.mutateAsync(emailForm);
      if (!result.result?.success) {
        showStepError(installText('toast.smtpFailed', t), result.result?.message);
        return;
      }
      setEmailConnectionTested(true);
      showToast('success', installText('toast.smtpVerified', t));
    } catch (error) {
      showStepError(installText('toast.smtpFailed', t), installErrorDetail(error, t));
    }
  }, [emailForm, emailPasswordSaved, showStepError, showToast, t, testEmail]);

  const setNodeType = useCallback((next: InstallNodeType) => {
    setNodeTypeState(next);
    if (!nodeNameManuallyEditedRef.current) {
      setNodeNameState(suggestNodeName(next));
    }
    if (nodeTypeJoinsInstallation(next) !== joinsInstallation) {
      // The later steps are different ones now.
      setFurthestStepIndex(stepIndex);
    }
    if (nodeTypeJoinsInstallation(next) && databaseForm.provider === 'sqlite') {
      setDatabaseProvider(DEFAULT_CONTROL_PLANE_PROVIDER);
    }
  }, [databaseForm.provider, joinsInstallation, setDatabaseProvider, stepIndex]);

  const setNodeName = useCallback((value: string) => {
    nodeNameManuallyEditedRef.current = true;
    setNodeNameState(value);
  }, []);

  const handleNext = useCallback(async (): Promise<boolean> => {
    const validation = validateInstallWizardStep(currentStepId, {
      databaseForm,
      adminEmail,
      adminUsername,
      adminPassword,
      adminConfirmPassword,
      nodeName,
      cacheDriver,
      redisForm,
      emailForm,
      emailPasswordSaved,
      adminStepEnabled,
    }, t);
    if (!validation.valid) {
      showStepError(validation.message || installText('toast.fieldsRequired', t));
      return false;
    }

    if (currentStepId === 'welcome' && setupTokenRequired) {
      try {
        const status = await fetchInstallStatus();
        if (status.setupTokenRequired) {
          showStepError(installText('setupToken.wrong', t));
          return false;
        }
        queryClient.setQueryData(installQueryKeys.status(), { ...status, setupTokenRequired: true });
      } catch (error) {
        showStepError(installText('setupToken.wrong', t), installErrorDetail(error, t));
        return false;
      }
    }

    if (currentStepId === 'database') {
      const connected = await verifyDatabaseConnection();
      if (!connected) {
        return false;
      }
    }

    if (currentStepId === 'admin') {
      prefillEmailFromAdmin();
    }

    setFurthestStepIndex((prev) => Math.max(prev, stepIndex + 1));
    return true;
  }, [
    adminConfirmPassword,
    adminEmail,
    adminUsername,
    adminPassword,
    adminStepEnabled,
    cacheDriver,
    currentStepId,
    databaseForm,
    emailForm,
    emailPasswordSaved,
    nodeName,
    prefillEmailFromAdmin,
    redisForm,
    setupTokenRequired,
    showStepError,
    stepIndex,
    t,
    verifyDatabaseConnection,
  ]);

  const setInstallStepStatus = useCallback((stepId: string, status: InstallProgressStepStatus) => {
    setInstallProgress((prev) => {
      if (!prev) {
        return prev;
      }
      return {
        ...prev,
        steps: prev.steps.map((step) => (
          step.id === stepId ? { ...step, status } : step
        )),
      };
    });
  }, []);

  const finishInstall = useCallback(async () => {
    const validationInput = {
      databaseForm,
      adminEmail,
      adminUsername,
      adminPassword,
      adminConfirmPassword,
      nodeName,
      cacheDriver,
      redisForm,
      emailForm,
      emailPasswordSaved,
      adminStepEnabled,
    };
    const requiredSteps: InstallWizardStepId[] = ['capabilities', 'database'];
    if (!joinsInstallation) {
      requiredSteps.push('cache');
    }
    if (adminStepEnabled) {
      requiredSteps.push('admin');
    }
    for (const stepId of requiredSteps) {
      const validation = validateInstallWizardStep(stepId, validationInput, t);
      if (!validation.valid) {
        showStepError(validation.message || installText('toast.installFieldsRequired', t));
        return;
      }
    }

    setStepError(null);
    const statusResult = await statusQuery.refetch();
    const capabilities = [...INSTALL_NODE_TYPE_CAPABILITIES[nodeType]];
    const skip = resolveInstallExecutionSkipFlags(statusResult.data, capabilities);
    const steps = createInstallExecutionStepsWithSkips(skip, t, joinsInstallation);
    setInstallProgress({
      open: true,
      steps,
      finished: false,
    });

    const markStep = (stepId: string, status: InstallProgressStepStatus) => {
      setInstallStepStatus(stepId, status);
    };

    try {
      const installWarnings: string[] = [];

      markStep('capabilities', 'running');
      await saveCapabilities.mutateAsync({ capabilities, nodeName: nodeName.trim() });
      markStep('capabilities', 'done');

      const dbPayload = buildDatabaseTestPayload();

      if (skip.database) {
        markStep('database', 'done');
      } else {
        markStep('database', 'running');
        const test = await testDatabase.mutateAsync(dbPayload);
        if (test.status !== 'connected') {
          throw new Error(test.message || installText('toast.databaseFailed', t));
        }
        await saveDatabase.mutateAsync(dbPayload);
        markStep('database', 'done');
      }

      if (!skip.schema) {
        markStep('schema', 'running');
        await initDatabase.mutateAsync();
        markStep('schema', 'done');
      }

      if (skip.cache || joinsInstallation) {
        markStep('cache', 'done');
      } else {
        markStep('cache', 'running');
        await saveCache.mutateAsync({
          driver: cacheDriver,
          redis: cacheDriver === 'redis' ? redisForm : undefined,
        });
        markStep('cache', 'done');
      }

      if (skip.email || joinsInstallation) {
        markStep('email', 'done');
      } else {
        markStep('email', 'running');
        try {
          await saveEmail.mutateAsync({ ...emailForm, skipVerification: true });
          markStep('email', 'done');
        } catch (error) {
          const reason = installErrorDetail(error, t);
          const message = [installText('toast.emailSaveFailed', t), reason].filter(Boolean).join(' ');
          installWarnings.push(
            `${message} ${installText('toast.emailLater', t)}`,
          );
          try {
            await skipEmail.mutateAsync();
          } catch {
            // Install can complete without outbound email.
          }
          markStep('email', 'warning');
        }
      }

      if (!adminStepEnabled) {
        markStep('admin', 'done');
      } else {
        markStep('admin', 'running');
        await configureAdmin.mutateAsync({
          username: adminUsername.trim().toLowerCase(),
          email: adminEmail.trim(),
          password: adminPassword,
          confirmPassword: adminConfirmPassword,
          firstName: adminFirstName.trim() || undefined,
          lastName: adminLastName.trim() || undefined,
          phone: adminPhone.trim() || undefined,
          profileImageBody: adminProfileImageBody,
          profileImageBodyXs: adminProfileImageBodyXs,
          profileImageMime: adminProfileImageMime,
        });
        markStep('admin', 'done');
      }

      markStep('complete', 'running');
      await completeInstall.mutateAsync();
      markStep('complete', 'done');

      setInstallProgress((prev) => (
        prev
          ? {
            ...prev,
            finished: true,
            warnings: installWarnings.length > 0 ? installWarnings : undefined,
          }
          : prev
      ));
      if (installWarnings.length > 0) {
        showToast('warning', installWarnings[0]);
      } else {
        showToast('success', installText('toast.installComplete', t));
      }
    } catch (error) {
      const message = installErrorDetail(error, t) || installText('toast.installFailed', t);
      setInstallProgress((prev) => {
        if (!prev) {
          return prev;
        }
        const runningStepId = prev.steps.find((step) => step.status === 'running')?.id;
        return {
          ...prev,
          error: message,
          steps: prev.steps.map((step) => {
            if (step.id === runningStepId) {
              return { ...step, status: 'error' as const };
            }
            return step;
          }),
        };
      });
    }
  }, [
    adminConfirmPassword,
    adminEmail,
    adminFirstName,
    adminLastName,
    adminPassword,
    adminPhone,
    adminProfileImageBody,
    adminProfileImageBodyXs,
    adminProfileImageMime,
    adminStepEnabled,
    adminUsername,
    buildDatabaseTestPayload,
    cacheDriver,
    completeInstall,
    configureAdmin,
    databaseForm,
    emailForm,
    initDatabase,
    joinsInstallation,
    nodeName,
    nodeType,
    redisForm,
    saveCache,
    saveCapabilities,
    saveDatabase,
    saveEmail,
    setInstallStepStatus,
    showStepError,
    showToast,
    skipEmail,
    statusQuery,
    t,
    testDatabase,
  ]);

  const handleAdminImageReadError = useCallback(() => {
    showStepError(installText('toast.imageReadError', t));
  }, [showStepError, t]);

  const setAdminProfileImage = useCallback((patch: {
    profileImageBody: string | null;
    profileImageBodyXs: string | null;
    profileImageMime: string | null;
  }) => {
    setAdminProfileImageBody(patch.profileImageBody);
    setAdminProfileImageBodyXs(patch.profileImageBodyXs);
    setAdminProfileImageMime(patch.profileImageMime);
  }, []);

  const dismissInstallProgress = useCallback(() => {
    setInstallProgress(null);
  }, []);

  const goHomeAfterInstall = useCallback(() => {
    void (async () => {
      clearInstallWizardSession();
      await invalidateInstall();
      await refetchPlatformBootQueries(queryClient);
      window.location.assign(INSTALL_COMPLETE_REDIRECT_PATH);
    })();
  }, [invalidateInstall]);

  const setOverrideExisting = useCallback((checked: boolean) => {
    setOverrideExistingObjects(checked);
    setDatabaseForm((prev) => ({ ...prev, overrideExistingObjects: checked }));
  }, []);

  const isBusy = (
    Boolean(installProgress?.open && !installProgress.finished && !installProgress.error)
    || testDatabase.isPending
    || initDatabase.isPending
    || saveDatabase.isPending
    || configureAdmin.isPending
    || saveCapabilities.isPending
    || testRedis.isPending
    || saveCache.isPending
    || testEmail.isPending
    || saveEmail.isPending
    || skipEmail.isPending
    || completeInstall.isPending
  );

  return {
    statusQuery,
    setupTokenRequired,
    setupToken,
    setSetupToken,
    wizardSteps,
    stepIndex,
    setStepIndex,
    currentStepId,
    isLastStep,
    databaseForm,
    overrideExistingObjects,
    adminStepEnabled,
    seedSampleData,
    setSeedSampleData: (checked: boolean) => {
      setSeedSampleDataState(checked);
      setDatabaseForm((prev) => ({ ...prev, seedSampleData: checked }));
    },
    setOverrideExisting,
    setDatabaseForm: setDatabaseFormValue,
    setDatabaseHost,
    setDatabaseProvider,
    // A SQLite file serves one machine, so a second node cannot join through it.
    controlPlaneProviderOptions: joinsInstallation
      ? CONTROL_PLANE_PROVIDER_OPTIONS.filter((option) => option.id !== 'sqlite')
      : CONTROL_PLANE_PROVIDER_OPTIONS,
    adminUsername,
    setAdminUsername: setAdminUsernameValue,
    adminEmail,
    setAdminEmail: setAdminEmailValue,
    adminPassword,
    setAdminPassword,
    adminConfirmPassword,
    setAdminConfirmPassword,
    adminFirstName,
    setAdminFirstName,
    adminLastName,
    setAdminLastName,
    adminPhone,
    setAdminPhone,
    adminProfileImageBody,
    adminProfileImageBodyXs,
    adminProfileImageMime,
    setAdminProfileImage,
    handleAdminImageReadError,
    nodeType,
    setNodeType,
    joinsInstallation,
    nodeName,
    setNodeName,
    cacheDriver,
    setCacheDriver,
    redisForm,
    setRedisForm,
    emailForm,
    setEmailForm,
    setEmailFromEmail,
    setEmailFromName,
    setEmailSmtpUser,
    setEmailSmtpHost,
    emailPasswordSaved,
    emailConnectionTested,
    databaseFieldErrors,
    cacheFieldErrors,
    emailFieldErrors,
    adminFieldErrors,
    capabilitiesFieldErrors,
    installServerWarning,
    installProgress,
    dismissInstallProgress,
    goHomeAfterInstall,
    finishInstall,
    handleNext,
    testDatabaseConnection,
    testRedisConnection,
    testEmailConnection,
    toast,
    stepError,
    canProceedFromCurrentStep,
    canActivateStep,
    isTestingDatabase: testDatabase.isPending,
    isTestingRedis: testRedis.isPending,
    isTestingEmail: testEmail.isPending,
    isBusy,
    nodeTypeOptions,
    cacheModeOptions,
  };
}

export { CheckCircle2 };
