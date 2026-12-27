import type { ParsedInvoice } from '../../types/invoice';
import type { ErpAdapter, ErpSubmitResult } from './ErpAdapter';

/**
 * NetSuite's REST/SuiteTalk API requires OAuth1 request signing with a
 * consumer secret + token secret. That signing must never happen in the
 * browser (it would leak the secrets), so this adapter POSTs to a small
 * backend proxy you control, and the proxy does the signed NetSuite call.
 * See README.md for what that proxy endpoint should do.
 */
export interface NetSuiteConfig {
  /** URL of your own backend proxy, e.g. https://your-server/api/netsuite/vendor-bills */
  proxyUrl: string;
  /** NetSuite account id, forwarded to the proxy for multi-account setups. */
  accountId: string;
  /** Bearer token your proxy uses to authenticate this browser client (not NetSuite itself). */
  apiKey: string;
  /** Internal id of the vendor to bill against, if known ahead of time. */
  defaultVendorId?: string;
  /** Internal id of the subsidiary, for OneWorld accounts. */
  subsidiaryId?: string;
}

const CONFIG_STORAGE_KEY = 'invoice-ingest.netsuite-config';

export function loadNetSuiteConfig(): NetSuiteConfig | null {
  const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
  return raw ? (JSON.parse(raw) as NetSuiteConfig) : null;
}

export function saveNetSuiteConfig(config: NetSuiteConfig): void {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
}

export function clearNetSuiteConfig(): void {
  localStorage.removeItem(CONFIG_STORAGE_KEY);
}

function toVendorBillPayload(invoice: ParsedInvoice, fileName: string, config: NetSuiteConfig) {
  return {
    recordType: 'vendorBill',
    subsidiary: config.subsidiaryId,
    entity: config.defaultVendorId,
    tranId: invoice.invoiceNumber || undefined,
    tranDate: invoice.invoiceDate || undefined,
    dueDate: invoice.dueDate || undefined,
    currency: invoice.currency,
    memo: `Auto-ingested from ${fileName} (vendor: ${invoice.vendorName || 'unknown'})`,
    otherRefNum: invoice.poNumber || undefined,
    expenseAmount: invoice.total,
    item: invoice.lineItems.map((li) => ({
      description: li.description,
      quantity: li.quantity,
      rate: li.unitPrice,
      amount: li.amount,
    })),
  };
}

export class NetSuiteAdapter implements ErpAdapter {
  readonly name = 'NetSuite';
  private getConfig: () => NetSuiteConfig | null;

  constructor(getConfig: () => NetSuiteConfig | null = loadNetSuiteConfig) {
    this.getConfig = getConfig;
  }

  isConfigured(): boolean {
    const config = this.getConfig();
    return Boolean(config?.proxyUrl && config?.accountId && config?.apiKey);
  }

  async submitVendorBill(invoice: ParsedInvoice, fileName: string): Promise<ErpSubmitResult> {
    const config = this.getConfig();
    if (!config) {
      return { success: false, message: 'NetSuite is not configured yet. Add your proxy URL and API key in Settings.' };
    }

    try {
      const response = await fetch(config.proxyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
          'X-NetSuite-Account': config.accountId,
        },
        body: JSON.stringify(toVendorBillPayload(invoice, fileName, config)),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        return { success: false, message: `NetSuite proxy returned ${response.status}: ${body || response.statusText}` };
      }

      const data = await response.json().catch(() => ({}));
      return {
        success: true,
        externalDocId: data.internalId ?? data.id,
        message: `Vendor bill created${data.internalId ? ` (internal id ${data.internalId})` : ''}.`,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error contacting NetSuite proxy';
      return { success: false, message };
    }
  }
}
