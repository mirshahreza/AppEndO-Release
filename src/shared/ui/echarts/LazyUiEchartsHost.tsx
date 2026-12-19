import React, { Suspense, lazy } from 'react';
import type { UiEchartsHandle } from './uiEchartsApi';
import type { UiEchartsHostProps } from './UiEchartsHost';

const Host = lazy(() => import('./UiEchartsHost').then((module) => ({
  default: module.UiEchartsHost,
})));

/**
 * Defers the ECharts runtime until a chart actually mounts.
 * Importing chart option helpers must not download `echarts` / `zrender`.
 */
export const LazyUiEchartsHost = React.forwardRef<UiEchartsHandle, UiEchartsHostProps>(
  function LazyUiEchartsHost(props, ref) {
    const height = typeof props.height === 'number' ? props.height : undefined;
    return (
      <Suspense fallback={<div style={height ? { height } : undefined} aria-hidden />}>
        <Host ref={ref} {...props} />
      </Suspense>
    );
  },
);
