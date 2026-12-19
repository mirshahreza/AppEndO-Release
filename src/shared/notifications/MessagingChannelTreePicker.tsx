import React from 'react';
import { MESSAGING_CHANNEL_KINDS } from '../api/contracts/messaging/constants';
import type { MessagingChannelKey, MessagingChannelKind } from '../api/contracts/messaging/types';
import { UiCheckboxChoice } from '../ui';

/** One channel instance the picker can offer. A `disabledReason` disables it and is shown under it. */
export type MessagingChannelPickerItem = {
  channel: MessagingChannelKey;
  kind: MessagingChannelKind;
  name: string;
  disabledReason?: string | null;
};

type MessagingChannelTreePickerProps = {
  items: readonly MessagingChannelPickerItem[];
  value: readonly MessagingChannelKey[];
  onChange: (next: MessagingChannelKey[]) => void;
  /** Group heading for a kind (already translated). */
  kindLabel: (kind: MessagingChannelKind) => string;
  disabled?: boolean;
  idPrefix?: string;
};

/**
 * Channel picker shared by Send message and the Settings test send (#83): channel instances grouped
 * by kind, in the order in-app, email, push, HTTP. A group's checkbox picks or clears every channel of
 * that kind that can be used; the count shows how many are picked. A channel that cannot be used
 * stays visible, disabled, with its reason.
 */
export const MessagingChannelTreePicker: React.FC<MessagingChannelTreePickerProps> = ({
  items,
  value,
  onChange,
  kindLabel,
  disabled,
  idPrefix = 'channel-tree',
}) => {
  const picked = new Set(value);
  const setPicked = (channels: readonly MessagingChannelKey[], checked: boolean) => {
    const next = new Set(picked);
    for (const channel of channels) {
      if (checked) next.add(channel);
      else next.delete(channel);
    }
    onChange(items.map((item) => item.channel).filter((channel) => next.has(channel)));
  };

  return (
    <div className="flex flex-col gap-3" role="group">
      {MESSAGING_CHANNEL_KINDS.map((kind) => {
        const group = items.filter((item) => item.kind === kind);
        if (group.length === 0) return null;
        const usable = group.filter((item) => !item.disabledReason).map((item) => item.channel);
        const pickedCount = group.filter((item) => picked.has(item.channel)).length;
        const allPicked = usable.length > 0 && usable.every((channel) => picked.has(channel));
        return (
          <div key={kind} className="flex flex-col gap-1">
            <UiCheckboxChoice
              id={`${idPrefix}-${kind}`}
              checked={allPicked}
              onChange={(checked) => setPicked(usable, checked)}
              disabled={disabled || usable.length === 0}
            >
              <span className="font-semibold text-slate-800">{kindLabel(kind)}</span>
              <span className="ms-1.5 text-xs tabular-nums text-slate-500">{`${pickedCount}/${group.length}`}</span>
            </UiCheckboxChoice>
            <div className="flex flex-col gap-1 border-s border-slate-200 ps-5 ms-2">
              {group.map((item) => (
                <div key={item.channel}>
                  <UiCheckboxChoice
                    id={`${idPrefix}-${item.channel}`}
                    checked={picked.has(item.channel)}
                    onChange={(checked) => setPicked([item.channel], checked)}
                    disabled={disabled || Boolean(item.disabledReason)}
                  >
                    {item.name || item.channel}
                  </UiCheckboxChoice>
                  {item.disabledReason ? (
                    <p className="mt-0.5 ps-7 text-xs text-amber-700">{item.disabledReason}</p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};
