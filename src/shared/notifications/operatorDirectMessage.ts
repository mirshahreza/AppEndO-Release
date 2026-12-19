/** Greenfield event type for operator-initiated one-way user notifications (MSGI / issue #323). */
export const OPERATOR_DIRECT_MESSAGE_EVENT_TYPE = 'operator.direct' as const;

export const OPERATOR_DIRECT_MESSAGE_TITLE_MAX = 200;
export const OPERATOR_DIRECT_MESSAGE_BODY_MAX = 4000;

export const OPERATOR_DIRECT_MESSAGE_CHANNELS = ['IN_APP', 'EMAIL'] as const;
export type OperatorDirectMessageChannel = (typeof OPERATOR_DIRECT_MESSAGE_CHANNELS)[number];