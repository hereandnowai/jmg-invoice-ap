import type { InvoiceRecord } from '../types/invoice';

const LABEL: Record<InvoiceRecord['status'], string> = {
  processing: 'Processing',
  'needs-review': 'Needs review',
  ready: 'Ready to post',
  submitted: 'Posted',
  error: 'Error',
};

export function StatusBadge({ status }: { status: InvoiceRecord['status'] }) {
  return <span className={`badge badge--${status}`}>{LABEL[status]}</span>;
}

export function RiskDot({ level }: { level: 'low' | 'medium' | 'high' }) {
  return (
    <span className={`risk risk--${level}`} title={`Risk: ${level}`}>
      <span className="risk__dot" />
      {level}
    </span>
  );
}
