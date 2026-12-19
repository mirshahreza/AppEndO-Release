import React from 'react';
import { UsersWorkspace } from './components/UsersWorkspace';
import type { UsersDirectMessageRenderer } from './types';

export const Users: React.FC<{ renderDirectMessage?: UsersDirectMessageRenderer }> = ({ renderDirectMessage }) => (
  <UsersWorkspace renderDirectMessage={renderDirectMessage} />
);
