import { Check, ChevronDown, Circle, Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';

type AgentTodoListItem = {
  id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
};

type AgentTodoListWidgetProps = {
  todos: AgentTodoListItem[];
  className?: string;
};

const statusIcon = (status: AgentTodoListItem['status']) => {
  switch (status) {
    case 'completed':
      return <Check className="h-3 w-3 text-emerald-600" />;
    case 'in_progress':
      return <Loader2 className="h-3 w-3 animate-spin text-cyan-600" />;
    case 'cancelled':
      return <X className="h-3 w-3 text-slate-400" />;
    default:
      return <Circle className="h-3 w-3 text-slate-300" />;
  }
};

/** F.1 — live todo widget separate from tool-step log; shows progress only until the user opens it. */
export const AgentTodoListWidget = ({ todos, className }: AgentTodoListWidgetProps) => {
  const t = useCultureT();
  const [expanded, setExpanded] = useState(false);
  if (!todos.length) return null;
  const completedCount = todos.filter((todo) => todo.status === 'completed').length;

  return (
    <div
      className={cn('mb-1.5 rounded border border-slate-200 bg-white/80 px-2.5 py-2', className)}
      data-testid="agent-todo-list"
    >
      <button
        type="button"
        className="flex w-full cursor-pointer items-center gap-1.5 text-start text-[10px] font-semibold text-slate-500"
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
      >
        <span className="min-w-0 flex-1 truncate">{t('endo.taskBreakdown.title')}</span>
        <span dir="ltr">{completedCount}/{todos.length}</span>
        <ChevronDown className={cn('h-3 w-3 shrink-0 transition-transform', expanded && 'rotate-180')} aria-hidden />
      </button>
      {expanded ? (
        <ul className="mt-1 space-y-1">
          {todos.map((todo) => (
            <li key={todo.id} className="flex items-start gap-1.5 text-[10px] leading-relaxed">
              <span className="mt-0.5 shrink-0">{statusIcon(todo.status)}</span>
              <span
                className={cn(
                  'min-w-0 text-slate-700',
                  todo.status === 'completed' && 'text-slate-500 line-through',
                  todo.status === 'cancelled' && 'text-slate-500 line-through',
                )}
              >
                {todo.title}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};
