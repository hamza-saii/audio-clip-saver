# Contributing to Audio Clip Saver

Thanks for your interest! Bug reports, ideas, documentation and code are all welcome.

## Before you start

- Search the [existing issues](../../issues) first.
- For a non-trivial change, open an issue to discuss it before writing code.
- Questions and ideas that are not bugs belong in [Discussions](../../discussions).
- By contributing you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

Requirements: Node.js 22 LTS and Chrome 116 or later.

```bash
npm install
npm run check   # typecheck, lint, format check, tests, build
```

Load `dist/` as an unpacked extension (see the README), then reload any open Facebook / Messenger tab.

## Pull requests

1. Fork the repository and create a branch from `main` (`fix/...`, `feat/...`, `docs/...`).
2. Keep each pull request focused on one change.
3. **Bug fixes come with a regression test** in `tests/` that fails without the fix.
4. Run `npm run check`: it must pass, CI runs the same steps.
5. Describe what you tested in a real Chrome browser: unit tests use a fake `chrome` API.
6. Write code, comments and commit messages in English.

The rules in [AGENTS.md](AGENTS.md) apply to every contributor, human or not: read the "Download rules" section before touching downloads.

## Privacy

Never attach real voice messages, conversation screenshots, cookies or personal data to an issue or a pull request. Use synthetic audio files when you need a sample.

## Reporting security issues

Do not open a public issue: follow [SECURITY.md](SECURITY.md).
