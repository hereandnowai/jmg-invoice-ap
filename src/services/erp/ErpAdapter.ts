import type { ParsedInvoice } from '../../types/invoice';

export interface ErpSubmitResult {
  success: boolean;
  externalDocId?: string;
  message: string;
}

export interface ErpAdapter {
  readonly name: string;
  isConfigured(): boolean;
  submitVendorBill(invoice: ParsedInvoice, fileName: string): Promise<ErpSubmitResult>;
}
