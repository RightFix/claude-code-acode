export type InstallMode = 'install' | 'update' | 'uninstall';

export type InstallPhase =
  | 'preparing'
  | 'installing-deps'
  | 'installing-claude'
  | 'verifying'
  | 'uninstalling'
  | 'done'
  | 'error'
  | 'cancelled';

export interface InstallProgressUpdate {
  phase: InstallPhase;
  downloaded: number;
  total: number;
  percent: number | null;
  version?: string;
  message?: string;
}

export interface InstallResult {
  success: boolean;
  cancelled?: boolean;
  version?: string;
  error?: string;
}

export interface InstallHandlers {
  onProgress: (update: InstallProgressUpdate) => void;
  onLog: (line: string) => void;
}

interface ExecutorLike {
  start(command: string, onData: (type: string, data: string) => void, alpine?: boolean): Promise<string>;
  stop(uuid: string): Promise<string>;
  execute(command: string, alpine?: boolean): Promise<string>;
}

class CancelledError extends Error {}

export const RUNTIME_CHECK_COMMAND =
  'if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then npm -v; else false; fi';
export const INSTALL_DEPS_COMMAND = 'apk add --no-cache nodejs npm';
export const NPM_ALLOW_SCRIPTS_MIN_VERSION = '11.16.0';
export const NPM_PATH_COMMAND = [
  'PREFIX="$(npm prefix -g 2>/dev/null)"',
  'ROOT="$(npm root -g 2>/dev/null)"',
  'if [ -z "$PREFIX" ] && [ -n "$ROOT" ]; then PREFIX="$(dirname "$(dirname "$ROOT")")"; fi',
  '[ -n "$PREFIX" ] || PREFIX=/usr',
  'BIN_DIR="$PREFIX/bin"',
].join('\n');

export const PATH_EXPORT_COMMAND = `${NPM_PATH_COMMAND}\nexport PATH="$HOME/.local/bin:$BIN_DIR:$PATH"`;

export function buildVersionCommand(binary: string): string {
  return `${NPM_PATH_COMMAND}
if [ -x "$HOME/.local/bin/${binary}" ]; then
  "$HOME/.local/bin/${binary}" --version 2>/dev/null | head -n 1
elif [ -x "$BIN_DIR/${binary}" ]; then
  "$BIN_DIR/${binary}" --version 2>/dev/null | head -n 1
elif command -v "${binary}" >/dev/null 2>&1; then
  "${binary}" --version 2>/dev/null | head -n 1
fi`;
}

export function buildDiagnosticsCommand(binary: string): string {
  return `echo "node: $(node --version 2>&1)"
echo "npm: $(npm --version 2>&1)"
echo "npm prefix: $(npm prefix -g 2>&1)"
echo "npm root: $(npm root -g 2>&1)"
echo "PATH: $PATH"
echo "which ${binary}: $(command -v ${binary} 2>/dev/null || echo not-found)"
${NPM_PATH_COMMAND}
echo "global bin: $BIN_DIR"
ls -l "$BIN_DIR/${binary}" 2>&1 || true
if [ -x "$BIN_DIR/${binary}" ]; then "$BIN_DIR/${binary}" --version 2>&1 | head -n 5; fi`;
}

export const CHECK_COMMAND = buildVersionCommand('claude');
const INSTALL_TIMEOUT_MS = 15 * 60 * 1000;

export function getExecutor(): ExecutorLike | null {
  try {
    const ex = (globalThis as unknown as { Executor?: ExecutorLike }).Executor;
    if (ex && typeof ex.start === 'function' && typeof ex.execute === 'function') return ex;
  } catch { /* unavailable */ }
  return null;
}

