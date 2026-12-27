import { useEffect, useMemo, useState } from 'react';
import { Sidebar, type NavKey } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { Dashboard } from './components/Dashboard';
import { InvoiceDetail } from './components/InvoiceDetail';
import { Settings } from './components/Settings';
import { prepareInvoiceSource } from './services/fileProcessing';
import { ocrImages } from './services/ocr';
import { parseInvoiceText } from './services/invoiceParser';
import { extractInvoiceWithAi } from './services/aiExtraction';
import { askAboutInvoice, generateInsights, localValidations } from './services/aiInsights';
import {
  checkOllama,
  loadOllamaConfig,
  saveOllamaConfig,
  type OllamaConfig,
  type OllamaHealth,
} from './services/ollama';
import { MockAdapter } from './services/erp/MockAdapter';
import {
  NetSuiteAdapter,
  loadNetSuiteConfig,
  saveNetSuiteConfig,
  type NetSuiteConfig,
} from './services/erp/NetSuiteAdapter';
import { emptyParsedInvoice, type InvoiceRecord, type ParsedInvoice } from './types/invoice';
import './App.css';

const EMPTY_NETSUITE: NetSuiteConfig = { proxyUrl: '', accountId: '', apiKey: '' };
const mockAdapter = new MockAdapter();

function makeId(): string {
  return crypto.randomUUID();
}

