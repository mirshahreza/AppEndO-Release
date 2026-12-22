import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Save, Settings, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { FunctionAccessControl } from '../../../shared/api/contracts/server-functions/accessControl';
import { buildBuiltinFunctionMetadataPayload, buildManagedFunctionPayload } from '../../../shared/api/contracts/server-functions/mappers';
import { isPackageServerFunction } from '../../../shared/api/contracts/server-functions/packageFunctions';
import type { ServerFunctionItem } from '../../../shared/api/contracts/server-functions/types';
import {
  useUpdateBuiltinServerFunctionMutation,
  useUpdateServerFunctionMutation,
} from '../../../shared/api/queries/server-functions';
import { resolvePackageBadgeLabel } from '../../../shared/packages/packageBadgeLabel';
import {
  AccessControlModal,
  AppButton,
  CreateEditModalShell,
  ServerFunctionHooksModal,
  ServerFunctionSettingsForm,
} from '../../../shared/ui';
import { DialogErrorText, DialogHeaderTitle, ignoreClose } from './DialogParts';
import { formatActionError } from '../lib/dialogMessage';

export type ConfigureFunctionApiMode = 'settings' | 'access' | 'hooks';

export type ConfigureFunctionApiTarget = {
  fn: ServerFunctionItem;
  mode: ConfigureFunctionApiMode;
};

type ConfigureFunctionApiDialogProps = {
  target: ConfigureFunctionApiTarget | null;
  onClose: () => void;
  onSaved?: (text: string) => void;
};

const EDGE_STATE_STORAGE_KEY = 'append.server-functions.state.v4';

const cloneFunctionItem = (source: ServerFunctionItem): ServerFunctionItem => ({
  ...source,
  accessControl: {
    ...source.accessControl,
    allowRoles: [...source.accessControl.allowRoles],
    allowUsers: [...source.accessControl.allowUsers],
    denyRoles: [...source.accessControl.denyRoles],
    denyUsers: [...source.accessControl.denyUsers],
  },
  metadataJson: source.metadataJson ? structuredClone(source.metadataJson) : null,
  hooks: source.hooks ? structuredClone(source.hooks) : source.hooks,
});

