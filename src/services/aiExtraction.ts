import { emptyParsedInvoice, type ExtractionMethod, type ParsedInvoice } from '../types/invoice';
import { ollamaChat, parseJsonLoose, type OllamaConfig } from './ollama';

const INVOICE_SCHEMA = {
  type: 'object',
  properties: {
    vendorName: { type: 'string' },
    vendorAddress: { type: 'string' },
    vendorTaxId: { type: 'string' },
    invoiceNumber: { type: 'string' },
    invoiceDate: { type: 'string' },
    dueDate: { type: 'string' },
    currency: { type: 'string' },
    poNumber: { type: 'string' },
    subtotal: { type: 'number' },
    tax: { type: 'number' },
    total: { type: 'number' },
    lineItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          description: { type: 'string' },
          quantity: { type: 'number' },
          unitPrice: { type: 'number' },
          amount: { type: 'number' },
        },
        required: ['description', 'quantity', 'unitPrice', 'amount'],
      },
    },
  },
  required: ['vendorName', 'invoiceNumber', 'total', 'currency', 'lineItems'],
} as const;

const SYSTEM_PROMPT = `You are a meticulous accounts-payable extraction agent. You read a single supplier invoice and return only its structured data.

Rules:
- Identify the SUPPLIER / SELLER (the party issuing the invoice and being paid) as vendorName — never the "Bill to" / buyer, and never document labels like "Original for Recipient", "Tax Invoice", or "Invoice".
- lineItems must be the actual goods/services rows from the invoice table only. Do NOT include tax-rate subtotal rows (e.g. "@12%", "@18%"), the TOTAL row, or shipping summary lines as products. Shipping/freight may be one line item if listed as a charge.
- Map each column correctly: quantity is the count, unitPrice is price per unit, amount is the line total. Do not confuse tax columns (IGST/CGST/CESS/VAT) with unit price.
- Dates must be normalized to YYYY-MM-DD.
- currency is the ISO code (e.g. USD, EUR, INR, GBP). Infer from currency symbols or country if not explicit.
- subtotal, tax, total are numbers with no currency symbols or thousands separators.
- If a field is genuinely absent, use "" for strings, 0 for numbers, [] for arrays. Never invent values.
Return a single JSON object matching the requested schema.`;

function coerceInvoice(raw: Partial<ParsedInvoice> & { lineItems?: unknown }): ParsedInvoice {
  const base = emptyParsedInvoice();
  const num = (v: unknown): number => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    const parsed = parseFloat(String(v ?? '').replace(/[^0-9.-]/g, ''));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v));

  const items = Array.isArray(raw.lineItems) ? raw.lineItems : [];
  return {
    ...base,
    vendorName: str(raw.vendorName),
    vendorAddress: str(raw.vendorAddress),
    vendorTaxId: str(raw.vendorTaxId),
    invoiceNumber: str(raw.invoiceNumber),
    invoiceDate: str(raw.invoiceDate),
    dueDate: str(raw.dueDate),
    currency: str(raw.currency) || 'USD',
    poNumber: str(raw.poNumber),
    subtotal: num(raw.subtotal),
    tax: num(raw.tax),
    total: num(raw.total),
    lineItems: items.map((item, index) => {
      const li = item as unknown as Record<string, unknown>;
      return {
        id: `li-${index}`,
        description: str(li.description),
        quantity: num(li.quantity),
        unitPrice: num(li.unitPrice),
        amount: num(li.amount),
      };
    }),
  };
}

export interface AiExtractionInput {
  /** Data URLs of invoice page images (for vision models). */
  images: string[];
  /** Embedded/OCR text, used when there are no usable images (digital PDFs). */
  text: string;
}

export interface AiExtractionResult {
  parsed: ParsedInvoice;
  method: ExtractionMethod;
}

/**
 * Extract structured invoice data with the local LLM. Prefers vision (send the
 * image straight to gemma3:12b) because OCR text is often garbled on scanned
 * invoices; falls back to sending OCR/embedded text when no image is available.
 */
export async function extractInvoiceWithAi(
  config: OllamaConfig,
  input: AiExtractionInput,
): Promise<AiExtractionResult> {
  const useVision = input.images.length > 0;

  const prompt = useVision
    ? 'Extract the structured data for this invoice from the attached image(s).'
    : `Extract the structured data for this invoice from the raw text below (it may be noisy OCR output — use judgement to reconstruct the correct fields):\n\n"""\n${input.text.slice(0, 12000)}\n"""`;

  const raw = await ollamaChat(config, {
    system: SYSTEM_PROMPT,
    prompt,
    images: useVision ? input.images : undefined,
    schema: INVOICE_SCHEMA,
  });

  const parsed = coerceInvoice(parseJsonLoose(raw));
  return { parsed, method: useVision ? 'ai-vision' : 'ai-text' };
}
