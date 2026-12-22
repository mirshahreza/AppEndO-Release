import React from 'react';
import { Bot, Crown } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import type {
  IdeaTeamModel,
  IdeaTeamPerson,
  ProductIdeaRecord,
} from '../../../shared/api/contracts/idea-foundry/types';
import {
  DirectionalText,
  FieldHintTooltip,
  ICON_LABEL_ROW_CLASS,
  INSPECTOR_RAIL_ASIDE_CLASS,
  INSPECTOR_RAIL_CARD_CLASS,
  INSPECTOR_RAIL_INNER_CLASS,
  INSPECTOR_RAIL_KV_CLASS,
  INSPECTOR_RAIL_LABEL_CLASS,
  INSPECTOR_RAIL_TITLE_CLASS,
  INSPECTOR_RAIL_VALUE_CLASS,
  UiAvatar,
} from '../../../shared/ui';
import {
  BORDER_SUBTLE_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import {
  formatIdeaHomeLabel,
  IDEA_IMPORTANCE_LABEL_KEYS,
  IDEA_SCALE_LABEL_KEYS,
} from '../ideaFoundryCatalog';

type IdeaFoundryViewRailProps = {
  idea: ProductIdeaRecord;
  widthPx?: number;
  /** Below `lg`: stack under the body at full width, capped at 45% of the height. */
  compact?: boolean;
};

const RAIL_BADGE_CLASS =
  `inline-flex max-w-full truncate rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`;
const RAIL_CHIP_CLASS =
  `flex h-8 w-full min-w-0 items-center gap-1.5 rounded-md bg-slate-100 px-2 text-start text-xs font-semibold ${TEXT_DEFAULT_CLASS}`;

const personInitial = (person: IdeaTeamPerson): string => (
  (person.displayName.trim() || person.username || '?').slice(0, 1).toUpperCase()
);

const formatIdeaAuditDate = (iso: string, locale?: string): string => {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
};

const RailSection: React.FC<{
  title?: string;
  hint?: string;
  testId?: string;
  children: React.ReactNode;
}> = ({ title, hint, testId, children }) => (
  <section
    className={INSPECTOR_RAIL_CARD_CLASS}
    data-testid={testId}
  >
    {title ? (
      <div className={cn(ICON_LABEL_ROW_CLASS, 'mb-3')}>
        <h2 className={INSPECTOR_RAIL_TITLE_CLASS}>{title}</h2>
        {hint ? <FieldHintTooltip hint={hint} label={title} /> : null}
      </div>
    ) : null}
    <div className={INSPECTOR_RAIL_KV_CLASS}>{children}</div>
  </section>
);

const KvRow: React.FC<{
  label: React.ReactNode;
  value: React.ReactNode;
}> = ({ label, value }) => (
  <>
    <div className={INSPECTOR_RAIL_LABEL_CLASS}>{label}</div>
    <div className={INSPECTOR_RAIL_VALUE_CLASS}>
      {typeof value === 'string' ? <DirectionalText as="span" text={value} /> : value}
    </div>
  </>
);

const EmptyValue: React.FC<{ label: string }> = ({ label }) => (
  <span className={cn('text-xs', TEXT_MUTED_CLASS)}>{label}</span>
);

const PersonBadge: React.FC<{
  person: IdeaTeamPerson;
  decisionMaker?: boolean;
}> = ({ person, decisionMaker = false }) => (
  <span className={RAIL_CHIP_CLASS}>
    <UiAvatar size="sm" src={person.avatarUrl ?? undefined} alt="" fallback={personInitial(person)} />
    <span dir="auto" className={cn('min-w-0 truncate text-start text-sm font-semibold', TEXT_STRONG_CLASS)}>{person.displayName}</span>
    {decisionMaker ? <Crown className={cn('h-3 w-3 shrink-0', TEXT_MUTED_CLASS)} aria-hidden /> : null}
  </span>
);

const ModelBadge: React.FC<{
  model: IdeaTeamModel;
  lead?: boolean;
}> = ({ model, lead = false }) => (
  <span className={RAIL_CHIP_CLASS}>
    {lead
      ? <Crown className={cn('h-3.5 w-3.5 shrink-0', TEXT_MUTED_CLASS)} aria-hidden />
      : <Bot className={cn('h-3.5 w-3.5 shrink-0', TEXT_MUTED_CLASS)} aria-hidden />}
    <span dir="auto" className="min-w-0 truncate text-start">{model.name}</span>
  </span>
);

const ChipStack: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex w-full min-w-0 flex-col items-stretch gap-1.5">{children}</div>
);

