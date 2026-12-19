# Audio Clip Saver

Chrome extension (Manifest V3) written in **TypeScript** to capture and archive voice messages and audio tracks played in the active Facebook / Messenger tab.

## Features

- **Dual detection**:
  - **Network (`webRequest`)**: captures unencrypted audio streams (`.m4a`, `.mp3`, `.ogg`, `.wav`, `.aac`, `audioclip`).
  - **Page (`MAIN` world hook)**: captures audio after decryption (Messenger E2EE voice messages via `URL.createObjectURL`, media element `src`, and MediaSource/DASH audio tracks).
- **In-popup audio preview**.
- **Single-file or bulk ZIP download** (uncompressed STORE mode).
- **Per-tab isolation** with live badge counter.

## Project Structure

```text
.
├── .agents/skills/code-review/  # Code review & quality assurance skill
├── .github/
│   ├── ISSUE_TEMPLATE/          # Bug report / feature request forms
│   ├── pull_request_template.md
│   └── workflows/ci.yml         # CI: typecheck, lint, format, tests, build
├── public/
│   ├── manifest.json            # Chrome Manifest V3
│   ├── offscreen.html           # Offscreen document (blob: URL creation)
│   └── popup.html               # Popup markup
├── scripts/
│   ├── build.mjs                # esbuild bundler + static asset copier
│   └── test.mjs                 # Bundles and runs the tests (node --test)
├── src/
│   ├── background/
│   │   ├── audio-detect.ts      # Audio URL detection and normalization helpers
│   │   ├── bulk.ts              # Bulk ZIP / single download orchestration
│   │   ├── index.ts             # Manifest V3 service worker
│   │   ├── offscreen-client.ts  # Saves bytes through the offscreen document
│   │   └── zip.ts               # CRC32 + STORE ZIP archive builder
│   ├── content/
│   │   ├── bridge.ts            # Isolated-world <-> page relay
│   │   └── hook.ts              # In-page audio capture (MAIN world)
│   ├── offscreen/
│   │   ├── handler.ts           # Reassembles bytes and creates the blob: URL
│   │   └── offscreen.ts         # Offscreen document entry point
│   ├── popup/
│   │   ├── popup.css            # Popup stylesheet
│   │   └── popup.ts             # Popup UI logic
│   └── shared/
│       ├── base64.ts            # Chunked base64 (service worker <-> offscreen)
│       ├── constants.ts         # Shared constants
│       └── types.ts             # Shared TypeScript contracts
├── tests/                       # Regression tests
├── AGENTS.md                    # Project rules for AI coding agents
├── CLAUDE.md                    # Points to AGENTS.md
├── CONTRIBUTING.md
├── eslint.config.mjs            # ESLint flat config (strictTypeChecked)
├── .prettierrc.json             # Prettier configuration
├── tsconfig.json
└── package.json
```

## Development

### Prerequisites

- Node.js 22 LTS
- Chrome 116 or later
- npm

### Install

```bash
npm install
```

### Scripts

| Command                | Description                                                    |
| ---------------------- | -------------------------------------------------------------- |
| `npm run typecheck`    | Strict type checking of sources and tests                      |
| `npm test`             | Run the regression tests                                       |
| `npm run lint`         | Run ESLint with `strictTypeChecked` and `stylisticTypeChecked` |
| `npm run lint:fix`     | Auto-fix ESLint issues                                         |
| `npm run format`       | Format files with Prettier                                     |
| `npm run format:check` | Verify Prettier formatting                                     |
| `npm run build`        | Bundle the extension into `dist/`                              |
| `npm run watch`        | Watch mode with inline sourcemaps                              |
| `npm run check`        | Run typecheck, lint, format check, tests, and build            |
| `npm run clean`        | Remove `dist/` and `.test-dist/`                               |

## Load in Chrome

1. Run `npm run build`.
2. Open `chrome://extensions/`.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked**.
5. Select the `dist/` folder.
6. Reload any already-open Facebook / Messenger tab (`F5`).

## Contributing

Contributions are welcome! Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or a pull request, and follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues: see [SECURITY.md](SECURITY.md).

## Disclaimer

This project is not affiliated with, endorsed by, or sponsored by Meta Platforms, Inc. "Facebook" and "Messenger" are trademarks of Meta Platforms, Inc., used here only to describe compatibility.
It is intended for **personal archiving** of conversations you take part in. Respect the privacy of others and the laws that apply to you before saving or sharing any recording.

## License

[MIT](LICENSE)
