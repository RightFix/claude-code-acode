import type { InstallPhase } from '../installer';

export type InstallMode = 'install' | 'update' | 'uninstall';

export interface PageLike {
  body?: HTMLElement;
  show(): unknown;
  hide(): unknown;
  setTitle?: (title: string) => void;
}

export interface ActionStackLike {
  push(action: { id: string; action: () => void }): void;
  remove(id: string): boolean;
}

export interface InstallPageCallbacks {
  onCancel: () => void | Promise<void>;
  onClose: () => void;
  onLaunch: () => void | Promise<void>;
  onRetry: () => void | Promise<void>;
  onBack?: () => void | Promise<void>;
}

const PHASE_LABELS: Record<InstallPhase, string> = {
  preparing: 'Preparing…',
  'installing-deps': 'Downloading Claude Code…',
  'installing-claude': 'Installing Claude Code with the official installer…',
  verifying: 'Verifying…',
  uninstalling: 'Uninstalling…',
  done: 'Complete',
  error: 'Failed',
  cancelled: 'Cancelled',
};

const PAGE_ID = 'com.rightfix.claudecode.installer';

export class InstallPageUI {
  private root: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private detailEl: HTMLElement | null = null;
  private trackEl: HTMLElement | null = null;
  private fillEl: HTMLElement | null = null;
  private statsEl: HTMLElement | null = null;
  private logEl: HTMLElement | null = null;
  private cancelBtn: HTMLButtonElement | null = null;
  private launchBtn: HTMLButtonElement | null = null;
  private retryBtn: HTMLButtonElement | null = null;
  private closeBtn: HTMLButtonElement | null = null;
  private logs: string[] = [];
  private actionPushed = false;
  private running = false;

  constructor(
    private page: PageLike,
    private actionStack: ActionStackLike | null,
    private callbacks: InstallPageCallbacks,
  ) {}

  open(mode: InstallMode): void {
    this.ensureBuilt();
    this.reset(mode);
    try {
      this.page.setTitle?.(mode === 'uninstall' ? 'Uninstall Claude Code' : mode === 'update' ? 'Update Claude Code' : 'Install Claude Code');
    } catch { /* ignore */ }
    this.pushAction();
    try { this.page.show(); } catch { /* already visible */ }
  }

  present(): void {
    this.ensureBuilt();
    this.pushAction();
    try { this.page.show(); } catch { /* already visible */ }
  }

  hide(): void {
    this.popAction();
    try { this.page.hide(); } catch { /* ignore */ }
  }

  destroy(): void {
    this.popAction();
    try { this.root?.remove(); } catch { /* ignore */ }
    this.root = null;
  }

  setRunning(running: boolean): void {
    this.running = running;
    if (this.cancelBtn) {
      this.cancelBtn.disabled = !running;
      this.cancelBtn.style.display = running ? '' : 'none';
    }
    if (running) {
      if (this.launchBtn) this.launchBtn.style.display = 'none';
      if (this.retryBtn) this.retryBtn.style.display = 'none';
    }
    if (this.closeBtn) this.closeBtn.style.display = running ? 'none' : '';
  }

  setPhase(phase: InstallPhase, detail?: string): void {
    if (this.statusEl) this.statusEl.textContent = PHASE_LABELS[phase] ?? 'Working…';
    if (this.detailEl) this.detailEl.textContent = detail ?? '';
  }

  setIndeterminate(active: boolean, text?: string): void {
    if (!this.trackEl || !this.statsEl || !this.fillEl) return;
    this.trackEl.classList.toggle('oc-indeterminate', active);
    this.trackEl.classList.remove('oc-done', 'oc-error');
    if (active) {
      this.fillEl.style.width = '';
      this.statsEl.textContent = text || 'Working…';
    } else {
      this.fillEl.style.width = '0%';
      this.statsEl.textContent = text || 'Starting…';
    }
  }

  appendLog(line: string): void {
    const text = line.replace(/\s+$/g, '');
    if (!text) return;
    this.logs.push(text);
    if (this.logs.length > 120) this.logs.splice(0, this.logs.length - 120);
    if (this.logEl) {
      this.logEl.textContent = this.logs.join('\n');
      this.logEl.scrollTop = this.logEl.scrollHeight;
    }
  }

  complete(title: string, version?: string, showLaunch = true): void {
    this.setRunning(false);
    this.trackEl?.classList.remove('oc-indeterminate', 'oc-error');
    this.trackEl?.classList.add('oc-done');
    if (this.fillEl) this.fillEl.style.width = '100%';
    if (this.statusEl) this.statusEl.textContent = title;
    if (this.detailEl) this.detailEl.textContent = version ? `Version ${version}` : '';
    if (this.launchBtn) this.launchBtn.style.display = showLaunch ? '' : 'none';
  }

  fail(message: string): void {
    this.setRunning(false);
    this.trackEl?.classList.remove('oc-indeterminate', 'oc-done');
    this.trackEl?.classList.add('oc-error');
    if (this.statusEl) this.statusEl.textContent = 'Installation failed';
    if (this.detailEl) this.detailEl.textContent = message;
    if (this.retryBtn) this.retryBtn.style.display = '';
  }

  cancelled(): void {
    this.setRunning(false);
    if (this.statusEl) this.statusEl.textContent = 'Installation cancelled';
    if (this.detailEl) this.detailEl.textContent = 'No changes were installed.';
    if (this.retryBtn) this.retryBtn.style.display = '';
  }

