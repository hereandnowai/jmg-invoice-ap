import { emptyParsedInvoice, type InvoiceLineItem, type ParsedInvoice } from '../types/invoice';

const MONEY = String.raw`[$€£]?\s?[\d,]+\.\d{2}`;

function normalizeAmount(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const value = parseFloat(cleaned);
  return Number.isFinite(value) ? value : 0;
}

function matchFirst(text: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return '';
}

function detectCurrency(text: string): string {
  if (/€/.test(text)) return 'EUR';
  if (/£/.test(text)) return 'GBP';
  if (/\bINR\b|₹/.test(text)) return 'INR';
  return 'USD';
}

function parseLineItems(text: string): InvoiceLineItem[] {
  const lines = text.split('\n');
  const items: InvoiceLineItem[] = [];
  // Matches lines like: "Widget A  2  10.00  20.00"
  const lineItemPattern = new RegExp(
    String.raw`^(.{3,60}?)\s+(\d+(?:\.\d+)?)\s+(${MONEY})\s+(${MONEY})\s*$`,
  );

  lines.forEach((line, index) => {
    const match = line.trim().match(lineItemPattern);
    if (match) {
      items.push({
        id: `li-${index}`,
        description: match[1].trim(),
        quantity: parseFloat(match[2]),
        unitPrice: normalizeAmount(match[3]),
        amount: normalizeAmount(match[4]),
      });
    }
  });

  return items;
}

export function parseInvoiceText(text: string): ParsedInvoice {
  const parsed = emptyParsedInvoice();
  if (!text.trim()) return parsed;

  const normalized = text.replace(/\r/g, '');

  parsed.invoiceNumber = matchFirst(normalized, [
    /invoice\s*(?:#|number|no\.?)\s*[:\-]?\s*([A-Za-z0-9\-\/]+)/i,
    /inv\s*#\s*([A-Za-z0-9\-\/]+)/i,
  ]);

  parsed.poNumber = matchFirst(normalized, [
    /p\.?o\.?\s*(?:#|number|no\.?)\s*[:\-]?\s*([A-Za-z0-9\-\/]+)/i,
    /purchase\s*order\s*[:\-]?\s*([A-Za-z0-9\-\/]+)/i,
  ]);

  parsed.invoiceDate = matchFirst(normalized, [
    /invoice\s*date\s*[:\-]?\s*([\d]{1,4}[\/\-.][\d]{1,2}[\/\-.][\d]{1,4})/i,
    /\bdate\s*[:\-]?\s*([\d]{1,4}[\/\-.][\d]{1,2}[\/\-.][\d]{1,4})/i,
    /\b([A-Z][a-z]{2,8}\s+\d{1,2},?\s+\d{4})\b/,
  ]);

  parsed.dueDate = matchFirst(normalized, [
    /due\s*date\s*[:\-]?\s*([\d]{1,4}[\/\-.][\d]{1,2}[\/\-.][\d]{1,4})/i,
    /payment\s*due\s*[:\-]?\s*([\d]{1,4}[\/\-.][\d]{1,2}[\/\-.][\d]{1,4})/i,
  ]);

  const totalRaw = matchFirst(normalized, [
    new RegExp(String.raw`total\s*due\s*[:\-]?\s*(${MONEY})`, 'i'),
    new RegExp(String.raw`grand\s*total\s*[:\-]?\s*(${MONEY})`, 'i'),
    new RegExp(String.raw`\btotal\b\s*[:\-]?\s*(${MONEY})`, 'i'),
    new RegExp(String.raw`amount\s*due\s*[:\-]?\s*(${MONEY})`, 'i'),
  ]);
  parsed.total = normalizeAmount(totalRaw);

  const subtotalRaw = matchFirst(normalized, [
    new RegExp(String.raw`sub\s*-?\s*total\s*[:\-]?\s*(${MONEY})`, 'i'),
  ]);
  parsed.subtotal = normalizeAmount(subtotalRaw);

  const taxRaw = matchFirst(normalized, [
    new RegExp(String.raw`\b(?:tax|vat|gst)\b\s*[:\-]?\s*(${MONEY})`, 'i'),
  ]);
  parsed.tax = normalizeAmount(taxRaw);

  parsed.currency = detectCurrency(normalized);

  const firstNonEmptyLine = normalized
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 2 && !/invoice/i.test(l));
  parsed.vendorName = firstNonEmptyLine ?? '';

  parsed.lineItems = parseLineItems(normalized);

  if (!parsed.subtotal && parsed.lineItems.length) {
    parsed.subtotal = parsed.lineItems.reduce((sum, li) => sum + li.amount, 0);
  }
  if (!parsed.total && parsed.subtotal) {
    parsed.total = parsed.subtotal + parsed.tax;
  }

  return parsed;
}
