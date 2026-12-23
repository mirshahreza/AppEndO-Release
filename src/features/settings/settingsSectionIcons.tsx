import React from 'react';
import { BookOpen, Bot, Database, Cpu, ArrowDownUp, Gauge, Key, KeyRound, Languages, Link2, LoaderCircle, MessageSquare, Network, PlugZap, Route, ScrollText, Send, Server, ShieldCheck, Smartphone, Sparkles, Tags, Terminal, Type, UserCircle, Users, Wrench } from 'lucide-react';
import { cn } from '../../lib/utils';
import { getSettingsSectionIconClass } from './settingsSectionSemantics';
import type { SectionId } from './types';

const SECTION_ICON_MAP: Record<SectionId, React.ComponentType<{ className?: string }>> = {
  'server-functions': Terminal,
  logs: ScrollText,
  auth: ShieldCheck,
  'jwt-secrets': Key,
  'identity-providers': KeyRound,
  cultures: Languages,
  'web-fonts': Type,
  feedback: MessageSquare,
  'route-loading': LoaderCircle,
  'studio-tools': Wrench,
  messaging: Send,
  pwa: Smartphone,
  cache: Database,
  performance: Gauge,
  'ai-models': Bot,
  'eua-assist': Sparkles,
  'mcp-servers': PlugZap,
  'api-catalog': Route,
  'api-my-connections': Link2,
  'platform-transfer': ArrowDownUp,
  'production-guide': BookOpen,
  'user-attributes': Users,
  'role-attributes': Tags,
  'session-context': Network,
  'profile-fields': UserCircle,
  'node-identity': Server,
  'node-runtime': Cpu,
};

type SettingsSectionIconProps = {
  sectionId: SectionId;
  className?: string;
};

export const SettingsSectionIcon: React.FC<SettingsSectionIconProps> = ({ sectionId, className }) => {
  const Icon = SECTION_ICON_MAP[sectionId];
  return (
    <Icon
      className={cn('w-4 h-4 shrink-0', getSettingsSectionIconClass(sectionId), className)}
      aria-hidden="true"
    />
  );
};
