import React, { useMemo, useState } from 'react';
import { Boxes, Check, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { AppButton, AppSearchBox, AppTableGrid, CreateEditModalShell, NativeButton } from '../../../../shared/ui';
import type { AppTableGridColumnDef } from '../../../../shared/lib/appTableGridQuery';
import { cn } from '../../../../lib/utils';
import type { NavigationComponentOption } from '../../../../shared/platform-navigations/useNavigationEditorOptions';
import {
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../../shared/ui/neutralTones';

type NavigationComponentPickerDialogProps = {
  open: boolean;
  components: NavigationComponentOption[];
  selectedPageKey?: string;
  onClose: () => void;
  onSelect: (pageKey: string) => void;
};

export const NavigationComponentPickerDialog: React.FC<NavigationComponentPickerDialogProps> = ({
  open,
  components,
  selectedPageKey,
  onClose,
  onSelect,
}) => {
  const t = useOptionalCultureT();
  const [search, setSearch] = useState('');

  const filteredComponents = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) {
      return components;
    }

    return components.filter((component) => (
      component.pageKey.toLowerCase().includes(needle)
      || component.title.toLowerCase().includes(needle)
      || component.loaderRef.toLowerCase().includes(needle)
      || t(`navigations.componentPicker.kind.${component.kind}`).toLowerCase().includes(needle)
    ));
  }, [components, search, t]);

  if (!open) {
    return null;
  }

  const handleSelect = (pageKey: string) => {
    onSelect(pageKey);
    setSearch('');
    onClose();
  };

  const selectedKey = selectedPageKey?.trim();
  const columns: AppTableGridColumnDef<(typeof components)[number]>[] = [
    {
      id: 'title',
      card: { role: 'title' },
      label: t('columns.common.title'),
      headerClassName: 'text-start',
      cellClassName: 'text-start',
      minWidth: 160,
      wrap: true,
      sort: false,
      isRowHeader: true,
      renderCell: (component) => (
        <NativeButton
          className={cn('w-full text-start font-semibold', TEXT_STRONG_CLASS)}
          aria-pressed={component.pageKey === selectedKey}
          onClick={(event) => {
            event.stopPropagation();
            handleSelect(component.pageKey);
          }}
        >
          <bdi>{component.title}</bdi>
          {component.pageKey === selectedKey ? <Check className="ms-1.5 inline h-3.5 w-3.5 text-indigo-600" aria-hidden /> : null}
        </NativeButton>
      ),
    },
    {
      id: 'pageKey',
      card: { role: 'meta' },
      label: t('navigations.componentPicker.pageKey'),
      headerClassName: 'text-start',
      cellClassName: 'text-start',
      width: 150,
      wrap: true,
      sort: false,
      renderCell: (component) => (
        <bdi dir="ltr" className={cn('break-all font-mono text-xs', TEXT_SECONDARY_CLASS)}>{component.pageKey}</bdi>
      ),
    },
    {
      id: 'source',
      card: { role: 'meta' },
      label: t('columns.common.source'),
      headerClassName: 'text-start',
      cellClassName: 'text-start',
      width: 90,
      sort: false,
      renderCell: (component) => (
        <span className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t(`navigations.componentPicker.kind.${component.kind}`)}</span>
      ),
    },
    {
      id: 'path',
      card: { role: 'meta' },
      label: t('columns.common.path'),
      headerClassName: 'text-start',
      cellClassName: 'text-start',
      width: 200,
      wrap: true,
      sort: false,
      renderCell: (component) => (
        <bdi dir="ltr" className={cn('break-all font-mono text-xs', TEXT_MUTED_CLASS)}>{component.loaderRef}</bdi>
      ),
    },
  ];

  return (
    <CreateEditModalShell
      size="2xl"
      ariaLabel={t('navigations.componentPicker.title')}
      title={(
        <span className="flex items-center gap-2">
          <Boxes className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          {t('navigations.componentPicker.title')}
        </span>
      )}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.cancel')}
        </AppButton>
      )}
    >
      <div className="flex flex-col gap-3">
        <AppSearchBox
          value={search}
          onChange={setSearch}
          placeholder={t('navigations.componentPicker.searchPlaceholder')}
          ariaLabel={t('operations.common.search')}
        />

        <div className="max-h-[60vh] overflow-y-auto">
          <AppTableGrid
            chrome="hero"
            size="xs"
            ariaLabel={t('navigations.componentPicker.title')}
            scrollOwner="panel"
            stickyHeader={false}
            columns={columns}
            rows={filteredComponents}
            getRowKey={(component) => component.pageKey}
            onRowClick={(component) => handleSelect(component.pageKey)}
            getRowClassName={(component) => (component.pageKey === selectedKey ? 'bg-indigo-50/80' : undefined)}
            isEmpty={filteredComponents.length === 0}
            emptyMessage={t('navigations.componentPicker.empty')}
          />
        </div>
      </div>
    </CreateEditModalShell>
  );
};
