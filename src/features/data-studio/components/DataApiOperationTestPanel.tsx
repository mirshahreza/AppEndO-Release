import React, { useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Play, XCircle } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { AppButton, FormField, FormSection, QueryErrorPanel, UiInput, UiSelect } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { useTryEdgeApiDefinitionMutation } from '../../../shared/api/queries/data-api';
import { useRolesListQuery } from '../../../shared/api/queries/roles';
import { useUsersListQuery, type UserRecord } from '../../../shared/api/queries/users';
import type { RoleRecord } from '../../../shared/api/contracts/roles/types';
import { evaluateApiCallFixture, type ApiCallFixture } from '../../../shared/lib/apiCallFixtureMatch';
import { MonacoEditorPanel } from '../../../shared/ui/MonacoEditorPanel';
import { formatActionError, formatDialogMessage, isolateParams } from '../lib/dialogMessage';
import { describeFixtureFailure } from '../lib/fixtureFailureReasons';
import { DialogErrorText } from './DialogParts';

type DataApiOperationTestPanelProps = {
  definitionId: string;
  method: string;
  path: string;
};

const JSON_EDITOR_OPTIONS = {
  fontSize: 12,
  minimap: { enabled: false },
  lineNumbers: 'off',
  scrollBeyondLastLine: false,
  automaticLayout: true,
  tabSize: 2,
  wordWrap: 'on',
} as const;

type ActorMode = 'anonymous' | 'role' | 'user';

const isAdminRoleName = (name: string): boolean => name.trim().toUpperCase() === 'ADMIN';

