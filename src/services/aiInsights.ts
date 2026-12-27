import type { AiInsights, ParsedInvoice, RiskLevel, ValidationFlag } from '../types/invoice';
import { ollamaChat, parseJsonLoose, type OllamaConfig } from './ollama';
import { formatMoney } from '../utils/format';

const INSIGHTS_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
    glAccountOverall: { type: 'string' },
    duplicateRisk: { type: 'string' },
    validations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['info', 'warning', 'error'] },
          message: { type: 'string' },
        },
        required: ['severity', 'message'],
      },
    },
    lineItemGlAccounts: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['summary', 'riskLevel', 'glAccountOverall', 'validations'],
} as const;

interface RawInsights {
  summary: string;
  riskLevel: RiskLevel;
  glAccountOverall: string;
  duplicateRisk?: string;
  validations: ValidationFlag[];
  lineItemGlAccounts?: string[];
}

const SYSTEM_PROMPT = `You are a senior accounts-payable controller at Jain Metal Group reviewing a supplier invoice before it is posted to the ERP. Jain Metal Group is a metals recycling and manufacturing company, so typical spend is raw materials/scrap metal, freight, plant consumables, equipment, and services.

Analyse the extracted invoice data and produce a concise reviewer's assessment:
- summary: one or two plain sentences an AP clerk can read at a glance (who, what, how much, anything notable).
- riskLevel: low / medium / high, based on data completeness, math consistency, and unusual values.
- validations: specific checks. Flag when subtotal + tax does not equal total, when a required field (PO, invoice number, date) is missing, when line amounts don't sum to the subtotal, or when values look implausible. Use severity error for things that should block posting, warning for things to double-check, info for FYI.
- glAccountOverall: the single most likely GL account / expense category for the whole invoice, from a standard manufacturing chart of accounts.
- lineItemGlAccounts: one suggested GL account per line item, in the SAME ORDER as the line items given. If unsure, use "Uncategorised".
- duplicateRisk: a short note on whether this looks like a possible duplicate submission (based on invoice number + vendor + amount patterns) and what to check.
Be specific and terse. Return one JSON object matching the schema.`;

function buildInvoiceDigest(invoice: ParsedInvoice): string {
  const lines = invoice.lineItems
    .map(
      (li, i) =>
        `  ${i + 1}. ${li.description} | qty ${li.quantity} | unit ${li.unitPrice} | amount ${li.amount}`,
    )
    .join('\n');
  return [
    `Vendor: ${invoice.vendorName || '(missing)'}`,
    `Vendor tax id: ${invoice.vendorTaxId || '(none)'}`,
    `Invoice #: ${invoice.invoiceNumber || '(missing)'}`,
    `PO #: ${invoice.poNumber || '(none)'}`,
    `Invoice date: ${invoice.invoiceDate || '(missing)'}`,
    `Due date: ${invoice.dueDate || '(none)'}`,
    `Currency: ${invoice.currency}`,
    `Subtotal: ${invoice.subtotal}`,
    `Tax: ${invoice.tax}`,
    `Total: ${invoice.total}`,
    `Line items:\n${lines || '  (none)'}`,
  ].join('\n');
}

export async function generateInsights(
  config: OllamaConfig,
  invoice: ParsedInvoice,
): Promise<{ insights: AiInsights; lineItemGlAccounts: string[] }> {
  const raw = await ollamaChat(config, {
    system: SYSTEM_PROMPT,
    prompt: `Review this extracted invoice:\n\n${buildInvoiceDigest(invoice)}`,
    schema: INSIGHTS_SCHEMA,
  });

  const parsed = parseJsonLoose<RawInsights>(raw);
  const insights: AiInsights = {
    summary: parsed.summary ?? '',
    riskLevel: parsed.riskLevel ?? 'medium',
    glAccountOverall: parsed.glAccountOverall ?? 'Uncategorised',
    duplicateRisk: parsed.duplicateRisk ?? '',
    validations: Array.isArray(parsed.validations) ? parsed.validations : [],
    confidence: 0,
  };
  return { insights, lineItemGlAccounts: parsed.lineItemGlAccounts ?? [] };
}

/** Deterministic local checks, merged with the model's so math is never wrong. */
export function localValidations(invoice: ParsedInvoice): ValidationFlag[] {
  const flags: ValidationFlag[] = [];
  const round = (n: number) => Math.round(n * 100) / 100;

  if (!invoice.vendorName) flags.push({ severity: 'error', message: 'Vendor name is missing.' });
  if (!invoice.invoiceNumber) flags.push({ severity: 'error', message: 'Invoice number is missing.' });
  if (!invoice.invoiceDate) flags.push({ severity: 'warning', message: 'Invoice date is missing.' });
  if (!invoice.poNumber) flags.push({ severity: 'info', message: 'No PO number — may require manual matching.' });

  if (invoice.subtotal && invoice.total) {
    const expected = round(invoice.subtotal + invoice.tax);
    if (Math.abs(expected - round(invoice.total)) > 0.02) {
      flags.push({
        severity: 'warning',
        message: `Subtotal + tax (${formatMoney(expected, invoice.currency)}) does not match total (${formatMoney(invoice.total, invoice.currency)}).`,
      });
    }
  }

  if (invoice.lineItems.length && invoice.subtotal) {
    const sum = round(invoice.lineItems.reduce((acc, li) => acc + li.amount, 0));
    if (Math.abs(sum - round(invoice.subtotal)) > 0.02) {
      flags.push({
        severity: 'info',
        message: `Line items sum to ${formatMoney(sum, invoice.currency)}, subtotal reads ${formatMoney(invoice.subtotal, invoice.currency)}.`,
      });
    }
  }

  return flags;
}

const ASK_SYSTEM = `You are an accounts-payable assistant for Jain Metal Group. Answer questions about the specific invoice provided, using only its data. If the answer is not in the invoice, say so plainly. Be brief.`;

export async function askAboutInvoice(
  config: OllamaConfig,
  invoice: ParsedInvoice,
  question: string,
): Promise<string> {
  return ollamaChat(config, {
    system: ASK_SYSTEM,
    temperature: 0.2,
    prompt: `Invoice data:\n${buildInvoiceDigest(invoice)}\n\nQuestion: ${question}`,
  });
}
