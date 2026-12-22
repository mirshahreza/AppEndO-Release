import React, { useEffect, useMemo, useState } from 'react';
import * as LucideIcons from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Loader2, Plug, Save, ShieldAlert, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import type { RoleMcpGrantInput } from '../../../shared/api/contracts/ai/mcpAccess';
import {
  useAiMcpAccessCatalogQuery,
  useRoleMcpGrantsQuery,
} from '../../../shared/api/queries/aiMcpAccess';
import { AppButton, CreateEditModalShell, FormSection, QueryErrorPanel, UiCheckboxChoice } from '../../../shared/ui';
import {
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { RoleRecord } from '../types';

const toPascalCase = (name: string): string =>
  name
    .split('-')
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join('');

const resolvePackIcon = (iconName: string): LucideIcon | null => {
  const icon = (LucideIcons as unknown as Record<string, LucideIcon | undefined>)[toPascalCase(iconName)];
  return icon ?? null;
};

const grantKey = (grant: RoleMcpGrantInput): string => `${grant.resourceKind}:${grant.resourceId}`;

type RoleMcpAccessModalProps = {
  open: boolean;
  role: RoleRecord | null;
  editError: string | null;
  isSaving: boolean;
  selectedGrants: RoleMcpGrantInput[];
  onSelectedGrantsChange: (grants: RoleMcpGrantInput[]) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export const RoleMcpAccessModal: React.FC<RoleMcpAccessModalProps> = ({
  open,
  role,
  editError,
  isSaving,
  selectedGrants,
  onSelectedGrantsChange,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();
  const roleName = role?.name ?? null;
  const catalogQuery = useAiMcpAccessCatalogQuery(open);
  const grantsQuery = useRoleMcpGrantsQuery(roleName, open);
  const [initializedForRoleName, setInitializedForRoleName] = useState<string | null>(null);

  const adminBypass = grantsQuery.data?.adminBypass ?? false;
  const selectedKeys = useMemo(
    () => new Set(selectedGrants.map(grantKey)),
    [selectedGrants],
  );

  useEffect(() => {
    if (!open || !roleName || !grantsQuery.data) return;
    if (initializedForRoleName === roleName) return;
    onSelectedGrantsChange(grantsQuery.data.grants);
    setInitializedForRoleName(roleName);
  }, [open, roleName, grantsQuery.data, initializedForRoleName, onSelectedGrantsChange]);

  useEffect(() => {
    if (!open) {
      setInitializedForRoleName(null);
    }
  }, [open]);

  const toggleGrant = (grant: RoleMcpGrantInput, checked: boolean) => {
    if (adminBypass) return;
    const key = grantKey(grant);
    if (checked) {
      if (selectedKeys.has(key)) return;
      onSelectedGrantsChange([...selectedGrants, grant]);
      return;
    }
    onSelectedGrantsChange(selectedGrants.filter((entry) => grantKey(entry) !== key));
  };

  if (!open || !role) return null;

  const loadErrorKey = catalogQuery.isError
    ? 'roles.mcpAccess.loadCatalogFailed'
    : grantsQuery.isError
      ? 'roles.mcpAccess.loadGrantsFailed'
      : null;

  const isLoading = catalogQuery.isLoading || grantsQuery.isLoading;
  const externalServers = (catalogQuery.data?.mcpServers ?? []).filter((server) => server.resourceKind === 'external_mcp');
  const pluginServers = (catalogQuery.data?.mcpServers ?? []).filter((server) => server.resourceKind === 'plugin_mcp');

  const title = t('roles.mcpAccess.title');

  return (
    <CreateEditModalShell
      size="3xl"
      title={(
        <span className="inline-flex min-w-0 items-center gap-2">
          <Plug className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
          {title}
        </span>
      )}
      ariaLabel={title}
      subtitle={<bdi className={`text-xs font-semibold ${TEXT_STRONG_CLASS}`}>{role.name}</bdi>}
      onClose={onClose}
      closeOnEscape={!isSaving}
      showCloseButton={!isSaving}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose} disabled={isSaving}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            onClick={onSubmit}
            disabled={isSaving || isLoading || Boolean(loadErrorKey) || adminBypass}
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {isSaving ? t('actions.saving') : t('actions.save')}
          </AppButton>
        </>
      )}
    >
      {adminBypass ? (
        <div className={`mb-3 flex items-start gap-2 text-xs ${TEXT_DEFAULT_CLASS}`}>
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <p>{t('roles.mcpAccess.adminBypass')}</p>
        </div>
      ) : null}

      {editError ? (
        <p role="alert" className="mb-3 text-xs font-semibold text-rose-600"><bdi>{editError}</bdi></p>
      ) : null}

      {isLoading ? (
        <p role="status" className={`flex items-center gap-2 text-xs ${TEXT_MUTED_CLASS}`}>
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          {t('roles.mcpAccess.loading')}
        </p>
      ) : loadErrorKey ? (
        <QueryErrorPanel
          message={t(loadErrorKey)}
          onRetry={() => {
            if (catalogQuery.isError) void catalogQuery.refetch();
            if (grantsQuery.isError) void grantsQuery.refetch();
          }}
          isRetrying={catalogQuery.isFetching || grantsQuery.isFetching}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <FormSection title={t('roles.mcpAccess.builtinPacks')}>
            <div className="flex flex-col gap-2">
              {(catalogQuery.data?.packs ?? []).map((pack) => {
                const grant: RoleMcpGrantInput = { resourceKind: 'builtin_pack', resourceId: pack.id };
                const PackIcon = resolvePackIcon(pack.icon);
                return (
                  <UiCheckboxChoice
                    key={pack.id}
                    checked={selectedKeys.has(grantKey(grant))}
                    disabled={adminBypass || isSaving}
                    onChange={(checked) => toggleGrant(grant, checked)}
                    className="items-start rounded-md px-1 py-1"
                  >
                    <span className="min-w-0 flex-1">
                      <span className={`flex items-center gap-1.5 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                        {PackIcon ? <PackIcon className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" /> : null}
                        <bdi>{pack.label}</bdi>
                        {pack.hasWriteTools ? (
                          <span className="text-xs font-semibold text-rose-700">
                            {t('roles.mcpAccess.writeBadge')}
                          </span>
                        ) : null}
                      </span>
                      {pack.description ? (
                        <span className={`mt-0.5 block text-xs ${TEXT_MUTED_CLASS}`}><bdi>{pack.description}</bdi></span>
                      ) : null}
                    </span>
                  </UiCheckboxChoice>
                );
              })}
            </div>
          </FormSection>

          <FormSection title={t('roles.mcpAccess.externalServers')} divided>
            {externalServers.length === 0 ? (
              <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('roles.mcpAccess.noExternalServers')}</p>
            ) : (
              <div className="flex flex-col gap-2">
                {externalServers.map((server) => {
                  const grant: RoleMcpGrantInput = { resourceKind: 'external_mcp', resourceId: server.id };
                  return (
                    <UiCheckboxChoice
                      key={server.id}
                      checked={selectedKeys.has(grantKey(grant))}
                      disabled={adminBypass || isSaving}
                      onChange={(checked) => toggleGrant(grant, checked)}
                      className="items-start rounded-md px-1 py-1"
                    >
                      <span className="min-w-0 flex-1">
                        <span className={`block text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}><bdi>{server.label}</bdi></span>
                        <span className={`mt-0.5 block font-mono text-xs ${TEXT_MUTED_CLASS}`}><bdi>{server.id}</bdi></span>
                      </span>
                    </UiCheckboxChoice>
                  );
                })}
              </div>
            )}
          </FormSection>

          <FormSection title={t('roles.mcpAccess.packageServers')} divided>
            {pluginServers.length === 0 ? (
              <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('roles.mcpAccess.noPackageServers')}</p>
            ) : (
              <div className="flex flex-col gap-2">
                {pluginServers.map((server) => {
                  const grant: RoleMcpGrantInput = { resourceKind: 'plugin_mcp', resourceId: server.id };
                  return (
                    <UiCheckboxChoice
                      key={server.id}
                      checked={selectedKeys.has(grantKey(grant))}
                      disabled={adminBypass || isSaving}
                      onChange={(checked) => toggleGrant(grant, checked)}
                      className="items-start rounded-md px-1 py-1"
                    >
                      <span className="min-w-0 flex-1">
                        <span className={`block text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}><bdi>{server.label}</bdi></span>
                        <span className={`mt-0.5 block text-xs ${TEXT_MUTED_CLASS}`}>
                          <bdi>
                            {server.sourcePluginId
                              ? interpolateOperationsTemplate(t('roles.mcpAccess.pluginPrefix'), { id: server.sourcePluginId })
                              : server.id}
                          </bdi>
                        </span>
                      </span>
                    </UiCheckboxChoice>
                  );
                })}
              </div>
            )}
          </FormSection>
        </div>
      )}
    </CreateEditModalShell>
  );
};
