import React from 'react';
import {
    sanitizeUserMessageForUi
} from '../../shared/api/contracts/ai/agentMessageAttachments';
import type { ChatMessage } from './endoPanelTypes';

export const withQueuedMessageTail = (
  userMessageIndex: number,
  updateTurn: (turnMessages: ChatMessage[]) => ChatMessage[],
) => (current: ChatMessage[]): ChatMessage[] => {
  let turnEnd = userMessageIndex + 1;
  if (current[turnEnd]?.role === 'assistant') {
    turnEnd += 1;
  }
  const turnSlice = current.slice(0, turnEnd);
  const tail = current.slice(turnEnd);
  return [...updateTurn(turnSlice), ...tail];
};

export const updateTurnAssistantMessage = (
  prefix: ChatMessage[],
  update: (last: ChatMessage) => ChatMessage,
): ChatMessage[] => {
  const last = prefix[prefix.length - 1];
  if (!last || last.role !== 'assistant') return prefix;
  return [...prefix.slice(0, -1), update(last)];
};

export const commitTurnMessages = (
  current: ChatMessage[],
  userMessageIndex: number,
  finalPrefix: ChatMessage[],
): ChatMessage[] => {
  let tailStart = userMessageIndex + 1;
  if (current[tailStart]?.role === 'assistant') {
    tailStart += 1;
  }
  return [...finalPrefix, ...current.slice(tailStart)];
};

export const pinUserTurnSnapshot = (
  messages: ChatMessage[],
  userMessageIndex: number,
  snapshot: ChatMessage,
): ChatMessage[] => {
  const pinnedUserMessage = sanitizeUserMessageForUi({
    role: 'user',
    content: snapshot.content,
    attachments: snapshot.attachments,
  });

  return messages.map((message, index) => (
    index === userMessageIndex
      ? pinnedUserMessage
      : message
  ));
};

export const updatePinnedTurnMessages = (
  userMessageIndex: number,
  userTurnSnapshot: ChatMessage,
  updateTurn: (turnMessages: ChatMessage[]) => ChatMessage[],
) => (current: ChatMessage[]): ChatMessage[] => (
  pinUserTurnSnapshot(
    withQueuedMessageTail(userMessageIndex, updateTurn)(current),
    userMessageIndex,
    userTurnSnapshot,
  )
);

export const commitPinnedTurnMessages = (
  userMessageIndex: number,
  userTurnSnapshot: ChatMessage,
  finalPrefix: ChatMessage[],
) => (current: ChatMessage[]): ChatMessage[] => (
  pinUserTurnSnapshot(
    commitTurnMessages(current, userMessageIndex, finalPrefix),
    userMessageIndex,
    userTurnSnapshot,
  )
);

/**
 * Stream-time updates must keep the exact frozen user snapshot reference.
 * Re-sanitizing/cloning on every agent event re-copies huge previewUrl strings and
 * was the window where the user bubble flickered to raw attachment markdown.
 */
export const applyPinnedTurnUpdate = (
  messagesRef: React.MutableRefObject<ChatMessage[]>,
  setMessagesFn: React.Dispatch<React.SetStateAction<ChatMessage[]>>,
  userMessageIndex: number,
  userTurnSnapshot: ChatMessage,
  updateTurn: (turnMessages: ChatMessage[]) => ChatMessage[],
) => {
  const updated = withQueuedMessageTail(userMessageIndex, updateTurn)(messagesRef.current);
  const next = updated.map((message, index) => (
    index === userMessageIndex ? userTurnSnapshot : message
  ));
  messagesRef.current = next;
  setMessagesFn(next);
};

export const commitPinnedTurnToRef = (
  messagesRef: React.MutableRefObject<ChatMessage[]>,
  setMessagesFn: React.Dispatch<React.SetStateAction<ChatMessage[]>>,
  userMessageIndex: number,
  userTurnSnapshot: ChatMessage,
  finalPrefix: ChatMessage[],
) => {
  const committed = commitTurnMessages(messagesRef.current, userMessageIndex, finalPrefix);
  const next = committed.map((message, index) => (
    index === userMessageIndex ? userTurnSnapshot : message
  ));
  messagesRef.current = next;
  setMessagesFn(next);
  return next;
};
