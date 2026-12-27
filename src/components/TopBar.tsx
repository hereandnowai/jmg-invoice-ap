import type { OllamaHealth } from '../services/ollama';

interface TopBarProps {
  title: string;
  subtitle: string;
  aiHealth: OllamaHealth | null;
  aiModel: string;
  onOpenSettings: () => void;
  actions?: React.ReactNode;
}

function aiState(health: OllamaHealth | null): { dot: string; label: string } {
  if (!health) return { dot: 'checking', label: 'Checking AI…' };
  if (health.online && health.hasModel) return { dot: 'online', label: 'AI ready' };
  if (health.online && !health.hasModel) return { dot: 'warn', label: 'Model not pulled' };
  return { dot: 'offline', label: 'AI offline' };
}

export function TopBar({ title, subtitle, aiHealth, aiModel, onOpenSettings, actions }: TopBarProps) {
  const state = aiState(aiHealth);
  return (
    <header className="topbar">
      <div className="topbar__titles">
        <h1 className="topbar__title">{title}</h1>
        <p className="topbar__subtitle">{subtitle}</p>
      </div>
      <div className="topbar__right">
        {actions}
        <button type="button" className="ai-chip" onClick={onOpenSettings} title="AI engine settings">
          <span className={`ai-chip__dot ai-chip__dot--${state.dot}`} />
          <span className="ai-chip__text">
            <span className="ai-chip__label">{state.label}</span>
            <span className="ai-chip__model mono">{aiModel}</span>
          </span>
        </button>
      </div>
    </header>
  );
}
