import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, UserPlus, Users, X } from 'lucide-react';
import { resolveListUserAvatarSrc } from '../../../shared/api/contracts/users/avatar';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { IdeaTeamPerson } from '../../../shared/api/contracts/idea-foundry/types';
import { fetchUsersList, type UserRecord } from '../../../shared/api/queries/users';
import { formatProfileDisplayName } from '../../../shared/profile/profileDisplayName';
import {
  AppButton,
  AppSearchBox,
  CreateEditModalShell,
  DIALOG_NESTED_BACKDROP_Z_CLASS,
  QueryErrorPanel,
  UiAvatar,
} from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import { PickerSelectRow } from '../../../shared/ui/PickerSelectRow';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type IdeaPersonPickerDialogProps = {
  open: boolean;
  title: string;
  multiple: boolean;
  excludedUserIds: ReadonlySet<number>;
  onClose: () => void;
  onPick: (people: IdeaTeamPerson[]) => void;
};

const toTeamPerson = (user: UserRecord): IdeaTeamPerson => {
  const displayName = formatProfileDisplayName(user) || user.username;
  return {
    userId: user.id,
    displayName,
    username: user.username,
    avatarUrl: resolveListUserAvatarSrc(user),
  };
};

export const IdeaPersonPickerDialog: React.FC<IdeaPersonPickerDialogProps> = ({
  open,
  title,
  multiple,
  excludedUserIds,
  onClose,
  onPick,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setSelectedIds(new Set());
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
          setUsers(result.items.filter((user) => !excludedUserIds.has(user.id)));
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
  }, [excludedUserIds, open, reloadCount, search]);

  const sortedUsers = useMemo(
    () => [...users].sort((left, right) => (
      (formatProfileDisplayName(left) || left.username).localeCompare(formatProfileDisplayName(right) || right.username)
    )),
    [users],
  );

  if (!open) return null;

  const toggle = (id: number) => {
    if (!multiple) {
      const user = users.find((item) => item.id === id);
      if (user) onPick([toTeamPerson(user)]);
      return;
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAdd = () => {
    const people = users.filter((user) => selectedIds.has(user.id)).map(toTeamPerson);
    if (people.length === 0) return;
    onPick(people);
  };

  return (
    <CreateEditModalShell
      size="lg"
      backdropClassName={DIALOG_NESTED_BACKDROP_Z_CLASS}
      ariaLabel={title}
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <Users className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
          <span className="truncate">{title}</span>
        </span>
      )}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          {multiple ? (
            <AppButton intent="primary" size="sm" disabled={selectedIds.size === 0} onClick={handleAdd}>
              <UserPlus className="h-3.5 w-3.5" />
              {selectedIds.size > 0
                ? interpolateOperationsTemplate(t('ideaFoundry.picker.addCount'), { count: selectedIds.size.toLocaleString(locale) })
                : t('ideaFoundry.picker.add')}
            </AppButton>
          ) : null}
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <AppSearchBox
          value={search}
          onChange={setSearch}
          placeholder={t('ideaFoundry.picker.searchPlaceholder')}
          ariaLabel={t('ideaFoundry.picker.searchPeople')}
        />
        {isLoading ? (
          <div className={cn('flex h-40 items-center justify-center gap-2 text-sm', TEXT_MUTED_CLASS)}>
            <Loader2 className="h-4 w-4 animate-spin" />
            {t('ideaFoundry.picker.searching')}
          </div>
        ) : loadFailed ? (
          <QueryErrorPanel
            message={t('ideaFoundry.picker.loadPeopleFailed')}
            onRetry={() => setReloadCount((count) => count + 1)}
          />
        ) : sortedUsers.length === 0 ? (
          <div className={cn('flex h-40 items-center justify-center text-sm', TEXT_MUTED_CLASS)}>
            {t(search.trim() ? 'ideaFoundry.picker.noMatches' : 'ideaFoundry.picker.noPeople')}
          </div>
        ) : (
          <ul className={cn('max-h-[22rem] divide-y overflow-y-auto rounded-md border', DIVIDE_SUBTLE_CLASS, BORDER_DEFAULT_CLASS)}>
            {sortedUsers.map((user) => {
              const selected = selectedIds.has(user.id);
              const person = toTeamPerson(user);
              return (
                <li key={user.id}>
                  <PickerSelectRow
                    multiple={multiple}
                    selected={selected}
                    label={person.displayName}
                    onToggle={() => toggle(user.id)}
                    className="px-3"
                  >
                    <UiAvatar
                      size="sm"
                      src={person.avatarUrl ?? undefined}
                      alt=""
                      fallback={(person.displayName || '?').slice(0, 1).toUpperCase()}
                    />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-sm font-semibold', TEXT_STRONG_CLASS)}><bdi>{person.displayName}</bdi></span>
                      <span className={cn('mt-0.5 block truncate text-xs', TEXT_MUTED_CLASS)}><bdi>@{person.username}</bdi></span>
                    </span>
                  </PickerSelectRow>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </CreateEditModalShell>
  );
};
