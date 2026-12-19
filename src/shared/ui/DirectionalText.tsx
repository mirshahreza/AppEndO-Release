import React from 'react';
import { cn } from '../../lib/utils';
import { getDirectionalTextProps } from '../lib/textDirection';

type DirectionalTextElement = 'p' | 'span' | 'h1' | 'h2' | 'h3' | 'div';

export type DirectionalTextProps = {
  text?: string | null;
  className?: string;
  as?: DirectionalTextElement;
  children?: React.ReactNode;
};

const resolveDirectionalTextContent = (
  text: string | null | undefined,
  children: React.ReactNode,
): string => {
  if (text != null && String(text).length > 0) {
    return String(text);
  }
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  return '';
};

/** Block/inline user-authored copy with automatic RTL alignment inside LTR shells. */
export const DirectionalText: React.FC<DirectionalTextProps> = ({
  text,
  className,
  as: Component = 'p',
  children,
}) => {
  const content = resolveDirectionalTextContent(text, children);
  const directional = getDirectionalTextProps(content);

  return (
    <Component className={cn(directional.className, className)} dir={directional.dir}>
      {children ?? content}
    </Component>
  );
};
