// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useEndoShell } from '../useEndoShell';

const mockNavigate = vi.fn();
const mockUseAvailableAiModelsQuery = vi.fn();
const mockUseOptionalPlatformMount = vi.fn();
const mockUseAuth = vi.fn();

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../../app/platform/PlatformMountContext', () => ({
  useOptionalPlatformMount: () => mockUseOptionalPlatformMount(),
}));

vi.mock('../../../api/queries/aiModels', () => ({
  useAvailableAiModelsQuery: () => mockUseAvailableAiModelsQuery(),
}));

vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('useEndoShell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseOptionalPlatformMount.mockReturnValue({
      id: 'studio',
      pathPrefix: '',
    });
    mockUseAvailableAiModelsQuery.mockReturnValue({
      data: undefined,
      isFetched: false,
    });
    mockUseAuth.mockReturnValue({ currentUser: { id: 1, email: 'a@example.test', role: 'ADMIN', roles: ['ADMIN'] } });
  });

  it('does not close a restored open panel while AI settings are still loading', () => {
    const onOpenChange = vi.fn();

    renderHook(() => useEndoShell(true, onOpenChange));

    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('closes a restored open panel only after settings resolve with AI disabled', async () => {
    const onOpenChange = vi.fn();

    const { rerender } = renderHook(
      ({ isOpen }) => useEndoShell(isOpen, onOpenChange),
      { initialProps: { isOpen: true } },
    );

    expect(onOpenChange).not.toHaveBeenCalled();

    mockUseAvailableAiModelsQuery.mockReturnValue({
      data: { enabled: false, defaultModelId: '', models: [] },
      isFetched: true,
    });
    rerender({ isOpen: true });

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it('#31 — opens for a regular user when a chat model is available (no admin settings needed)', () => {
    mockUseAuth.mockReturnValue({ currentUser: { id: 2, email: 'u@example.test', role: 'STAFF', roles: ['STAFF'] } });
    mockUseAvailableAiModelsQuery.mockReturnValue({
      data: { enabled: true, defaultModelId: 'm1', models: [{ id: 'm1' }] },
      isFetched: true,
    });
    const onOpenChange = vi.fn();
    const { result } = renderHook(() => useEndoShell(false, onOpenChange));

    expect(result.current.aiEnabled).toBe(true);
    act(() => result.current.handleOpenChange(true));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('#31 — without a model, a regular user gets the note but is not sent to the admin settings', () => {
    mockUseAuth.mockReturnValue({ currentUser: { id: 2, email: 'u@example.test', role: 'STAFF', roles: ['STAFF'] } });
    mockUseAvailableAiModelsQuery.mockReturnValue({
      data: { enabled: true, defaultModelId: '', models: [] },
      isFetched: true,
    });
    const onOpenChange = vi.fn();
    const { result } = renderHook(() => useEndoShell(false, onOpenChange));

    act(() => result.current.handleOpenChange(true));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(result.current.toast?.type).toBe('warning');
  });

  it('does not throw when PlatformMountProvider is missing', () => {
    mockUseOptionalPlatformMount.mockReturnValue(null);
    const onOpenChange = vi.fn();

    expect(() => renderHook(() => useEndoShell(false, onOpenChange))).not.toThrow();
  });
});
