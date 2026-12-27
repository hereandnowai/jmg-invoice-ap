import type { InvoiceRecord } from '../types/invoice';
import { CaptureUpload } from './CaptureUpload';
import { RiskDot, StatusBadge } from './StatusBadge';
import { formatMoney, formatDate, relativeTime } from '../utils/format';

interface DashboardProps {
  records: InvoiceRecord[];
  onFilesSelected: (files: File[]) => void;
  onOpen: (id: string) => void;
  busy: boolean;
}

interface Kpi {
  label: string;
  value: string;
  sub: string;
  tone: 'neutral' | 'review' | 'ready' | 'posted';
}

function buildKpis(records: InvoiceRecord[]): Kpi[] {
  const inQueue = records.filter((r) => r.status !== 'submitted');
  const needsReview = records.filter((r) => r.status === 'needs-review');
  const ready = records.filter((r) => r.status === 'ready');
  const posted = records.filter((r) => r.status === 'submitted');
  const currency = records[0]?.parsed.currency || 'USD';
  const openValue = inQueue.reduce((sum, r) => sum + (r.parsed.total || 0), 0);

  return [
    { label: 'Open in queue', value: String(inQueue.length), sub: `${formatMoney(openValue, currency)} pending`, tone: 'neutral' },
    { label: 'Needs review', value: String(needsReview.length), sub: 'Flagged by AI', tone: 'review' },
    { label: 'Ready to post', value: String(ready.length), sub: 'Cleared checks', tone: 'ready' },
    { label: 'Posted', value: String(posted.length), sub: 'Sent to ERP', tone: 'posted' },
  ];
}

export function Dashboard({ records, onFilesSelected, onOpen, busy }: DashboardProps) {
  const kpis = buildKpis(records);

  return (
    <div className="dashboard">
      <section className="kpi-row">
        {kpis.map((kpi) => (
          <article key={kpi.label} className={`kpi kpi--${kpi.tone}`}>
            <p className="eyebrow">{kpi.label}</p>
            <p className="kpi__value mono">{kpi.value}</p>
            <p className="kpi__sub">{kpi.sub}</p>
          </article>
        ))}
      </section>

      <CaptureUpload onFilesSelected={onFilesSelected} disabled={busy} />

      <section className="queue">
        <div className="queue__head">
          <h2 className="queue__title">Invoice queue</h2>
          <p className="eyebrow">{records.length} document{records.length === 1 ? '' : 's'}</p>
        </div>

        {records.length === 0 ? (
          <div className="queue__empty">
            <p className="queue__empty-title">No invoices yet</p>
            <p className="queue__empty-hint">
              Capture a photo, or drop a PDF or image above. The AI agent reads it and fills every field.
            </p>
          </div>
        ) : (
          <div className="queue__table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Vendor</th>
                  <th>Invoice&nbsp;#</th>
                  <th>Date</th>
                  <th className="num">Amount</th>
                  <th>Status</th>
                  <th>Risk</th>
                  <th>Extraction</th>
                  <th className="num">Added</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id} onClick={() => onOpen(r.id)} tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && onOpen(r.id)}>
                    <td>
                      <span className="cell-vendor">{r.parsed.vendorName || <em className="muted">Reading…</em>}</span>
                      <span className="cell-file">{r.fileName}</span>
                    </td>
                    <td className="mono">{r.parsed.invoiceNumber || '—'}</td>
                    <td className="mono">{formatDate(r.parsed.invoiceDate)}</td>
                    <td className="num mono strong">
                      {r.parsed.total ? formatMoney(r.parsed.total, r.parsed.currency) : '—'}
                    </td>
                    <td><StatusBadge status={r.status} /></td>
                    <td>{r.insights ? <RiskDot level={r.insights.riskLevel} /> : <span className="muted">—</span>}</td>
                    <td><ExtractionTag record={r} /></td>
                    <td className="num muted">{relativeTime(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function ExtractionTag({ record }: { record: InvoiceRecord }) {
  if (record.status === 'processing') {
    return <span className="xtag xtag--pending">{record.stage || 'Working…'}</span>;
  }
  const map: Record<string, { label: string; cls: string }> = {
    'ai-vision': { label: 'AI · vision', cls: 'ai' },
    'ai-text': { label: 'AI · text', cls: 'ai' },
    regex: { label: 'Fallback', cls: 'fallback' },
    pending: { label: '—', cls: 'fallback' },
  };
  const tag = map[record.extractionMethod] ?? map.pending;
  return <span className={`xtag xtag--${tag.cls}`}>{tag.label}</span>;
}