export function compareVersions(a: string, b: string): number {
  const pa = String(a).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

export function selectInstallCommand(npmVersion: string | null): string {
  if (npmVersion && compareVersions(npmVersion, NPM_ALLOW_SCRIPTS_MIN_VERSION) >= 0) {
    return 'npm install -g --loglevel verbose --allow-scripts=@anthropic-ai/claude-code @anthropic-ai/claude-code@latest';
  }
  return 'npm install -g --loglevel verbose @anthropic-ai/claude-code@latest';
}

function cleanLines(output: unknown): string[] {
  return String(output ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function lastLine(output: unknown, fallback = ''): string {
  return cleanLines(output).pop() || fallback;
}

export class ClaudeInstaller {
  private uuid: string | null = null;
  private cancelRequested = false;

  isRunning(): boolean {
    return this.uuid !== null;
  }

  async getInstalledVersion(): Promise<string | null> {
    const executor = getExecutor();
    if (!executor) return null;
    try {
      return cleanLines(await executor.execute(CHECK_COMMAND, true)).pop() || null;
    } catch {
      return null;
    }
  }

  async getDiagnostics(): Promise<string> {
    const executor = getExecutor();
    if (!executor) return 'Executor unavailable';
    try {
      return String(await executor.execute(buildDiagnosticsCommand('claude'), true) ?? '');
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  async cancel(): Promise<void> {
    this.cancelRequested = true;
    if (!this.uuid) return;
    try { await getExecutor()?.stop(this.uuid); } catch { /* already gone */ }
  }

  async uninstall(onLog?: (line: string) => void): Promise<boolean> {
    const executor = getExecutor();
    if (!executor) return false;
    try {
      cleanLines(await executor.execute('npm uninstall -g @anthropic-ai/claude-code', true)).forEach((l) => onLog?.(l));
      return true;
    } catch (e) {
      onLog?.(e instanceof Error ? e.message : String(e));
      return false;
    }
  }

  async install(handlers: InstallHandlers): Promise<InstallResult> {
    const executor = getExecutor();
    if (!executor) return { success: false, error: 'Background executor is not available on this Acode build.' };
    if (this.uuid) return { success: false, error: 'A Claude Code install is already running.' };
    this.cancelRequested = false;

    const progress = (phase: InstallPhase, message?: string) => {
      handlers.onProgress({ phase, downloaded: 0, total: 0, percent: null, message });
    };

    try {
      progress('preparing', 'Checking Node.js and npm…');
      let npmVersion = '';
      try {
        npmVersion = lastLine(await executor.execute(RUNTIME_CHECK_COMMAND, true));
      } catch {
        npmVersion = '';
      }
      if (!npmVersion) {
        await this.stream(executor, INSTALL_DEPS_COMMAND, 'installing-deps', handlers);
        progress('preparing', 'Re-checking Node.js and npm…');
        try {
          npmVersion = lastLine(await executor.execute(RUNTIME_CHECK_COMMAND, true));
        } catch {
          npmVersion = '';
        }
        if (!npmVersion) {
          const diagnostics = await this.getDiagnostics();
          throw new Error(`Node.js and npm could not be verified after installing dependencies.\n${diagnostics}`);
        }
      }

      const command = selectInstallCommand(npmVersion);
      await this.stream(executor, command, 'installing-claude', handlers);

      progress('verifying', 'Checking the installed CLI…');
      const version = await this.getInstalledVersion();
      if (!version) {
        const diagnostics = await this.getDiagnostics();
        throw new Error(`Claude Code installed but \`claude --version\` could not be verified.\n${diagnostics}`);
      }
      return { success: true, version };
    } catch (e) {
      if (e instanceof CancelledError || this.cancelRequested) {
        return { success: false, cancelled: true, error: 'Installation cancelled.' };
      }
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  private stream(
    executor: ExecutorLike,
    command: string,
    phase: InstallPhase,
    handlers: InstallHandlers,
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let buffer = '';
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const recent: string[] = [];

      handlers.onProgress({ phase, downloaded: 0, total: 0, percent: null });

      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        this.uuid = null;
        fn();
      };
      const handleLine = (raw: string) => {
        const line = raw.replace(/\r$/, '').trim();
        if (!line) return;
        recent.push(line);
        if (recent.length > 40) recent.shift();
        handlers.onLog(line);
      };
      const onData = (type: string, data: string) => {
        if (type === 'exit') {
          const code = String(data ?? '').trim();
          if (this.cancelRequested) finish(() => reject(new CancelledError('Installation cancelled.')));
          else if (code === '0') finish(resolve);
          else finish(() => reject(new Error(recent[recent.length - 1] || `Command failed (${code || 'unknown'}): ${command}`)));
          return;
        }
        buffer += String(data ?? '');
        let idx: number;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 1);
          handleLine(line);
        }
      };

      void (async () => {
        try {
          const uuid = await executor.start(command, onData, true);
          this.uuid = uuid;
          if (this.cancelRequested) {
            try { await executor.stop(uuid); } catch { /* ignore */ }
            finish(() => reject(new CancelledError('Installation cancelled.')));
            return;
          }
          timer = setTimeout(() => {
            const id = this.uuid;
            if (id) void executor.stop(id).catch(() => undefined);
            finish(() => reject(new Error('Installer timed out. Check your connection and try again.')));
          }, INSTALL_TIMEOUT_MS);
        } catch (e) {
          finish(() => reject(e instanceof Error ? e : new Error(String(e))));
        }
      })();
    });
  }
}