function App() {
  const [records, setRecords] = useState<InvoiceRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nav, setNav] = useState<NavKey>('queue');
  const [submitting, setSubmitting] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [ollama, setOllama] = useState<OllamaConfig>(() => loadOllamaConfig());
  const [ollamaHealth, setOllamaHealth] = useState<OllamaHealth | null>(null);
  const [netsuite, setNetsuite] = useState<NetSuiteConfig>(() => loadNetSuiteConfig() ?? EMPTY_NETSUITE);
  const [useLiveErp, setUseLiveErp] = useState(false);

  const aiAvailable = !!ollamaHealth?.online && !!ollamaHealth?.hasModel;
  const selected = records.find((r) => r.id === selectedId) ?? null;
  const activeAdapter = useLiveErp ? new NetSuiteAdapter(() => netsuite) : mockAdapter;

  // Poll AI health on load and whenever config changes.
  useEffect(() => {
    let alive = true;
    checkOllama(ollama).then((h) => alive && setOllamaHealth(h));
    const timer = setInterval(() => checkOllama(ollama).then((h) => alive && setOllamaHealth(h)), 20000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [ollama]);

  function patch(id: string, next: Partial<InvoiceRecord>) {
    setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, ...next } : r)));
  }

  async function handleFiles(files: File[]) {
    for (const file of files) {
      const id = makeId();
      const placeholder: InvoiceRecord = {
        id,
        fileName: file.name,
        sourceKind: 'image',
        status: 'processing',
        extractionMethod: 'pending',
        stage: 'Preparing document…',
        createdAt: new Date().toISOString(),
        previewUrl: '',
        rawText: '',
        ocrConfidence: null,
        parsed: emptyParsedInvoice(),
        insights: null,
      };
      setRecords((prev) => [placeholder, ...prev]);
      setSelectedId(id);
      setNav('queue');
      void processFile(id, file);
    }
  }

  async function processFile(id: string, file: File) {
    try {
      patch(id, { stage: 'Preparing document…' });
      const prepared = await prepareInvoiceSource(file);
      patch(id, { previewUrl: prepared.previewUrl, sourceKind: prepared.sourceKind });

      // Gather text for fallback + digital PDFs.
      let rawText = prepared.embeddedText;
      let confidence: number | null = null;
      const hasImages = prepared.imagesForOcr.length > 0;

      // Fresh AI availability check so first upload doesn't depend on the poll.
      const health = ollamaHealth ?? (await checkOllama(ollama));
      if (!ollamaHealth) setOllamaHealth(health);
      const canUseAi = health.online && health.hasModel;

      let parsed: ParsedInvoice;
      let method: InvoiceRecord['extractionMethod'];

      if (canUseAi) {
        patch(id, { stage: hasImages ? 'AI reading the image…' : 'AI reading the document…' });
        const result = await extractInvoiceWithAi(ollama, {
          images: prepared.imagesForOcr,
          text: rawText,
        });
        parsed = result.parsed;
        method = result.method;
      } else {
        // Offline fallback: OCR the image then regex-parse.
        if (hasImages) {
          patch(id, { stage: 'Running OCR (AI offline)…' });
          const ocr = await ocrImages(prepared.imagesForOcr);
          rawText = ocr.text;
          confidence = ocr.confidence;
        }
        parsed = parseInvoiceText(rawText);
        method = 'regex';
      }

      patch(id, { parsed, rawText, ocrConfidence: confidence, extractionMethod: method, stage: 'Reviewing…' });

      // AI insights + GL coding (only when AI is up).
      let finalParsed = parsed;
      if (canUseAi) {
        try {
          const { insights, lineItemGlAccounts } = await generateInsights(ollama, parsed);
          finalParsed = mergeGlAccounts(parsed, lineItemGlAccounts);
          insights.validations = dedupeValidations([...localValidations(finalParsed), ...insights.validations]);
          patch(id, { parsed: finalParsed, insights });
        } catch (err) {
          console.warn('Insights failed', err);
        }
      }

      // Decide review vs ready.
      const blocking = localValidations(finalParsed).some((v) => v.severity === 'error');
      const needsReview = blocking || !finalParsed.total || !finalParsed.vendorName || !finalParsed.invoiceNumber;
      patch(id, { status: needsReview ? 'needs-review' : 'ready', stage: '' });
    } catch (err) {
      patch(id, { status: 'error', stage: '', error: err instanceof Error ? err.message : 'Failed to process invoice' });
    }
  }

  async function reExtract(id: string) {
    const record = records.find((r) => r.id === id);
    if (!record || !aiAvailable) return;
    patch(id, { status: 'processing', stage: 'AI re-reading…' });
    try {
      const result = await extractInvoiceWithAi(ollama, {
        images: record.previewUrl ? [record.previewUrl] : [],
        text: record.rawText,
      });
      const { insights, lineItemGlAccounts } = await generateInsights(ollama, result.parsed);
      const merged = mergeGlAccounts(result.parsed, lineItemGlAccounts);
      insights.validations = dedupeValidations([...localValidations(merged), ...insights.validations]);
      const blocking = insights.validations.some((v) => v.severity === 'error');
      patch(id, {
        parsed: merged,
        insights,
        extractionMethod: result.method,
        status: blocking ? 'needs-review' : 'ready',
        stage: '',
      });
    } catch (err) {
      patch(id, { status: 'error', stage: '', error: err instanceof Error ? err.message : 'Re-extraction failed' });
    }
  }

  async function handleSubmit() {
    if (!selected) return;
    setSubmitting(true);
    const result = await activeAdapter.submitVendorBill(selected.parsed, selected.fileName);
    patch(selected.id, {
      status: result.success ? 'submitted' : 'error',
      erpDocId: result.externalDocId,
      error: result.success ? undefined : result.message,
    });
    setSubmitting(false);
  }

  function handleDiscard() {
    if (!selected) return;
    setRecords((prev) => prev.filter((r) => r.id !== selected.id));
    setSelectedId(null);
  }

  const navCounts = useMemo<Record<NavKey, number | null>>(
    () => ({
      queue: records.filter((r) => r.status !== 'submitted').length,
      posted: records.filter((r) => r.status === 'submitted').length,
      vendors: null,
      analytics: null,
    }),
    [records],
  );

  const queueRecords = records.filter((r) => (nav === 'posted' ? r.status === 'submitted' : r.status !== 'submitted'));

  return (
    <div className="app-shell">
      <Sidebar active={nav} counts={navCounts} onNavigate={(k) => { setNav(k); setSelectedId(null); }} onOpenSettings={() => setShowSettings(true)} />

      <div className="app-main">
        <TopBar
          title={selected ? 'Invoice review' : nav === 'posted' ? 'Posted invoices' : 'Processing queue'}
          subtitle={selected ? selected.fileName : 'Capture, extract, and post supplier invoices to NetSuite'}
          aiHealth={ollamaHealth}
          aiModel={ollama.model}
          onOpenSettings={() => setShowSettings(true)}
        />

        <main className="app-content">
          {selected ? (
            <InvoiceDetail
              record={selected}
              aiAvailable={aiAvailable}
              submitting={submitting}
              onChange={(parsed) => patch(selected.id, { parsed })}
              onSubmit={handleSubmit}
              onDiscard={handleDiscard}
              onReExtract={() => reExtract(selected.id)}
              onBack={() => setSelectedId(null)}
              onAsk={(q) => askAboutInvoice(ollama, selected.parsed, q)}
            />
          ) : nav === 'vendors' || nav === 'analytics' ? (
            <ComingSoon nav={nav} />
          ) : (
            <Dashboard records={queueRecords} onFilesSelected={handleFiles} onOpen={setSelectedId} busy={false} />
          )}
        </main>
      </div>

      {showSettings && (
        <Settings
          ollama={ollama}
          ollamaHealth={ollamaHealth}
          netsuite={netsuite}
          useLiveErp={useLiveErp}
          onClose={() => setShowSettings(false)}
          onSave={({ ollama: nextAi, netsuite: nextErp, useLiveErp: nextLive }) => {
            saveOllamaConfig(nextAi);
            saveNetSuiteConfig(nextErp);
            setOllama(nextAi);
            setNetsuite(nextErp);
            setUseLiveErp(nextLive);
            setShowSettings(false);
            checkOllama(nextAi).then(setOllamaHealth);
          }}
        />
      )}
    </div>
  );
}

function ComingSoon({ nav }: { nav: NavKey }) {
  return (
    <div className="coming-soon">
      <p className="eyebrow">{nav === 'vendors' ? 'Vendors' : 'Analytics'}</p>
      <h2>Coming soon</h2>
      <p className="coming-soon__text">
        {nav === 'vendors'
          ? 'Vendor master, payment terms, and duplicate-detection history will live here.'
          : 'Spend by GL account, cycle time, and AI extraction accuracy trends will live here.'}
      </p>
    </div>
  );
}

function mergeGlAccounts(invoice: ParsedInvoice, glAccounts: string[]): ParsedInvoice {
  if (!glAccounts.length) return invoice;
  return {
    ...invoice,
    lineItems: invoice.lineItems.map((li, i) => ({ ...li, glAccount: li.glAccount || glAccounts[i] || '' })),
  };
}

function dedupeValidations<T extends { message: string }>(flags: T[]): T[] {
  const seen = new Set<string>();
  return flags.filter((f) => {
    const key = f.message.toLowerCase().trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export default App;
