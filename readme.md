# Claude Code for Acode

A plugin to install and launch [Claude Code](https://claude.ai/code) inside Acode's terminal.

## Features

- Official installer: downloads and installs Claude Code via `curl -fsSL https://claude.ai/install.sh | bash`
- Terminal TUI launch in the active project directory
- Secure plugin settings for API keys and common Claude Code environment variables
- Install/update/uninstall and diagnostics commands

## Installation

1. Download `dist.zip` from [Releases](https://github.com/RightFix/claude-code-acode/releases).
2. In Acode: **Settings > Plugins > Add Plugin**.
3. Select `dist.zip` and confirm.

## Usage

**Commands** (Command Palette):
- `Claude Code: Open` - open Claude Code in a terminal
- `Claude Code: Doctor` - run `claude doctor`
- `Claude Code: Diagnose Install` - show curl/command/PATH diagnostics
- `Claude Code: Check Version` - show the installed version
- `Claude Code: Install` - run the official installer
- `Claude Code: Update` - re-run the official installer
- `Claude Code: Uninstall` - remove the claude command

## Settings

Open Acode plugin settings for Claude Code to configure:
- `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` (optional; stored encrypted)
- `ANTHROPIC_BASE_URL` / custom model names (optional)
- `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY` (optional)

Only set what you need. Claude subscription login can work without an API key.

## How It Works

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

The installer places `claude` on your PATH. The plugin then runs `claude` in an Acode terminal session.

## Development

```bash
npm install
npm run build
```

## License

AGPL-3.0 - see [LICENSE](LICENSE).
