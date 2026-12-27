export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  /** AI-suggested GL account / expense category for this line. */
  glAccount?: string;
}

export interface ParsedInvoice {
  vendorName: string;
  vendorAddress: string;
  vendorTaxId: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  currency: string;
  subtotal: number;
  tax: number;
  total: number;
  poNumber: string;
  lineItems: InvoiceLineItem[];
}

export type SourceKind = 'image' | 'pdf-text' | 'pdf-scanned';

export type ExtractionMethod = 'ai-vision' | 'ai-text' | 'regex' | 'pending';

export type RiskLevel = 'low' | 'medium' | 'high';

export interface ValidationFlag {
  severity: 'info' | 'warning' | 'error';
  message: string;
}

export interface AiInsights {
  summary: string;
  riskLevel: RiskLevel;
  glAccountOverall: string;
  validations: ValidationFlag[];
  duplicateRisk: string;
  confidence: number;
}

export interface InvoiceRecord {
  id: string;
  fileName: string;
  sourceKind: SourceKind;
  status: 'processing' | 'needs-review' | 'ready' | 'submitted' | 'error';
  extractionMethod: ExtractionMethod;
  stage: string;
  createdAt: string;
  previewUrl: string;
  rawText: string;
  ocrConfidence: number | null;
  parsed: ParsedInvoice;
  insights: AiInsights | null;
  erpDocId?: string;
  error?: string;
}

export function emptyParsedInvoice(): ParsedInvoice {
  return {
    vendorName: '',
    vendorAddress: '',
    vendorTaxId: '',
    invoiceNumber: '',
    invoiceDate: '',
    dueDate: '',
    currency: 'USD',
    subtotal: 0,
    tax: 0,
    total: 0,
    poNumber: '',
    lineItems: [],
  };
}