const readGlobalDefaults = (): { vmMode: 'v18.x' | 'v20.x'; ram: number; timeout: number } => {
  const defaults: { vmMode: 'v18.x' | 'v20.x'; ram: number; timeout: number } = {
    vmMode: 'v20.x',
    ram: 128,
    timeout: 1500,
  };
  try {
    const raw = localStorage.getItem(EDGE_STATE_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as {
      globalDefaultVMMode?: string;
      globalDefaultRAM?: number;
      globalDefaultTimeout?: number;
    };
    if (parsed?.globalDefaultVMMode === 'v18.x' || parsed?.globalDefaultVMMode === 'v20.x') {
      defaults.vmMode = parsed.globalDefaultVMMode;
    }
    if (typeof parsed?.globalDefaultRAM === 'number') {
      defaults.ram = parsed.globalDefaultRAM;
    }
    if (typeof parsed?.globalDefaultTimeout === 'number') {
      defaults.timeout = parsed.globalDefaultTimeout;
    }
  } catch {
    return defaults;
  }
  return defaults;
};

export const ConfigureFunctionApiDialog: React.FC<ConfigureFunctionApiDialogProps> = ({
  target,
  onClose,
  onSaved,
}) => {
  const t = useOptionalCultureT();
  const updateBuiltinMutation = useUpdateBuiltinServerFunctionMutation();
  const updateFunctionMutation = useUpdateServerFunctionMutation();
  const [draft, setDraft] = useState<ServerFunctionItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [globalDefaults] = useState(readGlobalDefaults);

  useEffect(() => {
    if (!target) {
      setDraft(null);
      setError(null);
      return;
    }
    setDraft(cloneFunctionItem(target.fn));
    setError(null);
  }, [target]);

  const isPackage = useMemo(() => (draft ? isPackageServerFunction(draft) : false), [draft]);
  const isSubmitting = updateBuiltinMutation.isPending || updateFunctionMutation.isPending;
  const packageSourceLabel = draft && isPackage ? resolvePackageBadgeLabel(draft) : null;

  const persistDraft = async (): Promise<boolean> => {
    if (!draft || isSubmitting) {
      return false;
    }
    setError(null);
    if (isPackage) {
      setError(t('dataStudio.functionApi.packageLocked'));
      return false;
    }

    try {
      if (draft.isBuiltIn) {
        const { response, data } = await updateBuiltinMutation.mutateAsync({
          id: draft.id,
          payload: buildBuiltinFunctionMetadataPayload(draft),
        });
        if (!response.ok || !data.success) {
          throw new Error(typeof data.error === 'string' ? data.error : t('dataStudio.functionApi.saveFailed'));
        }
      } else {
        const { response, data } = await updateFunctionMutation.mutateAsync({
          id: draft.id,
          payload: buildManagedFunctionPayload(draft),
        });
        if (!response.ok || !data.success) {
          throw new Error(typeof data.error === 'string' ? data.error : t('dataStudio.functionApi.saveFailed'));
        }
      }
      return true;
    } catch (saveError) {
      setError(formatActionError(saveError, t, 'dataStudio.functionApi.saveFailed'));
      return false;
    }
  };

  if (!target || !draft) {
    return null;
  }

  const titlePath = `${draft.method} ${draft.path}`;
  const updateDraft = (updates: Partial<ServerFunctionItem>) => {
    setDraft((current) => (current ? { ...current, ...updates } : current));
  };

  const handleSave = async (savedKey: string) => {
    const saved = await persistDraft();
    if (!saved) {
      return;
    }
    onSaved?.(interpolateOperationsTemplate(t(savedKey), { path: draft.path }));
    onClose();
  };

  if (target.mode === 'access') {
    return (
      <AccessControlModal
        open
        titlePath={titlePath}
        accessControl={draft.accessControl}
        disabled={isPackage || isSubmitting}
        isSaving={isSubmitting}
        error={error}
        onClose={isSubmitting ? ignoreClose : onClose}
        onChange={(accessControl: FunctionAccessControl) => updateDraft({ accessControl })}
        onSave={() => { void handleSave('dataStudio.functionApi.accessSaved'); }}
      />
    );
  }

  if (target.mode === 'hooks') {
    return (
      <ServerFunctionHooksModal
        open
        titlePath={titlePath}
        hooks={draft.hooks ?? {}}
        metadataJson={draft.metadataJson}
        disabled={isPackage || isSubmitting}
        onClose={isSubmitting ? ignoreClose : onClose}
        onChange={(hooks) => updateDraft({ hooks })}
        onSave={() => { void handleSave('dataStudio.functionApi.hooksSaved'); }}
      />
    );
  }

  const title = interpolateOperationsTemplate(t('serverFunctions.settings.title'), { path: titlePath });

  return (
    <CreateEditModalShell
      size="3xl"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={Settings} title={t('dataStudio.functionApi.settingsTitle')} name={titlePath} />}
      closeOnEscape={!isSubmitting}
      showCloseButton={!isSubmitting}
      onClose={isSubmitting ? ignoreClose : onClose}
      onBackdropClick={isSubmitting ? ignoreClose : onClose}
      bodyClassName="flex flex-col gap-3"
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={isSubmitting} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            disabled={isSubmitting || isPackage}
            onClick={() => { void handleSave('dataStudio.functionApi.settingsSaved'); }}
          >
            {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {t(isSubmitting ? 'actions.saving' : 'serverFunctions.settings.save')}
          </AppButton>
        </>
      )}
    >
      {error ? (
        <DialogErrorText>{error}</DialogErrorText>
      ) : null}
      <ServerFunctionSettingsForm
        targetFn={draft}
        updateTarget={updateDraft}
        globalDefaultVMMode={globalDefaults.vmMode}
        globalDefaultRAM={globalDefaults.ram}
        globalDefaultTimeout={globalDefaults.timeout}
        isBuiltInTarget={Boolean(draft.isBuiltIn)}
        isPackageTarget={isPackage}
        packageSourceLabel={packageSourceLabel}
        canToggleBuiltIn={false}
        isBuiltInChecked={Boolean(draft.isBuiltIn)}
      />
    </CreateEditModalShell>
  );
};
