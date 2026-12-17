export interface PluginContext {
  getSecret(key: string, defaultValue?: string): Promise<string>;
  setSecret(key: string, value: string): Promise<void>;
  deleteSecret(key: string): Promise<void>;
}

export interface SettingItem {
  key: string;
  text: string;
  info?: string;
  value?: unknown;
  valueText?: (value: unknown) => string;
  prompt?: string;
  promptType?: string;
  promptOptions?: Record<string, unknown>;
  category?: string;
}

export interface PluginSettings {
  list: SettingItem[];
  cb: (key: string, value: unknown) => void | Promise<void>;
}

export const ENV_SETTING_KEYS = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_BASE_URL',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN',
  'AWS_REGION',
  'CUSTOM_ENV_1',
  'CUSTOM_ENV_2',
  'CUSTOM_ENV_3',
] as const;

const SECRET_KEYS = new Set<string>([
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN',
  'CUSTOM_ENV_1',
  'CUSTOM_ENV_2',
  'CUSTOM_ENV_3',
]);

const DESCRIPTIONS: Record<string, string> = {
  ANTHROPIC_API_KEY: 'Anthropic API key. Stored encrypted; leave blank to clear.',
  ANTHROPIC_AUTH_TOKEN: 'Alternate auth token for Anthropic-compatible endpoints. Stored encrypted.',
  ANTHROPIC_BASE_URL: 'Optional base URL for Anthropic-compatible providers.',
  AWS_ACCESS_KEY_ID: 'AWS access key ID for Amazon Bedrock.',
  AWS_SECRET_ACCESS_KEY: 'AWS secret access key. Stored encrypted.',
  AWS_SESSION_TOKEN: 'Optional AWS session token. Stored encrypted.',
  AWS_REGION: 'AWS region used by Bedrock, for example us-east-1.',
  CUSTOM_ENV_1: 'Extra environment variable as NAME=value. Stored encrypted.',
  CUSTOM_ENV_2: 'Extra environment variable as NAME=value. Stored encrypted.',
  CUSTOM_ENV_3: 'Extra environment variable as NAME=value. Stored encrypted.',
};

const LABELS: Record<string, string> = {
  ANTHROPIC_API_KEY: 'Anthropic API Key',
  ANTHROPIC_AUTH_TOKEN: 'Anthropic Auth Token',
  ANTHROPIC_BASE_URL: 'Anthropic Base URL',
  AWS_ACCESS_KEY_ID: 'AWS Access Key ID',
  AWS_SECRET_ACCESS_KEY: 'AWS Secret Access Key',
  AWS_SESSION_TOKEN: 'AWS Session Token',
  AWS_REGION: 'AWS Region',
  CUSTOM_ENV_1: 'Custom Environment 1',
  CUSTOM_ENV_2: 'Custom Environment 2',
  CUSTOM_ENV_3: 'Custom Environment 3',
};

function displayValue(key: string, value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return 'Not set';
  if (SECRET_KEYS.has(key)) return '•••••• (saved)';
  return text.length > 30 ? `${text.slice(0, 30)}…` : text;
}

export function createSettingsList(): SettingItem[] {
  return ENV_SETTING_KEYS.map((key) => ({
    key,
    text: LABELS[key],
    info: DESCRIPTIONS[key],
    value: '',
    valueText: (value) => displayValue(key, value),
    prompt: LABELS[key],
    promptType: SECRET_KEYS.has(key) ? 'password' : 'text',
    promptOptions: { required: false, placeholder: 'Leave blank to clear' },
    category: key.startsWith('ANTHROPIC') ? 'Anthropic' : key.startsWith('AWS') ? 'Amazon Bedrock' : 'Custom',
  }));
}

export function quoteShell(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function parseCustomEnv(value: string): { name: string; value: string } | null {
  const match = value.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (!match) return null;
  return { name: match[1], value: match[2] };
}

export async function getEnvironmentLines(ctx: PluginContext | null): Promise<string[]> {
  if (!ctx) return [];
  const lines: string[] = [];
  for (const key of ENV_SETTING_KEYS) {
    let value = '';
    try {
      value = String(await ctx.getSecret(key, '') ?? '').trim();
    } catch {
      value = '';
    }
    if (!value) continue;
    if (key.startsWith('CUSTOM_ENV_')) {
      const parsed = parseCustomEnv(value);
      if (parsed) lines.push(`export ${parsed.name}=${quoteShell(parsed.value)}`);
      continue;
    }
    lines.push(`export ${key}=${quoteShell(value)}`);
  }
  return lines;
}

export async function saveSetting(ctx: PluginContext | null, key: string, value: unknown): Promise<boolean> {
  if (!ctx) return false;
  const text = typeof value === 'string' ? value.trim() : '';
  try {
    if (text) await ctx.setSecret(key, text);
    else await ctx.deleteSecret(key);
    return true;
  } catch {
    return false;
  }
}
