// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  buildUiContextChatSessionStorageKey,
  clearUiContextChatSessionStores,
} from '../uiContextChatSessionStore';

describe('clearUiContextChatSessionStores', () => {
  it('removes the chats of every user and leaves other settings', () => {
    window.localStorage.setItem(buildUiContextChatSessionStorageKey('orders', 7), '{}');
    window.localStorage.setItem(buildUiContextChatSessionStorageKey('orders', null), '{}');
    window.localStorage.setItem('appendo.color-mode', 'dark');
    clearUiContextChatSessionStores();
    expect(Object.keys(window.localStorage)).toEqual(['appendo.color-mode']);
    window.localStorage.clear();
  });
});
