# JMG · Accounts Payable — Invoice Processing

An enterprise invoice-processing workspace for **Jain Metal Group**. Capture a
supplier invoice (photo, PDF, scanned PDF, or image — JPG/PNG/WEBP/HEIC), let a
**local GenAI agent read and structure it**, review the result with AI assistance,
and post it to NetSuite as a vendor bill.

The AI runs entirely on your machine via **Ollama** (default model `gemma3:12b`),
so no invoice data ever leaves the network.

## Run it

```bash
npm install
npm run dev
```

### Enable the AI agent (Ollama)

The intelligent extraction is what makes this accurate across *any* invoice
layout. Set it up once:

```bash
# 1. Install Ollama (https://ollama.com), then pull a vision-capable model:
ollama pull gemma3:12b

# 2. Start Ollama allowing the browser app to reach it (CORS):
OLLAMA_ORIGINS='*' ollama serve
```

Then open **Settings** in the app, confirm the URL (`http://localhost:11434`) and
model (`gemma3:12b`), and click **Test connection**. The AI status chip in the top
bar turns green when it's ready.

> Without Ollama the app still runs, falling back to Tesseract OCR + regex — but
> that fallback is layout-fragile. The AI path is the accurate one.

## Why the AI agent, not regex

Different vendors lay invoices out completely differently — column orders, labels
(IGST vs VAT vs GST), "Bill to" vs supplier, tax-rate summary rows mixed into the
line-item table. No regex generalises across all of them. Instead:

- **Vision-first extraction** (`src/services/aiExtraction.ts`): the actual invoice
  **image** is sent to `gemma3:12b` via Ollama's multimodal API. The model reads
  the table the way a person does, so it maps columns correctly regardless of
  layout, and ignores document labels like "Original for Recipient".
- For digital (text-layer) PDFs, the embedded text is sent instead of an image.
- Ollama's **structured-output** mode constrains the model to a strict JSON schema,
  so the result is always well-formed and typed.

## AI features

1. **Intelligent extraction** — vendor, tax IDs, invoice/PO numbers, dates,
   line items, subtotal/tax/total — from any layout.
2. **AI reviewer** (`src/services/aiInsights.ts`) — a plain-language summary, a
   risk level, validation flags (math checks, missing fields), a **duplicate-risk**
   note, and **GL account coding** suggestions for the whole invoice and per line,
   tuned to a metals-manufacturing chart of accounts.
3. **Ask about this invoice** — free-form natural-language questions answered from
   the invoice's own data, locally.

Deterministic math checks (`localValidations`) always run alongside the model, so
totals are never silently wrong.

## Pipeline

Capture → preprocess (`src/services/fileProcessing.ts`: HEIC→JPEG, image
normalisation, PDF text-layer detection / page rasterisation) → **AI extraction**
→ **AI review + GL coding** → human review (`src/components/InvoiceDetail.tsx`) →
post to ERP (`src/services/erp/`).

## ERP submission

`ErpAdapter` is a swappable interface:

- `MockAdapter` — records to a local demo ledger, no setup. Default.
- `NetSuiteAdapter` — POSTs a vendor-bill payload to a backend proxy you control
  (configured in Settings). NetSuite's REST API needs OAuth1 request signing, which
  must happen server-side — the browser never holds NetSuite secrets. The proxy
  contract is documented in `src/services/erp/NetSuiteAdapter.ts`.

## Notes / limitations

- Camera capture uses `getUserMedia` (works on desktop webcams and mobile rear
  cameras) and requires HTTPS or localhost.
- Invoice queue is in-memory; only settings persist (`localStorage`).
- No auth/multi-user yet (`Vendors` and `Analytics` views are stubbed).
