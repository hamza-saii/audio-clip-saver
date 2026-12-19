---
name: code-review
description: >-
  Code review and quality assurance checklist for the audio-clip-saver Chrome MV3
  TypeScript extension. Use when reviewing changes, refactoring modules, or
  preparing a pull request.
---

# Code Review & Quality Checklist

Follow this procedure when reviewing or finalizing changes in `audio-clip-saver`.

## 1. Automated Quality Gates

Run the full check suite from the repository root:

```bash
npm run check
```

This executes in order:

1. `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`).
2. `npm run lint` — ESLint with `strictTypeChecked` and `stylisticTypeChecked`.
3. `npm run format:check` — Prettier formatting verification.
4. `npm run build` — Production `esbuild` bundle into `dist/`.

To auto-fix lint and formatting issues:

```bash
npm run lint:fix
npm run format
```

## 2. Language & Style Convention

- **English only** for all code, identifiers, comments, JSDoc, error messages, logs, and documentation.
- Keep `src/shared/types.ts` as the single source of truth for runtime/tab/postMessage contracts.
- Keep pure helper logic separated from `chrome.*` APIs when possible (e.g. `src/background/audio-detect.ts`, `src/background/zip.ts`).

## 3. Chrome MV3 & Extension Safety

- **No unsafe DOM injection**: Prefer `textContent` / `createElement` over `innerHTML` with dynamic data.
- **No `eval` or inline scripts**: Comply with MV3 Content Security Policy.
- **Bundle isolation**: `hook.ts` (MAIN world) and `bridge.ts` (isolated world) must remain self-contained IIFE bundles.
- **Message validation**: Verify `e.source === window` and source tags (`fbas-hook` / `fbas-bridge`) on every `window.postMessage` handler.
- **Storage concurrency**: Route `chrome.storage.session` writes through the serialization queue in `src/background/index.ts`.
- **Error resilience**: Individual audio failures during bulk export must not abort the entire ZIP archive.

## 4. Review Output Format

Report findings ordered by severity:

1. **Critical / Bug** — Correctness, security, or MV3 lifecycle issues.
2. **Quality / Maintainability** — Type safety, edge cases, duplication, or missing error handling.
3. **Style / Minor** — Naming, comments, or formatting nits.

Always note what was verified locally vs. what still requires manual testing inside Chrome (`chrome://extensions/`).
