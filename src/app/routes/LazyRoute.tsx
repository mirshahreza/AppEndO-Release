import React, { type ReactNode } from 'react';
import { AppRouteLoading } from '../../components/AppRouteLoading';
import { LazyBoundary } from '../../components/lazyComponent';

/** Lazy page chunks inside an already-mounted shell — keep chrome; load in the content host. */
export const LazyRoute: React.FC<{ children: ReactNode }> = ({ children }) => (
  <LazyBoundary fallback={<AppRouteLoading variant="embedded" />}>{children}</LazyBoundary>
);
