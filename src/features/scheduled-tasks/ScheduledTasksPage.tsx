import React from 'react';
import { Navigate } from 'react-router-dom';

/** Legacy route — schedules live on the Background Tasks hub (`/studio/jobs`). */
export const ScheduledTasksPage: React.FC = () => (
  <Navigate to="../jobs" replace />
);