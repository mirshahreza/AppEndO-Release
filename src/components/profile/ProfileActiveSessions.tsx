import React, { useMemo, useState } from 'react';
import { Loader2, LogOut, MonitorSmartphone, Trash2, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DELETE_CLASS } from '../../shared/ui/surfaceClasses';
import {
  useMyAuthSessionsQuery,
  useRevokeAllAuthSessionsMutation,
  useRevokeAuthSessionMutation,
  type AuthSessionRecord,
} from '../../shared/api/queries/profile';
import { AppButton, ConfirmDialogShell, CreateEditModalShell } from '../../shared/ui';
import { useCulture, useCultureT } from '../../core/culture/CultureContext';
import { assertMutationAccepted, formatDeleteErrorMessage } from '../../shared/api/mutationErrorMessage';
import { formatGridDateForCalendar } from '../../shared/lib/gridDateFormat';
import { QueryErrorPanel } from '../../shared/ui/QueryErrorPanel';
import { profileKey } from '../../core/culture/translations/cultureKeyHelpers';
import {
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../shared/ui/neutralTones';

type ProfileActiveSessionsProps = {
  userId?: number | null;
  enabled?: boolean;
  confirmBackdropClassName?: string;
};

const summarizeUserAgent = (userAgent: string | null, unknownDeviceLabel: string): string => {
  if (!userAgent?.trim()) {
    return unknownDeviceLabel;
  }
  const trimmed = userAgent.trim();
  return trimmed.length > 72 ? `${trimmed.slice(0, 69)}…` : trimmed;
};

const isActiveSession = (session: AuthSessionRecord): boolean =>
  !session.revokedAt && Number(session.expiresAt) > Date.now();

type RevokeAllConfirmModalProps = {
  open: boolean;
  isSaving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  backdropClassName?: string;
  t: ReturnType<typeof useCultureT>;
};

const RevokeAllConfirmModal: React.FC<RevokeAllConfirmModalProps> = ({
  open,
  isSaving,
  error,
  onCancel,
  onConfirm,
  backdropClassName,
  t,
}) => (
  <ConfirmDialogShell
    open={open}
    title={t(profileKey('modals.signOutOtherDevices'))}
    icon={<LogOut className="h-4 w-4" />}
    backdropClassName={backdropClassName}
    onClose={onCancel}
    onConfirm={onConfirm}
    confirmLabel={t(profileKey('actions.revokeAll'))}
    isConfirming={isSaving}
    confirmingLabel={t(profileKey('actions.revoking'))}
    confirmIcon={<LogOut className="h-3.5 w-3.5" />}
    error={error}
  >
    {t(profileKey('modals.signOutOtherDevicesBody'))}
  </ConfirmDialogShell>
);

const ProfileActiveSessionsContent: React.FC<ProfileActiveSessionsProps> = ({
  userId,
  enabled = true,
  confirmBackdropClassName,
}) => {
  const { t, calendar } = useCulture();
  const sessionsQuery = useMyAuthSessionsQuery(userId, enabled);
  const revokeSessionMutation = useRevokeAuthSessionMutation();
  const revokeAllMutation = useRevokeAllAuthSessionsMutation();
  const [confirmRevokeAllOpen, setConfirmRevokeAllOpen] = useState(false);
  const [revokeAllError, setRevokeAllError] = useState<string | null>(null);
  const [revokingJti, setRevokingJti] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const activeSessions = useMemo(
    () => (sessionsQuery.data ?? []).filter(isActiveSession),
    [sessionsQuery.data],
  );

  const otherActiveCount = activeSessions.filter((session) => !session.isCurrent).length;

  const handleRevokeSession = async (jti: string) => {
    setRevokingJti(jti);
    setRevokeError(null);
    try {
      const { data, response } = await revokeSessionMutation.mutateAsync(jti);
      assertMutationAccepted(data, response, 'Failed to revoke session.');
    } catch (error) {
      setRevokeError(formatDeleteErrorMessage(error, t, profileKey('errors.revokeSession')));
    } finally {
      setRevokingJti(null);
    }
  };

  const handleRevokeAll = async () => {
    setRevokeAllError(null);
    try {
      const { data, response } = await revokeAllMutation.mutateAsync();
      assertMutationAccepted(data, response, 'Failed to revoke sessions.');
      setConfirmRevokeAllOpen(false);
    } catch (error) {
      setRevokeAllError(formatDeleteErrorMessage(error, t, profileKey('errors.revokeSessions')));
    }
  };

  return (
    <>
      {otherActiveCount > 0 ? (
        <div className="flex justify-end mb-3">
          <AppButton
            intent="destructive-soft"
            size="sm"
            onClick={() => {
              setRevokeAllError(null);
              setConfirmRevokeAllOpen(true);
            }}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden />
            {t(profileKey('actions.signOutOthers'))}
          </AppButton>
        </div>
      ) : null}

      {revokeError ? (
        <p role="alert" className="mb-3 text-xs font-semibold text-rose-600"><bdi>{revokeError}</bdi></p>
      ) : null}

      <div className="space-y-2">
        {sessionsQuery.isLoading ? (
          <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t(profileKey('loading.sessions'))}</p>
        ) : sessionsQuery.isError ? (
          <QueryErrorPanel
            message={t(profileKey('errors.loadSessions'))}
            isRetrying={sessionsQuery.isFetching}
            onRetry={() => { void sessionsQuery.refetch(); }}
          />
        ) : activeSessions.length === 0 ? (
          <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t(profileKey('sessions.none'))}</p>
        ) : (
          activeSessions.map((session) => (
            <div
              key={session.jti}
              className={`flex items-start justify-between gap-3 rounded-lg border border-slate-200/80 px-3 py-2.5 ${SURFACE_BG_CLASS}`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={`text-xs font-semibold truncate ${TEXT_STRONG_CLASS}`} title={session.userAgent ?? undefined}>
                    <bdi>{summarizeUserAgent(session.userAgent, t(profileKey('sessions.unknownDevice')))}</bdi>
                  </p>
                  {session.isCurrent ? (
                    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                      {t(profileKey('sessions.currentBadge'))}
                    </span>
                  ) : null}
                </div>
                <p className={`text-xs ${TEXT_MUTED_CLASS}`}>
                  {t(profileKey('sessions.ipPrefix'))} <bdi>{session.ipAddress?.trim() || t(profileKey('emptyValue'))}</bdi>
                </p>
                <p className={`text-xs ${TEXT_MUTED_CLASS}`}>
                  {t(profileKey('sessions.startedPrefix'))} <bdi>{session.createdAt ? formatGridDateForCalendar(session.createdAt, calendar) : t(profileKey('emptyValue'))}</bdi>
                </p>
              </div>

              {!session.isCurrent ? (
                <button type="button"
                  className={cn(ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DELETE_CLASS)}
                  aria-label={t(profileKey('actions.revokeSession'))}
                  title={t(profileKey('actions.revokeSession'))}
                  disabled={revokingJti === session.jti || revokeSessionMutation.isPending}
                  onClick={() => {
                    void handleRevokeSession(session.jti);
                  }}
                >
                  {revokingJti === session.jti
                    ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                    : <Trash2 className="h-3.5 w-3.5" aria-hidden />}
                </button>
              ) : null}
            </div>
          ))
        )}
      </div>

      <RevokeAllConfirmModal
        open={confirmRevokeAllOpen}
        isSaving={revokeAllMutation.isPending}
        error={revokeAllError}
        onCancel={() => setConfirmRevokeAllOpen(false)}
        onConfirm={() => {
          void handleRevokeAll();
        }}
        backdropClassName={confirmBackdropClassName}
        t={t}
      />
    </>
  );
};

type ProfileActiveSessionsModalProps = {
  open: boolean;
  userId?: number | null;
  onClose: () => void;
};

export const ProfileActiveSessionsModal: React.FC<ProfileActiveSessionsModalProps> = ({
  open,
  userId,
  onClose,
}) => {
  const t = useCultureT();
  if (!open) {
    return null;
  }

  return (
    <CreateEditModalShell
      size="md"
      ariaLabel={t(profileKey('sections.activeSessions'))}
      backdropClassName="z-[170]"
      title={(
        <span className="inline-flex items-center gap-2">
          <MonitorSmartphone className="h-4 w-4 text-primary-700" aria-hidden />
          {t(profileKey('sections.activeSessions'))}
        </span>
      )}
      onClose={onClose}
      footer={(
        <AppButton intent="cancel" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t(profileKey('actions.close'))}
        </AppButton>
      )}
    >
      <p className={`text-xs mb-4 ${TEXT_SECONDARY_CLASS}`}>
        {t(profileKey('modals.activeSessionsIntro'))}
      </p>
      <ProfileActiveSessionsContent
        userId={userId}
        enabled={open}
        confirmBackdropClassName="z-[180]"
      />
    </CreateEditModalShell>
  );
};
