---
name: typescript-best-practices
description: >-
  TypeScript best practices for this repository: strict typing, module design
  (functions vs classes), discriminated unions, constants, and testable pure
  logic. Use when authoring or refactoring TypeScript modules in src/ or tests/.
---

# TypeScript Best Practices

Guidelines tailored to `audio-clip-saver` (TypeScript 5, ESLint `strictTypeChecked` + `stylisticTypeChecked`, Prettier).

## 1. Functions vs. Classes

Prefer **exported functions and plain interfaces** by default:

- Pure transformations (`audio-detect.ts`, `zip.ts`, `base64.ts`) need no instance state.
- Factory functions with injected dependencies (`createBulkRunner(deps)`, `createOffscreenHandler()`) provide encapsulation and easy unit testing without `this` binding pitfalls.
- Reach for a `class` only when you need `instanceof` checks, custom `Error` subclasses, or complex stateful lifecycles shared across methods.

## 2. Strict Types & Contracts

- Keep `strict: true`, `noUnusedLocals`, `noUnusedParameters`, and `noFallthroughCasesInSwitch` enabled.
- Model message protocols and item variants as **discriminated unions** in `src/shared/types.ts` (e.g. `NetAudioItem | PageAudioItem`, `RuntimeMessage`, `OffscreenMessage`).
- Avoid `any`; accept `unknown` at runtime boundaries (`chrome.runtime.onMessage`, `window.postMessage`, `chrome.storage`) and narrow explicitly before use.
- Use `import type` for type-only imports (enforced by `@typescript-eslint/consistent-type-imports`).

## 3. Constants & Configuration

- Keep shared magic strings (message types, storage keys, CSS class names, default values, MIME types, source tags) in `src/shared/constants.ts` (or a dedicated `messages.ts` module).
- Prefer `as const` objects so TypeScript preserves literal types for discriminated unions and exhaustive `switch` checks.
- Never duplicate a protocol string across sender and receiver.

## 4. Error Handling & Async Safety

- Always handle rejected Promises (use `void` only for intentional fire-and-forget listeners, and attach `.catch(...)` where rejections are expected).
- Use `finally` to release resources (reference counts, timers, offscreen documents).
- Wrap external/frame calls with timeouts (`withTimeout`) so a hung tab or frame never stalls a workflow.
- Report real failures; never swallow errors in a way that looks like success.

## 5. Testability

- Keep `chrome.*` API calls at the edges (`src/background/index.ts`, `src/popup/popup.ts`, `src/options/options.ts`).
- Accept injected dependencies (`DownloadDeps`, `ConfigStore`) in orchestration modules so regression tests run fast in Node with `node --test`.
