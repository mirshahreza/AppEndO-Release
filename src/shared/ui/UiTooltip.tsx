import React from 'react';
import { Tooltip } from '@heroui/react';
import { cn } from '../../lib/utils';

const HeroTooltip = Tooltip as any;

const mergeTriggerPropsOntoChild = (
  children: React.ReactNode,
  {
    className,
    style,
    onClick,
    disabled,
    ariaLabel,
  }: {
    className?: string;
    style?: React.CSSProperties;
    onClick?: (event: React.MouseEvent) => void;
    disabled?: boolean;
    ariaLabel?: string;
  },
): React.ReactNode => {
  const layoutOnly = Boolean(className) && !style && !onClick && disabled == null && !ariaLabel;

  if (React.isValidElement(children)) {
    const child = children as React.ReactElement<Record<string, unknown>>;
    const childProps = child.props;
    return React.cloneElement(child, {
      className: cn(className, typeof childProps.className === 'string' ? childProps.className : undefined),
      style: style ? { ...(childProps.style as React.CSSProperties | undefined), ...style } : childProps.style,
      onClick: onClick
        ? (event: React.MouseEvent) => {
            if (typeof childProps.onClick === 'function') {
              childProps.onClick(event);
            }
            if (!event.defaultPrevented) {
              onClick(event);
            }
          }
        : childProps.onClick,
      disabled: disabled ?? childProps.disabled,
      'aria-label': ariaLabel ?? childProps['aria-label'],
    });
  }

  if (!className && !style) {
    return children;
  }

  return (
    <span className={cn(layoutOnly ? 'contents' : 'inline-flex', className)} style={style}>
      {children}
    </span>
  );
};

export type UiTooltipPlacement =
  | 'top' | 'bottom' | 'left' | 'right'
  | 'top start' | 'top end' | 'bottom start' | 'bottom end'
  | 'left top' | 'left bottom' | 'right top' | 'right bottom';

export type UiTooltipProps = {
  /** Tooltip body content. */
  content: React.ReactNode;
  /** Trigger element — rendered inside the focusable `Tooltip.Trigger`. */
  children: React.ReactNode;
  contentClassName?: string;
  placement?: UiTooltipPlacement;
  showArrow?: boolean;
  offset?: number;
  delay?: number;
  closeDelay?: number;
  shouldFlip?: boolean;
  id?: string;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Trigger wrapper's own class/style/handlers — HeroUI's `Tooltip.Trigger` is itself a focusable element. */
  className?: string;
  style?: React.CSSProperties;
  onClick?: (event: React.MouseEvent) => void;
  disabled?: boolean;
  'aria-label'?: string;
};

/**
 * HeroUI `Tooltip.Root` is already React Aria's `TooltipTrigger`. Do not nest
 * `Tooltip.Trigger` when the child is its own `<button>` — that wrapper is a
 * focusable `role="button"` div and can swallow header chrome clicks.
 */
export const UiTooltip: React.FC<UiTooltipProps> = ({
  content,
  children,
  contentClassName,
  placement,
  showArrow = true,
  offset = 8,
  delay = 120,
  closeDelay = 0,
  shouldFlip = true,
  id,
  isOpen,
  onOpenChange,
  className,
  style,
  onClick,
  disabled,
  'aria-label': ariaLabel,
}) => (
  <HeroTooltip.Root delay={delay} closeDelay={closeDelay} isOpen={isOpen} onOpenChange={onOpenChange}>
    {mergeTriggerPropsOntoChild(children, { className, style, onClick, disabled, ariaLabel })}
    <HeroTooltip.Content
      id={id}
      showArrow={showArrow}
      offset={offset}
      placement={placement}
      shouldFlip={shouldFlip}
      className={contentClassName}
    >
      {content}
    </HeroTooltip.Content>
  </HeroTooltip.Root>
);
