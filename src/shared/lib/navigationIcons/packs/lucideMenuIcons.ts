import {
  Activity,
  Bell,
  CalendarClock,
  Code2,
  Component,
  Database,
  DatabaseZap,
  Footprints,
  History,
  Home,
  Inbox,
  ListTree,
  MessagesSquare,
  Package,
  Settings,
  Sparkles,
  Store,
  Terminal,
  TriangleAlert,
  Users,
  Workflow,
} from 'lucide-react';
import type { NavigationIconComponent } from '../types';

/**
 * Lucide icons of the built-in menus (`src/config/platform-registry`), shipped with the shell so the
 * first open draws them without loading the whole icon set. `platformMenuIcons.test.tsx` keeps the
 * list equal to the registry.
 */
export const LUCIDE_MENU_ICONS: Readonly<Record<string, NavigationIconComponent>> = {
  Activity,
  Bell,
  CalendarClock,
  Code2,
  Component,
  Database,
  DatabaseZap,
  Footprints,
  History,
  Home,
  Inbox,
  ListTree,
  MessagesSquare,
  Package,
  Settings,
  Sparkles,
  Store,
  Terminal,
  TriangleAlert,
  Users,
  Workflow,
};
