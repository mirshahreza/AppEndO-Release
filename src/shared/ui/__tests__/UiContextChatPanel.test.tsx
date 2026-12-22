/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { UiContextChatPanel } from '../UiContextChatPanel';

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 1, email: 'demo@example.com', role: 'admin', roles: ['admin'] } }),
}));

vi.mock('../../../core/culture/CultureContext', () => ({
  useOptionalCultureT: () => (key: string) => key,
  useOptionalCulture: () => null,
}));

const MODELS = [{ id: 'demo-chat', name: 'Demo chat' }];

describe('UiContextChatPanel', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });
  it('sends a managed turn from the split console chrome', async () => {
    const onSend = vi.fn(async () => ({ text: 'pong' }));
    render(
      <div style={{ height: 400 }}>
        <UiContextChatPanel
          welcomeText="Hello console"
          placeholder="Ask…"
          promptAriaLabel="SQL prompt"
          models={MODELS}
          aiEnabled
          panelKey="sql-console.ai-panel"
          onSend={onSend}
        />
      </div>,
    );

    expect(screen.getByText('Hello console').closest('[data-chat-role="assistant"]')).toHaveClass('w-full');
    expect(screen.getByText('Hello console').closest('[data-chat-role="assistant"]')).not.toHaveClass('ml-auto');
    expect(screen.getByRole('button', { name: 'endo.panel.newChat' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'endo.panel.chatHistory' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('SQL prompt'), { target: { value: 'list tables' } });
    fireEvent.click(screen.getByRole('button', { name: 'aiChat.send' }));
    expect(onSend).toHaveBeenCalledWith(expect.objectContaining({
      prompt: 'list tables',
      modelId: 'demo-chat',
      agencyMode: 'ask',
    }));
    expect(await screen.findByText('pong')).toBeInTheDocument();
    expect(screen.getAllByText('list tables').some((node) => node.closest('[data-chat-role="user"]'))).toBe(true);
    expect(screen.getByText('pong').closest('[data-chat-role="assistant"]')).toHaveClass('w-full');
  });

  it('offers a second action on each suggested command with the question it answered', async () => {
    const onAction = vi.fn();
    render(
      <div style={{ height: 400 }}>
        <UiContextChatPanel
          placeholder="Ask…"
          promptAriaLabel="SQL prompt"
          models={MODELS}
          aiEnabled
          panelKey="sql-console.ai-panel"
          onSend={async () => ({ text: 'Here', commands: [{ id: 'c1', command: 'SELECT 1', language: 'sql', effect: 'read', status: 'pending' }] })}
          onRunCommand={async () => undefined}
          commandExtraAction={{ label: 'Approve', title: 'Save it', onAction }}
        />
      </div>,
    );
    fireEvent.change(screen.getByLabelText('SQL prompt'), { target: { value: 'how many?' } });
    fireEvent.click(screen.getByRole('button', { name: 'aiChat.send' }));
    fireEvent.click(await screen.findByRole('button', { name: /Approve/ }));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({
      prompt: 'how many?',
      command: expect.objectContaining({ command: 'SELECT 1' }),
    }));
  });

  it('restores the latest chat when the panel remounts', async () => {
    const onSend = vi.fn(async () => ({ text: 'saved reply' }));
    const { unmount } = render(
      <div style={{ height: 400 }}>
        <UiContextChatPanel
          welcomeText="Welcome"
          placeholder="Ask…"
          promptAriaLabel="SQL prompt"
          models={MODELS}
          aiEnabled
          panelKey="sql-console.ai-panel"
          sessionHistoryKey="sql-console:test-restore"
          onSend={onSend}
        />
      </div>,
    );

    fireEvent.change(screen.getByLabelText('SQL prompt'), { target: { value: 'remember this' } });
    fireEvent.click(screen.getByRole('button', { name: 'aiChat.send' }));
    expect(await screen.findByText('saved reply')).toBeInTheDocument();
    unmount();

    render(
      <div style={{ height: 400 }}>
        <UiContextChatPanel
          welcomeText="Welcome"
          placeholder="Ask…"
          promptAriaLabel="SQL prompt"
          models={MODELS}
          aiEnabled
          panelKey="sql-console.ai-panel"
          sessionHistoryKey="sql-console:test-restore"
          onSend={onSend}
        />
      </div>,
    );

    expect(screen.getAllByText('remember this').some((node) => node.closest('[data-chat-role="user"]'))).toBe(true);
    expect(screen.getByText('saved reply').closest('[data-chat-role="assistant"]')).toBeTruthy();
  });

  it('mounts fill placement with host-owned body, composer slots, and submit', () => {
    const onSubmitPrompt = vi.fn();
    render(
      <div style={{ height: 400 }}>
        <UiContextChatPanel
          placement="fill"
          placeholder="Ask AppEndO…"
          promptAriaLabel="Agent prompt"
          models={MODELS}
          modelId="demo-chat"
          onModelChange={() => undefined}
          aiEnabled
          showModelPicker={false}
          promptValue="patch the form"
          onPromptChange={() => undefined}
          bodySlot={<p>Host message list</p>}
          promptToolbarStart={<span>Ask mode</span>}
          promptComposerStart={<span>Page context</span>}
          onSubmitPrompt={onSubmitPrompt}
        />
      </div>,
    );

    expect(screen.getByText('Host message list')).toBeInTheDocument();
    expect(screen.getByText('Ask mode')).toBeInTheDocument();
    expect(screen.getByText('Page context')).toBeInTheDocument();
    expect(screen.queryByLabelText(/aiChat\.model/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'endo.panel.newChat' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'aiChat.send' }));
    expect(onSubmitPrompt).toHaveBeenCalledWith({ prompt: 'patch the form', modelId: 'demo-chat' });
  });

  it('keeps a host-owned composer open while a turn runs so the host can queue the next one', () => {
    const onSubmitPrompt = vi.fn();
    render(
      <UiContextChatPanel
        placement="fill"
        placeholder="Ask AppEndO…"
        promptAriaLabel="Agent prompt"
        models={MODELS}
        modelId="demo-chat"
        onModelChange={() => undefined}
        aiEnabled
        showModelPicker={false}
        sending
        promptValue="and the output?"
        onPromptChange={() => undefined}
        bodySlot={<p>Host message list</p>}
        onSubmitPrompt={onSubmitPrompt}
      />,
    );

    const prompt = screen.getByLabelText('Agent prompt');
    expect(prompt).toBeEnabled();
    fireEvent.keyDown(prompt, { key: 'Enter' });
    expect(onSubmitPrompt).toHaveBeenCalledWith({ prompt: 'and the output?', modelId: 'demo-chat' });
  });

  it('lets the host restrict agency and sends the selected mode with the turn', async () => {
    const onSend = vi.fn(async () => ({ text: 'ok' }));
    const onAgencyModeChange = vi.fn();
    render(
      <div style={{ height: 400 }}>
        <UiContextChatPanel
          welcomeText="Hello"
          placeholder="Ask…"
          promptAriaLabel="SQL prompt"
          models={MODELS}
          aiEnabled
          panelKey="sql-console.ai-panel"
          agencyModes={['ask', 'agentic']}
          agencyMode="ask"
          onAgencyModeChange={onAgencyModeChange}
          onSend={onSend}
        />
      </div>,
    );

    expect(screen.getByRole('radiogroup', { name: 'aiChat.agency.label' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'aiChat.agency.ask' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'aiChat.agency.agentic' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'aiChat.agency.readOnly' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'aiChat.agency.agentic' }));
    expect(onAgencyModeChange).toHaveBeenCalledWith('agentic');
  });

  it('places agency next to the model as a dropdown when the host asks', () => {
    const onAgencyModeChange = vi.fn();
    render(
      <div style={{ height: 400 }}>
        <UiContextChatPanel
          welcomeText="Hello"
          placeholder="Ask…"
          promptAriaLabel="SQL prompt"
          models={MODELS}
          aiEnabled
          panelKey="sql-console.ai-panel"
          agencyModes={['ask', 'read-only', 'agentic']}
          agencyMode="ask"
          agencyPickerVariant="dropdown"
          onAgencyModeChange={onAgencyModeChange}
          onSend={async () => ({ text: 'ok' })}
        />
      </div>,
    );

    expect(screen.queryByRole('radiogroup', { name: 'aiChat.agency.label' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'aiChat.agency.label: aiChat.agency.ask' })).toHaveClass('text-indigo-600');
    fireEvent.click(screen.getByRole('button', { name: 'aiChat.agency.label: aiChat.agency.ask' }));
    fireEvent.click(screen.getByRole('option', { name: 'aiChat.agency.readOnly' }));
    expect(onAgencyModeChange).toHaveBeenCalledWith('read-only');
  });

  it('hides the composer when showComposer is false', () => {
    render(
      <UiContextChatPanel
        placement="fill"
        placeholder="Ask…"
        promptAriaLabel="Agent prompt"
        models={MODELS}
        aiEnabled
        showComposer={false}
        bodySlot={<p>Host message list</p>}
        onSubmitPrompt={() => undefined}
      />,
    );

    expect(screen.getByText('Host message list')).toBeInTheDocument();
    expect(screen.queryByLabelText('Agent prompt')).not.toBeInTheDocument();
  });

  it('renders a full handler dump as a collapsed changed-line diff', async () => {
    const before = [
      'async function handler(): Promise<void> {',
      '  edgeRes.status(400).json({ error: "a" });',
      '}',
      '(async () => { await handler(); })();',
    ].join('\n');
    const after = [
      'async function handler(): Promise<void> {',
      '  const a = 1;',
      '  const b = 2;',
      '  const c = 3;',
      '  const d = 4;',
      '  const e = 5;',
      '  const f = 6;',
      '  edgeRes.json({ ok: true });',
      '}',
      '(async () => { await handler(); })();',
    ].join('\n');
    const onSend = vi.fn(async () => ({
      text: `Here is the patch.\n\n\`\`\`typescript\n${after}\n\`\`\``,
    }));

    render(
      <div style={{ height: 400 }}>
        <UiContextChatPanel
          welcomeText="Hello console"
          placeholder="Ask…"
          promptAriaLabel="SQL prompt"
          models={MODELS}
          aiEnabled
          panelKey="sql-console.ai-panel"
          codeDiffBaseline={before}
          onSend={onSend}
        />
      </div>,
    );

    fireEvent.change(screen.getByLabelText('SQL prompt'), { target: { value: 'fix it' } });
    fireEvent.click(screen.getByRole('button', { name: 'aiChat.send' }));

    expect(await screen.findByText('Diff')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Show \d+ more lines/ })).toBeInTheDocument();
    expect(screen.queryByText('async function handler(): Promise<void> {')).not.toBeInTheDocument();
  });
});
