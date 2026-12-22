import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { UiInput } from '../../../shared/ui';
import { actionName } from '../lib/actionCatalogText';
import type { ActionCatalogEntry } from './actionCatalogUtils';
import {
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

/**
 * Replaces the old blind free-text `actionKey` input with a searchable combobox sourced from
 * `projection.actionCatalog` (the same real, registered Actions the floating palette's Actions
 * section lists — see `actionCatalogUtils.ts`). Still accepts free text so a workflow authored
 * against a since-renamed/removed Action isn't blocked from loading or being hand-edited.
 */
export const ActionKeyCombobox: React.FC<{
  value: string;
  onChange: (actionKey: string) => void;
  actionCatalog: ActionCatalogEntry[];
}> = ({ value, onChange, actionCatalog }) => {
  const t = useOptionalCultureT();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    return actionCatalog
      .filter((a) => !q || a.key.toLowerCase().includes(q) || actionName(t, a.key).toLowerCase().includes(q))
      .slice(0, 30);
  }, [actionCatalog, t, value]);

  const isKnown = useMemo(() => actionCatalog.some((a) => a.key === value), [actionCatalog, value]);

  return (
    <div ref={containerRef} className="relative">
      <UiInput
        size="sm"
        aiAssist={false}
        className="w-full text-xs font-normal"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={interpolateOperationsTemplate(t('workflows.form.example'), { example: 'text.template' })}
      />
      {value && !isKnown ? <p className="mt-0.5 text-xs text-amber-600">{t('workflows.form.actionUnknown')}</p> : null}
      {open && matches.length > 0 ? (
        <div className={`absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded border border-border-subtle text-xs shadow-lg ${SURFACE_BG_CLASS}`}>
          {matches.map((action) => (
            <button
              key={action.key}
              type="button"
              onClick={() => {
                onChange(action.key);
                setOpen(false);
              }}
              className="flex w-full flex-col items-start px-2 py-1 text-start hover:bg-primary-50"
            >
              <span className={`font-semibold ${TEXT_DEFAULT_CLASS}`}>{actionName(t, action.key)}</span>
              <bdi className={`font-mono text-xs ${TEXT_MUTED_CLASS}`}>{action.key}</bdi>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};
