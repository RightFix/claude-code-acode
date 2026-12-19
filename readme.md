# Claude Code for Acode

Install and launch [Claude Code](https://code.claude.com) inside Acode's built-in Alpine terminal.

## Features

- npm-based installation of `@anthropic-ai/claude-code`
- Secure API key/provider settings stored with Acode's encrypted plugin context
- Environment variables injected into the Claude Code terminal session
- Install/update/uninstall/version/doctor commands
- Side button to launch Claude Code in the active project directory
- Live install log page with cancel/retry

## Installation

1. Open **Settings > Plugins**
2. Search for **Claude Code**
3. Tap **Install**

## API Keys and Providers

Go to **Settings > Plugins > Claude Code** to configure:

- Anthropic API key
- Anthropic auth token
- Anthropic base URL
- AWS Bedrock credentials
- Three custom `NAME=value` environment slots

Values are stored with Acode's encrypted plugin secret storage, not in plain settings or local storage. Leave a field blank and confirm to clear it.

When Claude Code starts, saved values are exported into the terminal before `claude` runs.

## Usage

### Commands

- `Claude Code: Open` - open Claude Code in the current project directory
- `Claude Code: Doctor` - run `claude doctor`
- `Claude Code: Check Version` - show the installed version
- `Claude Code: Install` - install Alpine dependencies and the npm package
- `Claude Code: Update` - update to the latest npm release
- `Claude Code: Uninstall` - remove the global npm package
- `Claude Code: Show Menu` - open the action menu
- `Claude Code: Diagnose Install` - show Node/npm/PATH/binary diagnostics

### Getting Started

1. Install the plugin
2. Open plugin settings and add your API key/provider credentials
3. Open a project folder in Acode
4. Tap the side button or run `Claude Code: Open`
5. Authenticate in the terminal if your provider requires it

## Requirements

- Acode with terminal/Executor support
- Internet connection for installation and AI providers
- Alpine dependencies are installed automatically when missing

## License

AGPL-3.0
