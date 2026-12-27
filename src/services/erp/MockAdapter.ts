import type { ParsedInvoice } from '../../types/invoice';
import type { ErpAdapter, ErpSubmitResult } from './ErpAdapter';

/** Simulates ERP submission locally, useful for demos and before NetSuite is wired up. */
export class MockAdapter implements ErpAdapter {
  readonly name = 'Mock ERP (local demo)';

  isConfigured(): boolean {
    return true;
  }

  async submitVendorBill(invoice: ParsedInvoice, fileName: string): Promise<ErpSubmitResult> {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const fakeId = `MOCK-${Date.now().toString(36).toUpperCase()}`;
    console.info('[MockAdapter] Would submit vendor bill', { fileName, invoice, fakeId });
    return { success: true, externalDocId: fakeId, message: `Recorded locally as ${fakeId} (no live ERP connected).` };
  }
}
