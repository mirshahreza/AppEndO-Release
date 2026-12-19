import * as React from 'react';
import { render as rtlRender, type RenderOptions } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { CultureProvider } from '../core/culture/CultureContext';

const AppProviders = ({ children }: { children: React.ReactNode }) => {
  const [queryClient] = React.useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={queryClient}>
      <CultureProvider cultureId="us">{children}</CultureProvider>
    </QueryClientProvider>
  );
};

/**
 * Testing Library render inside the providers every real screen has above it: a React Query
 * client and a CultureProvider (shared UI calls useCulture()/useCultureT(), which throw outside one).
 */
export function render(ui: React.ReactElement, options?: Omit<RenderOptions, 'wrapper'>) {
  return rtlRender(ui, { wrapper: AppProviders, ...options });
}

/** Same, plus a MemoryRouter for components that read the location (useLocation / useNavigate). */
export function renderWithRouter(
  ui: React.ReactElement,
  options?: Omit<RenderOptions, 'wrapper'> & { initialEntries?: string[] },
) {
  const { initialEntries = ['/'], ...rest } = options ?? {};
  return rtlRender(ui, {
    wrapper: ({ children }) => (
      <MemoryRouter initialEntries={initialEntries}>
        <AppProviders>{children}</AppProviders>
      </MemoryRouter>
    ),
    ...rest,
  });
}

const QueryProviders = ({ children }: { children: React.ReactNode }) => {
  const [queryClient] = React.useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
};

/** Only a React Query client, for suites that mock the culture module or bring their own providers. */
export function renderWithQueryClient(ui: React.ReactElement, options?: Omit<RenderOptions, 'wrapper'>) {
  return rtlRender(ui, { wrapper: QueryProviders, ...options });
}
