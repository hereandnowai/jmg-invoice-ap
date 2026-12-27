export type NavKey = 'queue' | 'posted' | 'vendors' | 'analytics';

interface SidebarProps {
  active: NavKey;
  counts: Record<NavKey, number | null>;
  onNavigate: (key: NavKey) => void;
  onOpenSettings: () => void;
}

const NAV: Array<{ key: NavKey; label: string; hint: string }> = [
  { key: 'queue', label: 'Processing queue', hint: 'Capture & review' },
  { key: 'posted', label: 'Posted', hint: 'Sent to ERP' },
  { key: 'vendors', label: 'Vendors', hint: 'Suppliers' },
  { key: 'analytics', label: 'Analytics', hint: 'Spend insights' },
];

export function Sidebar({ active, counts, onNavigate, onOpenSettings }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <div className="sidebar__mark" aria-hidden="true">
          JMG
        </div>
        <div className="sidebar__brand-text">
          <span className="sidebar__company">Jain Metal Group</span>
          <span className="sidebar__product">Accounts Payable</span>
        </div>
      </div>

      <nav className="sidebar__nav">
        <p className="eyebrow sidebar__nav-label">Workspace</p>
        {NAV.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`nav-item ${active === item.key ? 'nav-item--active' : ''}`}
            onClick={() => onNavigate(item.key)}
          >
            <span className="nav-item__label">{item.label}</span>
            {counts[item.key] != null && <span className="nav-item__count mono">{counts[item.key]}</span>}
          </button>
        ))}
      </nav>

      <div className="sidebar__footer">
        <button type="button" className="nav-item" onClick={onOpenSettings}>
          <span className="nav-item__label">Settings</span>
        </button>
        <p className="sidebar__note">
          AI extraction runs locally on <span className="mono">Ollama</span>. No invoice data leaves this machine.
        </p>
      </div>
    </aside>
  );
}
