import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { lookupEmbeddedEnglish } from '../../core/culture/embeddedTranslationBundles';
import { installKey } from '../../core/culture/translations/cultureKeyHelpers';
import { isApiError } from '../../shared/api/client';
import type { StepWizardStepDef } from '../../shared/ui/StepWizardShell';
import {
  Activity,
  Database,
  HardDrive,
  Mail,
  Server,
  Shield,
  Sparkles,
} from 'lucide-react';
import type { CacheDriver } from '../../shared/api/contracts/cache/types';
import { ALL_NODE_FEATURES, resolveNodeFeatures, type NodeFeature } from '../../shared/nodeFeatures';
import type { InstallProgressStep } from './InstallProgressDialog';
import {
  INSTALL_NODE_TYPE_CAPABILITIES,
  INSTALL_NODE_TYPES,
  nodeTypeJoinsInstallation,
  type InstallNodeType,
  type InstallWizardStepId,
} from '../../shared/install/installWizardSteps';

export function installText(suffix: string, t?: TranslationFn): string {
  const key = installKey(suffix);
  return t ? t(key) : lookupEmbeddedEnglish(key);
}

const NETWORK_FAILURE_MESSAGE = /^(Failed to fetch|Load failed|NetworkError\b)/i;

/** Why an install request failed: the server's own reason, or a translated text when it was never reached. */
export function installErrorDetail(error: unknown, t: TranslationFn): string {
  const message = error instanceof Error ? error.message.trim() : '';
  if ((isApiError(error) && error.status === 0) || NETWORK_FAILURE_MESSAGE.test(message)) {
    return t('confirmDelete.networkError');
  }
  return message;
}

const INSTALL_WIZARD_STEP_ICONS: Record<InstallWizardStepId, StepWizardStepDef['icon']> = {
  welcome: Sparkles,
  database: Database,
  cache: HardDrive,
  email: Mail,
  admin: Shield,
  capabilities: Server,
  summary: Activity,
};

const INSTALL_WIZARD_STEP_TONES: Record<InstallWizardStepId, StepWizardStepDef['tone']> = {
  welcome: 'indigo',
  database: 'cyan',
  cache: 'amber',
  email: 'rose',
  admin: 'violet',
  capabilities: 'emerald',
  summary: 'emerald',
};

export function getInstallWizardStepMeta(
  stepId: InstallWizardStepId,
  t: TranslationFn,
  joinsInstallation: boolean,
): StepWizardStepDef {
  const descriptionKey = stepId === 'database' && joinsInstallation
    ? 'steps.database.joinDescription'
    : `steps.${stepId}.description`;
  return {
    title: t(installKey(`steps.${stepId}.title`)),
    description: t(installKey(descriptionKey)),
    icon: INSTALL_WIZARD_STEP_ICONS[stepId],
    tone: INSTALL_WIZARD_STEP_TONES[stepId],
  };
}

export type InstallNodeTypeOption = {
  id: InstallNodeType;
  title: string;
  description: string;
  joinsInstallation: boolean;
  features: Array<{ id: NodeFeature; label: string; included: boolean }>;
};

export function getInstallNodeTypeOptions(t: TranslationFn): InstallNodeTypeOption[] {
  return INSTALL_NODE_TYPES.map((id) => {
    const included = resolveNodeFeatures(INSTALL_NODE_TYPE_CAPABILITIES[id]);
    return {
      id,
      title: t(installKey(`nodeType.${id}.title`)),
      description: t(installKey(`nodeType.${id}.description`)),
      joinsInstallation: nodeTypeJoinsInstallation(id),
      features: ALL_NODE_FEATURES.map((feature) => ({
        id: feature,
        label: t(installKey(`nodeType.feature.${feature}`)),
        included: included.has(feature),
      })),
    };
  });
}

const CACHE_DRIVER_LINE_KEYS: Record<CacheDriver, readonly string[]> = {
  memory: ['cache.memory.line1', 'cache.memory.line2', 'cache.memory.line3'],
  redis: ['cache.redis.line1', 'cache.redis.line2', 'cache.redis.line3', 'cache.redis.line4'],
};

export function getInstallCacheModeOptions(t: TranslationFn): Array<{
  id: CacheDriver;
  title: string;
  descriptionLines: readonly string[];
}> {
  return (['memory', 'redis'] as const).map((id) => ({
    id,
    title: t(installKey(`cache.${id}.title`)),
    descriptionLines: CACHE_DRIVER_LINE_KEYS[id].map((suffix) => t(installKey(suffix))),
  }));
}

const INSTALL_EXECUTION_STEP_IDS = [
  'capabilities',
  'database',
  'schema',
  'cache',
  'email',
  'admin',
  'complete',
] as const;

export type InstallExecutionStepId = (typeof INSTALL_EXECUTION_STEP_IDS)[number];

/** A joining node only saves its type and connects; the installation's tables and settings stay as they are. */
const JOINING_EXECUTION_STEP_IDS: readonly InstallExecutionStepId[] = ['capabilities', 'database', 'complete'];

export function getInstallExecutionStepDefs(
  t: TranslationFn,
  joinsInstallation: boolean,
): Array<Pick<InstallProgressStep, 'id' | 'label'>> {
  const ids = joinsInstallation ? JOINING_EXECUTION_STEP_IDS : INSTALL_EXECUTION_STEP_IDS;
  return ids.map((id) => ({
    id,
    label: t(installKey(`progress.step.${id}`)),
  }));
}

export function getInstallAdminExistingAccountMessage(t: TranslationFn): string {
  return t(installKey('admin.existingAccount'));
}