export const DataApiOperationTestPanel: React.FC<DataApiOperationTestPanelProps> = ({
  definitionId,
  method,
  path,
}) => {
  const t = useOptionalCultureT();
  const rolesQuery = useRolesListQuery();
  const usersQuery = useUsersListQuery({});
  const tryMutation = useTryEdgeApiDefinitionMutation();

  const [actorMode, setActorMode] = useState<ActorMode>('anonymous');
  const [selectedRole, setSelectedRole] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [queryJson, setQueryJson] = useState('{}');
  const [bodyJson, setBodyJson] = useState('{}');
  const [expectedStatus, setExpectedStatus] = useState('');
  const [expectedBodyJson, setExpectedBodyJson] = useState('');
  const [output, setOutput] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const roles = (rolesQuery.data as RoleRecord[] | undefined) ?? [];
  const users = (usersQuery.data as { items: UserRecord[] } | undefined)?.items ?? [];
  const selectedUser = users.find((user) => String(user.id) === selectedUserId) ?? null;

  const fixture: ApiCallFixture = useMemo(() => ({
    expectedStatus: expectedStatus.trim() ? Number(expectedStatus) : null,
    expectedBodyJson,
  }), [expectedStatus, expectedBodyJson]);

  const fixtureVerdict = useMemo(() => evaluateApiCallFixture(output, fixture), [output, fixture]);

  const handleRun = async () => {
    setError(null);
    setOutput(null);

    let parsedQuery: Record<string, unknown> = {};
    let parsedBody: unknown;
    try {
      parsedQuery = queryJson.trim() ? JSON.parse(queryJson) : {};
    } catch {
      setError(t('dataStudio.dataApi.test.queryInvalid'));
      return;
    }
    try {
      parsedBody = bodyJson.trim() ? JSON.parse(bodyJson) : undefined;
    } catch {
      setError(t('dataStudio.dataApi.test.bodyInvalid'));
      return;
    }

    const testActorRoles = actorMode === 'role' && selectedRole
      ? [selectedRole]
      : actorMode === 'user' && selectedUser
        ? selectedUser.roles
        : undefined;
    const testActorUserId = actorMode === 'user' && selectedUser ? selectedUser.id : undefined;
    const testActorIsAdmin = actorMode === 'role'
      ? isAdminRoleName(selectedRole)
      : actorMode === 'user'
        ? Boolean(selectedUser?.roles.some(isAdminRoleName))
        : undefined;

    try {
      const { data, response } = await tryMutation.mutateAsync({
        definitionId,
        method,
        path,
        query: parsedQuery,
        body: parsedBody,
        testActorUserId,
        testActorRoles,
        testActorIsAdmin,
      });
      setOutput({ ...data, _httpStatus: response.status });
    } catch (runError) {
      setError(formatActionError(runError, t, 'dataStudio.dataApi.test.failed'));
    }
  };

  const hasMissingActor = (actorMode === 'role' && !selectedRole) || (actorMode === 'user' && !selectedUser);
  const actorQuery = actorMode === 'role' ? rolesQuery : actorMode === 'user' ? usersQuery : null;

  const renderJsonField = (labelKey: string, value: string, onChange: (next: string) => void) => (
    <FormField label={t(labelKey)}>
      <div dir="ltr" className={cn('h-28 overflow-hidden rounded-lg border', BORDER_DEFAULT_CLASS)}>
        <MonacoEditorPanel
          defaultLanguage="json"
          language="json"
          value={value}
          onChange={(next) => onChange(next ?? '')}
          options={JSON_EDITOR_OPTIONS}
        />
      </div>
    </FormField>
  );

  const renderOutput = () => {
    if (tryMutation.isPending) {
      return <p role="status" className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.dataApi.test.running')}</p>;
    }
    if (error) {
      return <DialogErrorText className="whitespace-pre-wrap break-words">{error}</DialogErrorText>;
    }
    if (output) {
      return (
        <pre
          dir="ltr"
          className={cn('whitespace-pre-wrap break-words text-start font-mono text-xs', TEXT_STRONG_CLASS)}
        >
          {JSON.stringify(output, null, 2)}
        </pre>
      );
    }
    return <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('dataStudio.dataApi.test.noResponse')}</p>;
  };

  return (
    <div className="flex flex-col gap-4">
      <FormSection title={t('dataStudio.dataApi.test.actor')}>
        <div className="flex flex-wrap items-center gap-2">
          <UiSelect
            value={actorMode}
            onChange={(event) => setActorMode(event.target.value as ActorMode)}
            size="sm"
            ariaLabel={t('dataStudio.dataApi.test.actor')}
            className="w-44"
          >
            <option value="anonymous">{t('dataStudio.dataApi.test.anonymous')}</option>
            <option value="role">{t('dataStudio.dataApi.test.role')}</option>
            <option value="user">{t('dataStudio.dataApi.test.user')}</option>
          </UiSelect>
          {actorMode === 'role' ? (
            <UiSelect
              value={selectedRole}
              onChange={(event) => setSelectedRole(event.target.value)}
              size="sm"
              ariaLabel={t('dataStudio.dataApi.test.role')}
              placeholder={t('dataStudio.dataApi.test.pickRole')}
              className="min-w-0 max-w-xs flex-1"
            >
              {roles.map((role) => (
                <option key={role.name} value={role.name}>{role.name}</option>
              ))}
            </UiSelect>
          ) : null}
          {actorMode === 'user' ? (
            <UiSelect
              value={selectedUserId}
              onChange={(event) => setSelectedUserId(event.target.value)}
              size="sm"
              ariaLabel={t('dataStudio.dataApi.test.user')}
              placeholder={t('dataStudio.dataApi.test.pickUser')}
              className="min-w-0 max-w-xs flex-1"
            >
              {users.map((user) => (
                <option key={user.id} value={user.id}>{user.username || user.email || `#${user.id}`}</option>
              ))}
            </UiSelect>
          ) : null}
        </div>
        {actorQuery?.isError ? (
          <QueryErrorPanel
            message={formatActionError(actorQuery.error, t, 'dataStudio.dataApi.test.actorsFailed')}
            onRetry={() => { void actorQuery.refetch(); }}
            isRetrying={actorQuery.isFetching}
          />
        ) : null}
      </FormSection>

      <FormSection title={t('dataStudio.dataApi.test.request')} divided>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {renderJsonField('dataStudio.dataApi.test.query', queryJson, setQueryJson)}
          {renderJsonField('dataStudio.dataApi.test.body', bodyJson, setBodyJson)}
        </div>
      </FormSection>

      <FormSection
        title={t('dataStudio.dataApi.test.expected')}
        divided
        headerExtra={output && fixtureVerdict.state !== 'unset' ? (
          <span
            role="status"
            className={cn(
              'inline-flex items-center gap-1 text-xs font-semibold',
              fixtureVerdict.state === 'pass' ? 'text-emerald-700' : 'text-rose-700',
            )}
          >
            {fixtureVerdict.state === 'pass'
              ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              : <XCircle className="h-3.5 w-3.5" aria-hidden />}
            {t(fixtureVerdict.state === 'pass'
              ? 'dataStudio.dataApi.test.matches'
              : 'dataStudio.dataApi.test.differs')}
          </span>
        ) : null}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FormField label={t('dataStudio.dataApi.test.status')}>
            <UiInput
              value={expectedStatus}
              onChange={(event) => setExpectedStatus(event.target.value.replace(/[^0-9]/g, ''))}
              size="sm"
              autoDir={false}
              dir="ltr"
              placeholder="200"
              ariaLabel={t('dataStudio.dataApi.test.status')}
            />
          </FormField>
          <FormField
            label={t('dataStudio.dataApi.test.bodyKeys')}
            hint={t('dataStudio.dataApi.test.bodyKeysHint')}
            className="sm:col-span-2"
          >
            <UiInput
              value={expectedBodyJson}
              onChange={(event) => setExpectedBodyJson(event.target.value)}
              size="sm"
              autoDir={false}
              dir="ltr"
              placeholder='{"count":0}'
              ariaLabel={t('dataStudio.dataApi.test.bodyKeys')}
              className="w-full min-w-0 font-mono"
            />
          </FormField>
        </div>
        {output && fixtureVerdict.state === 'fail' ? (
          <ul className="mt-2 list-disc space-y-1 ps-4 text-xs text-rose-700">
            {describeFixtureFailure(output, fixture).map((reason) => (
              <li key={`${reason.key}:${reason.params?.name ?? ''}`} className="break-words">
                {formatDialogMessage(t, isolateParams(reason))}
              </li>
            ))}
          </ul>
        ) : null}
      </FormSection>

      <AppButton
        type="button"
        intent="secondary"
        size="sm"
        className="self-start"
        disabled={tryMutation.isPending || hasMissingActor}
        onClick={() => { void handleRun(); }}
      >
        {tryMutation.isPending
          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
          : <Play className="h-3.5 w-3.5 text-emerald-600" />}
        {t(tryMutation.isPending ? 'dataStudio.dataApi.test.running' : 'dataStudio.dataApi.test.run')}
      </AppButton>

      <FormSection title={t('dataStudio.dataApi.test.response')} divided>
        {renderOutput()}
      </FormSection>
    </div>
  );
};
