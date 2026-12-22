import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, UserPlus, Users, X } from 'lucide-react';
import { resolveListUserAvatarSrc } from '../../../shared/api/contracts/users/avatar';
import { fetchUsersList, type UserRecord } from '../../../shared/api/queries/users';
import {
  AppButton,
  AppSearchBox,
  CreateEditModalShell,
  QueryErrorPanel,
} from '../../../shared/ui';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { cn } from '../../../lib/utils';
import { PickerSelectRow } from '../../../shared/ui/PickerSelectRow';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import { OrgGeoPersonAvatar } from './OrgGeoPersonAvatar';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type OrgGeoPersonPickerDialogProps = {
  open: boolean;
  excludedUserIds: ReadonlySet<string>;
  busy?: boolean;
  onClose: () => void;
  onAdd: (userIds: number[]) => Promise<void>;
};

function personLabel(user: UserRecord): string {
  const full = [user.firstname, user.lastname].filter(Boolean).join(' ').trim();
  return full || user.username;
}

export const OrgGeoPersonPickerDialog: React.FC<OrgGeoPersonPickerDialogProps> = ({
  open,
  excludedUserIds,
  busy = false,
  onClose,
  onAdd,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setSelectedIds(new Set());
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setIsLoading(true);
      setLoadFailed(false);
      void fetchUsersList({ search: search.trim() || undefined, pageSize: 80, page: 1 })
        .then((result) => {
          if (cancelled) return;
          setUsers(
            result.items
              .filter((user) => !excludedUserIds.has(String(user.id)))
              .map((user) => ({
                ...user,
                avatar_url: resolveListUserAvatarSrc(user),
              })),
          );
        })
        .catch(() => {
          if (cancelled) return;
          setUsers([]);
          setLoadFailed(true);
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, search, excludedUserIds, reloadCount]);

  const selectedCount = selectedIds.size;

  const sortedUsers = useMemo(() => {
    return [...users].sort((a, b) => personLabel(a).localeCompare(personLabel(b)));
  }, [users]);

  if (!open) return null;

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAdd = async () => {
    if (selectedCount === 0 || busy) return;
    setError(null);
    const ids = Array.from(selectedIds)
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    try {
      await onAdd(ids);
      onClose();
    } catch (err) {
      setError(formatDeleteErrorMessage(err, t, 'orgGeo.picker.addPeopleFailed'));
    }
  };

  return (
    <CreateEditModalShell
      size="maximized"
      ariaLabel={t('orgGeo.picker.addPeople')}
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <Users className="h-4 w-4 shrink-0 text-violet-600" aria-hidden />
          <span className="truncate">{t('orgGeo.picker.addPeople')}</span>
        </span>
      )}
      subtitle={<span className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('orgGeo.picker.peopleHint')}</span>}
      onClose={busy ? () => undefined : onClose}
      closeOnEscape={!busy}
      shellClassName={CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}
      bodyOuterClassName="flex min-h-0 flex-1 flex-col"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !p-0"
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={busy} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            disabled={busy || selectedCount === 0}
            onClick={() => void handleAdd()}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UserPlus className="h-3.5 w-3.5" />
            )}
            {busy
              ? t('orgGeo.picker.adding')
              : selectedCount > 0
                ? interpolateOperationsTemplate(t('orgGeo.picker.addCount'), { count: selectedCount.toLocaleString(locale) })
                : t('orgGeo.picker.add')}
          </AppButton>
        </>
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className={cn('shrink-0 space-y-2 border-b px-[15px] py-3', BORDER_DEFAULT_CLASS)}>
          <AppSearchBox
            value={search}
            onChange={setSearch}
            placeholder={t('orgGeo.picker.searchPeoplePlaceholder')}
            ariaLabel={t('orgGeo.picker.searchPeople')}
          />
          {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
        </div>

        <div className="min-h-[12rem] flex-1 overflow-y-auto">
          {isLoading ? (
            <div className={cn('flex h-full min-h-[12rem] items-center justify-center gap-2 text-sm', TEXT_MUTED_CLASS)}>
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('orgGeo.picker.searching')}
            </div>
          ) : loadFailed ? (
            <QueryErrorPanel
              message={t('orgGeo.members.loadPeopleFailed')}
              onRetry={() => setReloadCount((count) => count + 1)}
            />
          ) : sortedUsers.length === 0 ? (
            <div className={cn('flex h-full min-h-[12rem] items-center justify-center px-4 text-sm', TEXT_MUTED_CLASS)}>
              {t(search.trim() ? 'orgGeo.picker.noMatches' : 'orgGeo.picker.noPeople')}
            </div>
          ) : (
            <ul className={cn('divide-y', DIVIDE_SUBTLE_CLASS)}>
              {sortedUsers.map((user) => {
                const id = String(user.id);
                const selected = selectedIds.has(id);
                const label = personLabel(user);
                return (
                  <li key={id}>
                    <PickerSelectRow
                      selected={selected}
                      disabled={busy}
                      label={label}
                      onToggle={() => toggle(id)}
                      className="px-[15px]"
                    >
                      <OrgGeoPersonAvatar
                        size="md"
                        src={user.avatar_url}
                        label={label}
                      />
                      <span className="min-w-0 flex-1">
                        <span className={cn('block truncate text-sm font-semibold', TEXT_STRONG_CLASS)}>
                          <bdi>{label}</bdi>
                        </span>
                        <span className={cn('mt-0.5 block truncate text-xs', TEXT_MUTED_CLASS)}>
                          <bdi>@{user.username}</bdi>
                          {user.email ? <> · <bdi>{user.email}</bdi></> : null}
                        </span>
                      </span>
                    </PickerSelectRow>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </CreateEditModalShell>
  );
};
