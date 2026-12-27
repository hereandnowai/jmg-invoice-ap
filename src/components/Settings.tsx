import { useState } from 'react';
import type { NetSuiteConfig } from '../services/erp/NetSuiteAdapter';
import { checkOllama, type OllamaConfig, type OllamaHealth } from '../services/ollama';

interface SettingsProps {
  ollama: OllamaConfig;
  ollamaHealth: OllamaHealth | null;
  netsuite: NetSuiteConfig;
  useLiveErp: boolean;
  onSave: (next: { ollama: OllamaConfig; netsuite: NetSuiteConfig; useLiveErp: boolean }) => void;
  onClose: () => void;
}

export function Settings({ ollama, ollamaHealth, netsuite, useLiveErp, onSave, onClose }: SettingsProps) {
  const [ai, setAi] = useState(ollama);
  const [erp, setErp] = useState(netsuite);
  const [live, setLive] = useState(useLiveErp);
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<OllamaHealth | null>(ollamaHealth);

  async function testConnection() {
    setTesting(true);
    setHealth(await checkOllama(ai));
    setTesting(false);
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal__head">
          <h2>Settings</h2>
          <button type="button" className="ghost" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="modal__body">
          <section className="settings-group">
            <p className="eyebrow">AI engine · Ollama (local)</p>
            <p className="settings-group__hint">
              Extraction and review run entirely on your machine — no invoice leaves the network. Start Ollama with
              browser access enabled: <code>OLLAMA_ORIGINS='*' ollama serve</code>, then pull the model:
              <code>ollama pull gemma3:12b</code>.
            </p>
            <div className="settings-grid">
              <label className="field">
                <span className="field__label">Ollama URL</span>
                <input value={ai.baseUrl} onChange={(e) => setAi({ ...ai, baseUrl: e.target.value })} />
              </label>
              <label className="field">
                <span className="field__label">Model</span>
                <input value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value })} placeholder="gemma3:12b" />
              </label>
            </div>
            <div className="settings-test">
              <button type="button" className="secondary" onClick={testConnection} disabled={testing}>
                {testing ? 'Testing…' : 'Test connection'}
              </button>
              {health && (
                <span className={`health health--${health.online ? (health.hasModel ? 'ok' : 'warn') : 'bad'}`}>
                  {health.online
                    ? health.hasModel
                      ? `Connected · ${ai.model} available`
                      : `Connected, but ${ai.model} not pulled`
                    : `Offline · ${health.message}`}
                </span>
              )}
            </div>
          </section>

          <section className="settings-group">
            <p className="eyebrow">ERP · NetSuite</p>
            <p className="settings-group__hint">
              NetSuite requires OAuth1-signed requests handled by a backend proxy you control (secrets can't live in the
              browser). Point the app at that proxy, or leave live posting off to use the local demo ledger.
            </p>
            <label className="settings-toggle">
              <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
              <span>Post to live NetSuite proxy (off = record to local demo ledger)</span>
            </label>
            <div className="settings-grid">
              <label className="field field--wide">
                <span className="field__label">Proxy URL</span>
                <input value={erp.proxyUrl} placeholder="https://ap-proxy.jainmetalgroup.com/netsuite/vendor-bills"
                  onChange={(e) => setErp({ ...erp, proxyUrl: e.target.value })} />
              </label>
              <label className="field">
                <span className="field__label">NetSuite account ID</span>
                <input value={erp.accountId} onChange={(e) => setErp({ ...erp, accountId: e.target.value })} />
              </label>
              <label className="field">
                <span className="field__label">Proxy API key</span>
                <input type="password" value={erp.apiKey} onChange={(e) => setErp({ ...erp, apiKey: e.target.value })} />
              </label>
              <label className="field">
                <span className="field__label">Default vendor ID</span>
                <input value={erp.defaultVendorId ?? ''} onChange={(e) => setErp({ ...erp, defaultVendorId: e.target.value })} />
              </label>
              <label className="field">
                <span className="field__label">Subsidiary ID</span>
                <input value={erp.subsidiaryId ?? ''} onChange={(e) => setErp({ ...erp, subsidiaryId: e.target.value })} />
              </label>
            </div>
          </section>
        </div>

        <div className="modal__foot">
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button type="button" onClick={() => onSave({ ollama: ai, netsuite: erp, useLiveErp: live })}>Save settings</button>
        </div>
      </div>
    </div>
  );
}