/** User and date as separate bidi runs, so an RTL calendar date never splits around a Latin user name. */
const formatAuditDetail = (username: string | null, iso: string, locale?: string): React.ReactNode | null => {
  const who = username?.trim() || '';
  const when = formatIdeaAuditDate(iso, locale);
  if (!who && !when) return null;
  return (
    <>
      {who ? <bdi>{who}</bdi> : null}
      {who && when ? ' • ' : null}
      {when ? <bdi>{when}</bdi> : null}
    </>
  );
};

const labelFromKeys = (t: (key: string) => string, keys: Record<string, string>, value: string): string => (
  keys[value] ? t(keys[value]) : value
);

export const IdeaFoundryViewRail: React.FC<IdeaFoundryViewRailProps> = ({ idea, widthPx, compact = false }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const createdDetail = formatAuditDetail(idea.createdByUsername, idea.createdAt, locale);
  const editedDetail = formatAuditDetail(idea.updatedByUsername, idea.updatedAt, locale);
  const none = t('ideaFoundry.rail.noneSelected');
  const leadModel = idea.models[0];
  const supportingModels = idea.models.slice(1);

  return (
    <aside
      className={cn(
        INSPECTOR_RAIL_ASIDE_CLASS,
        compact && 'max-h-[45%] w-full border-s-0 border-t border-t-[color:var(--app-inspector-rail-border)]',
      )}
      style={widthPx ? { width: `${widthPx}px` } : undefined}
      data-testid="idea-foundry-view-rail"
    >
      <div className={INSPECTOR_RAIL_INNER_CLASS}>
        <RailSection
          title={t('ideaFoundry.rail.metadata')}
          hint={t('ideaFoundry.rail.metadataHint')}
        >
          <KvRow
            label={t('ideaFoundry.rail.kind')}
            value={<span className={RAIL_BADGE_CLASS}>{formatIdeaHomeLabel(idea, t)}</span>}
          />
          <KvRow
            label={t('ideaFoundry.filter.importance')}
            value={(
              <span className={RAIL_BADGE_CLASS}>
                {labelFromKeys(t, IDEA_IMPORTANCE_LABEL_KEYS, idea.importance)}
              </span>
            )}
          />
          <KvRow
            label={t('ideaFoundry.filter.scale')}
            value={(
              <span className={RAIL_BADGE_CLASS}>
                {labelFromKeys(t, IDEA_SCALE_LABEL_KEYS, idea.scale)}
              </span>
            )}
          />
        </RailSection>

        <RailSection
          title={t('ideaFoundry.rail.team')}
          hint={t('ideaFoundry.rail.teamHint')}
        >
          <KvRow
            label={t('ideaFoundry.rail.decisionMaker')}
            value={idea.decisionMaker
              ? <PersonBadge person={idea.decisionMaker} decisionMaker />
              : <EmptyValue label={none} />}
          />
          <KvRow
            label={t('ideaFoundry.rail.collaborators')}
            value={idea.collaborators.length > 0 ? (
              <ChipStack>
                {idea.collaborators.map((person) => (
                  <PersonBadge key={person.userId} person={person} />
                ))}
              </ChipStack>
            ) : <EmptyValue label={none} />}
          />
          <div className={cn('col-span-3 my-1 border-t', BORDER_SUBTLE_CLASS)} role="separator" />
          <KvRow
            label={t('ideaFoundry.rail.leadModel')}
            value={leadModel ? <ModelBadge model={leadModel} lead /> : <EmptyValue label={none} />}
          />
          <KvRow
            label={t('ideaFoundry.rail.supportingModels')}
            value={supportingModels.length > 0 ? (
              <ChipStack>
                {supportingModels.map((model) => (
                  <ModelBadge key={model.id} model={model} />
                ))}
              </ChipStack>
            ) : <EmptyValue label={none} />}
          />
        </RailSection>

        {createdDetail || editedDetail ? (
          <RailSection testId="idea-foundry-view-audit">
            {createdDetail ? (
              <KvRow
                label={t('ideaFoundry.sort.created')}
                value={<span className={cn('text-xs', TEXT_MUTED_CLASS)}>{createdDetail}</span>}
              />
            ) : null}
            {editedDetail ? (
              <KvRow
                label={t('ideaFoundry.rail.edited')}
                value={<span className={cn('text-xs', TEXT_MUTED_CLASS)}>{editedDetail}</span>}
              />
            ) : null}
          </RailSection>
        ) : null}
      </div>
    </aside>
  );
};
