import React from 'react';
import { User } from 'lucide-react';

import { cn } from '../../lib/utils';

export type AvatarWithCaptionTone = 'neutral' | 'info' | 'danger';

export type AvatarWithCaptionGenderFallback = 'male' | 'female' | 'unknown';

const CAPTION_TONE_CLASS: Record<AvatarWithCaptionTone, string> = {
  neutral: 'text-slate-600',
  info: 'text-sky-600',
  danger: 'text-red-600',
};

const GENDER_PLACEHOLDER_CLASS: Record<AvatarWithCaptionGenderFallback, string> = {
  male: 'border-sky-200/90 bg-sky-50 text-sky-600',
  female: 'border-pink-200/90 bg-pink-50 text-pink-600',
  unknown: 'border-slate-200 bg-slate-100 text-slate-400',
};

export type AvatarWithCaptionProps = {
  imageUrl?: string | null;
  imageAlt?: string;
  caption?: string | null;
  captionTitle?: string;
  captionTone?: AvatarWithCaptionTone;
  captionClassName?: string;
  captionMaxWidthClass?: string;
  showCaption?: boolean;
  avatarSizePx?: number;
  genderFallback?: AvatarWithCaptionGenderFallback;
  avatarBorderless?: boolean;
  imageClassName?: string;
  placeholderClassName?: string;
};

/**
 * Avatar image (or gender placeholder) with an optional mono caption line beneath.
 */
export const AvatarWithCaption: React.FC<AvatarWithCaptionProps> = ({
  imageUrl,
  imageAlt,
  caption,
  captionTitle,
  captionTone = 'neutral',
  captionClassName,
  captionMaxWidthClass = 'max-w-[3.75rem]',
  showCaption = true,
  avatarSizePx = 43,
  genderFallback = 'unknown',
  avatarBorderless = false,
  imageClassName,
  placeholderClassName,
}) => {
  const sizePx = Number.isFinite(avatarSizePx) && avatarSizePx > 0
    ? Math.round(avatarSizePx)
    : 43;
  const iconSizePx = Math.max(14, Math.round(sizePx * 0.55));
  const boxStyle = { width: sizePx, height: sizePx } as const;
  const trimmedUrl = String(imageUrl ?? '').trim();
  const trimmedCaption = String(caption ?? '').trim();

  const avatarVisual = trimmedUrl
    ? (
      <img
        src={trimmedUrl}
        alt={imageAlt || trimmedCaption || 'Avatar'}
        loading="lazy"
        decoding="async"
        className={cn(
          'shrink-0 rounded-full border border-slate-200/90 object-cover',
          avatarBorderless && 'border-0',
          imageClassName,
        )}
        style={boxStyle}
      />
    )
    : (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-full border',
          GENDER_PLACEHOLDER_CLASS[genderFallback],
          avatarBorderless && 'border-0',
          placeholderClassName,
        )}
        style={boxStyle}
        aria-hidden="true"
      >
        <User style={{ width: iconSizePx, height: iconSizePx }} strokeWidth={1.75} />
      </span>
    );

  return (
    <div className="flex shrink-0 flex-col items-center gap-0.5">
      {avatarVisual}
      {showCaption && trimmedCaption ? (
        <span
          dir="ltr"
          className={cn(
            'truncate font-mono text-xs font-semibold leading-tight',
            captionMaxWidthClass,
            CAPTION_TONE_CLASS[captionTone],
            captionClassName,
          )}
          title={captionTitle}
        >
          {trimmedCaption}
        </span>
      ) : null}
    </div>
  );
};