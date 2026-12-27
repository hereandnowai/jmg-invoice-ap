import { useState } from 'react';
import type { InvoiceLineItem, InvoiceRecord, ParsedInvoice } from '../types/invoice';
import { RiskDot, StatusBadge } from './StatusBadge';
import { formatMoney } from '../utils/format';

interface InvoiceDetailProps {
  record: InvoiceRecord;
  aiAvailable: boolean;
  submitting: boolean;
  onChange: (parsed: ParsedInvoice) => void;
  onSubmit: () => void;
  onDiscard: () => void;
  onReExtract: () => void;
  onBack: () => void;
  onAsk: (question: string) => Promise<string>;
}

const STAMP_TEXT: Record<InvoiceRecord['status'], string> = {
  processing: 'Reading',
  'needs-review': 'Review',
  ready: 'Ready',
  submitted: 'Posted',
  error: 'Error',
};

function updateLine(items: InvoiceLineItem[], id: string, field: keyof InvoiceLineItem, value: string): InvoiceLineItem[] {
  return items.map((li) => {
    if (li.id !== id) return li;
    if (field === 'description' || field === 'glAccount') return { ...li, [field]: value };
    return { ...li, [field]: parseFloat(value) || 0 };
  });
}

export function InvoiceDetail(props: InvoiceDetailProps) {
  const { record, aiAvailable, submitting, onChange, onSubmit, onDiscard, onReExtract, onBack, onAsk } = props;
  const p = record.parsed;

  function set<K extends keyof ParsedInvoice>(key: K, value: ParsedInvoice[K]) {
    onChange({ ...p, [key]: value });
  }

  return (
    <div className="detail">
      <div className="detail__bar">
        <button type="button" className="ghost" onClick={onBack}>← Queue</button>
        <div className="detail__bar-status">
          <StatusBadge status={record.status} />
          {record.insights && <RiskDot level={record.insights.riskLevel} />}
        </div>
        <div className="detail__bar-actions">
          <button type="button" className="secondary" onClick={onReExtract} disabled={!aiAvailable || record.status === 'processing'}>
            Re-run AI
          </button>
          <button type="button" className="secondary" onClick={onDiscard} disabled={submitting}>Discard</button>
          <button type="button" onClick={onSubmit} disabled={submitting || record.status === 'submitted'}>
            {submitting ? 'Posting…' : record.status === 'submitted' ? 'Posted' : 'Post to ERP'}
          </button>
        </div>
      </div>

      <div className="detail__grid">
        {/* Document viewer with stamp */}
        <section className="viewer">
          <div className="viewer__frame">
            {record.previewUrl ? (
              <img src={record.previewUrl} alt={record.fileName} className="viewer__img" />
            ) : (
              <div className="viewer__placeholder">Rendering document…</div>
            )}
            <span className={`stamp stamp--${record.status}`}>{STAMP_TEXT[record.status]}</span>
          </div>
          <div className="viewer__meta">
            <span className="mono">{record.fileName}</span>
            {record.ocrConfidence !== null && <span className="muted">OCR {record.ocrConfidence.toFixed(0)}%</span>}
          </div>
        </section>

        {/* Right rail */}
        <div className="detail__rail">
          {record.status === 'error' && <div className="notice notice--error">{record.error}</div>}

          <InsightsPanel record={record} aiAvailable={aiAvailable} />

          <section className="panel">
            <div className="panel__head">
              <h3 className="panel__title">Extracted fields</h3>
              <span className="eyebrow">Editable</span>
            </div>
            <div className="fields">
              <label className="field field--wide">
                <span className="field__label">Vendor (supplier)</span>
                <input value={p.vendorName} onChange={(e) => set('vendorName', e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">Vendor tax ID</span>
                <input value={p.vendorTaxId} onChange={(e) => set('vendorTaxId', e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">Currency</span>
                <input value={p.currency} onChange={(e) => set('currency', e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">Invoice #</span>
                <input value={p.invoiceNumber} onChange={(e) => set('invoiceNumber', e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">PO #</span>
                <input value={p.poNumber} onChange={(e) => set('poNumber', e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">Invoice date</span>
                <input value={p.invoiceDate} onChange={(e) => set('invoiceDate', e.target.value)} placeholder="YYYY-MM-DD" />
              </label>
              <label className="field">
                <span className="field__label">Due date</span>
                <input value={p.dueDate} onChange={(e) => set('dueDate', e.target.value)} placeholder="YYYY-MM-DD" />
              </label>
            </div>
          </section>

          <section className="panel">
            <div className="panel__head">
              <h3 className="panel__title">Line items</h3>
              <span className="eyebrow">{p.lineItems.length} rows · GL suggested by AI</span>
            </div>
            <div className="lines-wrap">
              <table className="lines">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>GL account</th>
                    <th className="num">Qty</th>
                    <th className="num">Unit</th>
                    <th className="num">Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {p.lineItems.map((li) => (
                    <tr key={li.id}>
                      <td><input value={li.description} onChange={(e) => set('lineItems', updateLine(p.lineItems, li.id, 'description', e.target.value))} /></td>
                      <td><input className="gl-input" value={li.glAccount ?? ''} placeholder="—" onChange={(e) => set('lineItems', updateLine(p.lineItems, li.id, 'glAccount', e.target.value))} /></td>
                      <td className="num"><input className="num-input mono" type="number" value={li.quantity} onChange={(e) => set('lineItems', updateLine(p.lineItems, li.id, 'quantity', e.target.value))} /></td>
                      <td className="num"><input className="num-input mono" type="number" value={li.unitPrice} onChange={(e) => set('lineItems', updateLine(p.lineItems, li.id, 'unitPrice', e.target.value))} /></td>
                      <td className="num"><input className="num-input mono" type="number" value={li.amount} onChange={(e) => set('lineItems', updateLine(p.lineItems, li.id, 'amount', e.target.value))} /></td>
                      <td><button type="button" className="ghost row-x" aria-label="Remove line" onClick={() => set('lineItems', p.lineItems.filter((x) => x.id !== li.id))}>✕</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" className="link" onClick={() => set('lineItems', [...p.lineItems, { id: `li-${Date.now()}`, description: '', quantity: 1, unitPrice: 0, amount: 0 }])}>
              + Add line
            </button>

            <div className="totals">
              <div className="totals__row"><span>Subtotal</span><input className="num-input mono" type="number" value={p.subtotal} onChange={(e) => set('subtotal', parseFloat(e.target.value) || 0)} /></div>
              <div className="totals__row"><span>Tax</span><input className="num-input mono" type="number" value={p.tax} onChange={(e) => set('tax', parseFloat(e.target.value) || 0)} /></div>
              <div className="totals__row totals__row--grand"><span>Total</span><input className="num-input mono" type="number" value={p.total} onChange={(e) => set('total', parseFloat(e.target.value) || 0)} /></div>
            </div>
          </section>

          <AskPanel onAsk={onAsk} aiAvailable={aiAvailable} />
        </div>
      </div>
    </div>
  );
}

function InsightsPanel({ record, aiAvailable }: { record: InvoiceRecord; aiAvailable: boolean }) {
  const insights = record.insights;

  if (record.status === 'processing') {
    return (
      <section className="panel panel--insights">
        <div className="panel__head"><h3 className="panel__title">AI review</h3><span className="eyebrow">Working</span></div>
        <p className="insights__working">{record.stage || 'Analysing document…'}</p>
      </section>
    );
  }

  if (!insights) {
    return (
      <section className="panel panel--insights">
        <div className="panel__head"><h3 className="panel__title">AI review</h3></div>
        <p className="muted">
          {aiAvailable ? 'No AI assessment yet. Use “Re-run AI”.' : 'AI engine offline — connect Ollama in Settings to enable the reviewer.'}
        </p>
      </section>
    );
  }

  return (
    <section className="panel panel--insights">
      <div className="panel__head">
        <h3 className="panel__title">AI review</h3>
        <RiskDot level={insights.riskLevel} />
      </div>
      <p className="insights__summary">{insights.summary}</p>

      {insights.validations.length > 0 && (
        <ul className="checks">
          {insights.validations.map((v, i) => (
            <li key={i} className={`check check--${v.severity}`}>
              <span className="check__mark" aria-hidden="true" />
              <span>{v.message}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="insights__meta">
        <div>
          <span className="eyebrow">Suggested GL</span>
          <span className="insights__gl">{insights.glAccountOverall || 'Uncategorised'}</span>
        </div>
        {insights.duplicateRisk && (
          <div>
            <span className="eyebrow">Duplicate check</span>
            <span className="insights__dup">{insights.duplicateRisk}</span>
          </div>
        )}
      </div>
    </section>
  );
}

function AskPanel({ onAsk, aiAvailable }: { onAsk: (q: string) => Promise<string>; aiAvailable: boolean }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!question.trim() || busy) return;
    setBusy(true);
    setAnswer('');
    try {
      setAnswer(await onAsk(question.trim()));
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : 'Could not reach the AI engine.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel panel--ask">
      <div className="panel__head"><h3 className="panel__title">Ask about this invoice</h3><span className="eyebrow">Local AI</span></div>
      <div className="ask">
        <input
          value={question}
          disabled={!aiAvailable}
          placeholder={aiAvailable ? 'e.g. Is there any freight charge? Which cost centre?' : 'Connect Ollama to ask'}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <button type="button" onClick={submit} disabled={!aiAvailable || busy || !question.trim()}>
          {busy ? '…' : 'Ask'}
        </button>
      </div>
      {answer && <p className="ask__answer">{answer}</p>}
    </section>
  );
}

// Keep formatMoney referenced for potential totals display consumers.
void formatMoney;