  private reset(mode: InstallMode): void {
    this.logs = [];
    if (this.logEl) this.logEl.textContent = '';
    if (this.fillEl) this.fillEl.style.width = '0%';
    this.trackEl?.classList.remove('oc-indeterminate', 'oc-done', 'oc-error');
    if (this.statsEl) this.statsEl.textContent = 'Starting…';
    if (this.detailEl) this.detailEl.textContent = '';
    if (this.statusEl) this.statusEl.textContent = mode === 'uninstall' ? PHASE_LABELS.uninstalling : PHASE_LABELS.preparing;
    this.setRunning(true);
  }

  private pushAction(): void {
    if (!this.actionStack || this.actionPushed) return;
    try {
      this.actionStack.push({
        id: PAGE_ID,
        action: () => {
          if (this.running && this.callbacks.onBack) {
            void this.callbacks.onBack();
            return;
          }
          if (this.running) void this.callbacks.onCancel();
          this.hide();
        },
      });
      this.actionPushed = true;
    } catch { /* unavailable */ }
  }

  private popAction(): void {
    if (!this.actionStack || !this.actionPushed) return;
    try { this.actionStack.remove(PAGE_ID); } catch { /* ignore */ }
    this.actionPushed = false;
  }

  private ensureBuilt(): void {
    const host = this.page.body ?? (this.page as unknown as HTMLElement);
    if (this.root && this.root.isConnected) return;
    if (!host) return;

    const style = document.createElement('style');
    style.textContent = `
      .claude-install{padding:20px 16px 32px;max-width:640px;margin:0 auto;color:var(--text-color,#eee);font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
      .claude-install h2{font-size:20px;margin:0 0 8px}
      .claude-status{font-size:18px;font-weight:700;margin:0 0 4px}
      .claude-detail{font-size:13px;opacity:.8;margin:0 0 16px;min-height:18px;word-break:break-word}
      .claude-track{height:14px;border-radius:999px;background:var(--border-color,#3a3f45);overflow:hidden}
      .claude-fill{height:100%;width:0%;background:#d97757;border-radius:999px;transition:width .3s ease}
      .claude-track.oc-done .claude-fill{background:#2e7d32}
      .claude-track.oc-error .claude-fill{background:#e53935}
      .claude-track.oc-indeterminate .claude-fill{width:35%;animation:claude-slide 1.2s ease-in-out infinite alternate}
      @keyframes claude-slide{from{margin-left:0}to{margin-left:65%}}
      .claude-stats{font-size:13px;margin:8px 0 16px;opacity:.85}
      .claude-log{height:180px;overflow:auto;white-space:pre-wrap;word-break:break-word;font-family:Consolas,Menlo,monospace;font-size:11px;line-height:1.5;padding:10px 12px;border-radius:8px;background:rgba(127,127,127,.14);border:1px solid var(--border-color,#3a3f45)}
      .claude-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
      .claude-actions button{padding:9px 14px;border-radius:8px;border:1px solid var(--border-color,#3a3f45);background:var(--background-color,#22262b);color:var(--text-color,#eee);font-weight:700;cursor:pointer}
      .claude-actions button:disabled{opacity:.45;cursor:default}
      .claude-actions .primary{background:#d97757;border-color:#d97757;color:#fff}
      .claude-actions .danger{background:#b71c1c;border-color:#b71c1c;color:#fff}
    `;

    const root = document.createElement('div');
    root.className = 'claude-install';
    root.innerHTML = `
      <style></style>
      <h2>Claude Code</h2>
      <p class="claude-status" data-role="status">Preparing…</p>
      <p class="claude-detail" data-role="detail"></p>
      <div class="claude-track" data-role="track" role="progressbar" aria-valuemin="0" aria-valuemax="100">
        <div class="claude-fill" data-role="fill"></div>
      </div>
      <p class="claude-stats" data-role="stats">Starting…</p>
      <pre class="claude-log" data-role="log"></pre>
      <div class="claude-actions">
        <button type="button" class="danger" data-role="cancel">Cancel</button>
        <button type="button" class="primary" data-role="launch" style="display:none">Open Claude Code</button>
        <button type="button" data-role="retry" style="display:none">Retry</button>
        <button type="button" data-role="close">Close</button>
      </div>
    `;
    const scoped = root.querySelector('style');
    if (scoped) scoped.textContent = style.textContent;

    this.statusEl = root.querySelector('[data-role="status"]') as HTMLElement | null;
    this.detailEl = root.querySelector('[data-role="detail"]') as HTMLElement | null;
    this.trackEl = root.querySelector('[data-role="track"]') as HTMLElement | null;
    this.fillEl = root.querySelector('[data-role="fill"]') as HTMLElement | null;
    this.statsEl = root.querySelector('[data-role="stats"]') as HTMLElement | null;
    this.logEl = root.querySelector('[data-role="log"]') as HTMLElement | null;
    this.cancelBtn = root.querySelector('[data-role="cancel"]') as HTMLButtonElement | null;
    this.launchBtn = root.querySelector('[data-role="launch"]') as HTMLButtonElement | null;
    this.retryBtn = root.querySelector('[data-role="retry"]') as HTMLButtonElement | null;
    this.closeBtn = root.querySelector('[data-role="close"]') as HTMLButtonElement | null;

    if (this.cancelBtn) this.cancelBtn.onclick = () => void this.callbacks.onCancel();
    if (this.launchBtn) this.launchBtn.onclick = () => void this.callbacks.onLaunch();
    if (this.retryBtn) this.retryBtn.onclick = () => void this.callbacks.onRetry();
    if (this.closeBtn) this.closeBtn.onclick = () => this.callbacks.onClose();

    try { host.innerHTML = ''; } catch { /* ignore */ }
    host.appendChild(root);
    this.root = root;
  }
}
