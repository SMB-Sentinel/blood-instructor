# Changelog

## 0.3.1 — 2026-12-29

English examples and repository hardening; no behavior changes.

- All example, test, README, diagram, and doc text is now in English
  (the shop-order example is an English customer message ordering
  printed kurtis, fake phone `01000000000`). The multibyte
  character-length test now uses an accented Latin word, and the
  prose-stripping test uses accented/emoji text, so character (not
  byte) counting stays covered.
- CI workflow actions are pinned to full commit SHAs
  (`actions/checkout` v7.0.1, `acifani/setup-blood` v1.0.0) and the
  workflow token is limited to `contents: read`.
- Added `SECURITY.md`: supported versions and private reporting via
  GitHub security advisories (private vulnerability reporting
  enabled on the repository).

## 0.3.0 — 2026-12-29

Hard-testing release: adversarial review against Python Instructor's
feature set, every bug found fixed, gaps closed.

### Fixed
- Invalid defaults are now schema errors; `extract` re-validates the
  default-filled value and never returns schema-violating data.
  Unparseable `default_json` is reported explicitly and never
  corrupts the emitted JSON Schema.
- Defaults nested inside a default object are applied; an optional
  field sent as `null` receives its default.
- `Schema.date()` checks the real calendar (leap years, month
  lengths): `2026-02-30`, non-leap `2026-02-29`, `2026-04-31` and
  year `0000` are rejected.
- Broken schemas fail fast with `Error.Schema` before any model
  call instead of burning retries: inverted ranges/lengths, empty
  or duplicate enumerations, duplicate field names, wrong-kind
  constraints (`.range` on a string), invalid regexes.
- Constraints after `optional(...)` refine the inner schema instead
  of being silently ignored.
- `strip_fences` never corrupts valid JSON: scalars, braces inside
  strings, prose around values and multibyte/emoji text are handled by
  balanced-span scanning; a scalar buried in prose is recovered.
- Email/URL presets reject malformed labels (`a@..c`,
  `example..com`) and credential-carrying URLs; accept `localhost`
  and uppercase schemes.
- Duplicate JSON keys in a reply are flagged; out-of-range numbers
  (`1e400`) no longer slip past bounds checks.
- Validation issues bound echoed model text (retry-prompt size and
  prompt-injection surface); retry history keeps only the latest
  failed exchange; `Error.Validation.last_text` is the raw reply.
- Content-parts replies: empty text is an empty reply (retried),
  non-text parts are ignored, refusals surface as `BadResponse`.
- `Model.Fake` pops replies atomically under concurrency.

### Added
- `schema_errors(schema)` public schema checker.
- Token usage: `Outcome.usage` cumulative across retries,
  `Config.token_budget` with `Error.Budget`, `finish_reason`
  handling with `Error.Incomplete` on truncation.
- Modes `.Tools` (forced tool/function call) and `.MdJson`
  (markdown fence, no `response_format`).
- Provider presets `Config.openai/groq/openrouter/together/deepseek`.
- Validation `Context` + `.check_value(fn)` cross-field rules;
  `validate_with_context` / `validate_text_with_context`.
- Presets `Schema.uuid()`, `Schema.slug()`, `Schema.semver()`.
- Hooks (`Config.on_event`) and transport retry with exponential
  backoff (`Config.retry`, `backoff_delay_ms`, `Config.sleep_ms`).
- `extract_list` / `extract_list_typed<T>`.
- `parse_completion` (text + usage + finish reason, tool calls);
  `Model.FakeFull` for scripting usage in tests.
- Tests: 25 → 47, all offline.

### Changed (breaking, pre-1.0)
- Custom `Model` layers now return `instructor.Completion` instead
  of `str` (`Completion.text_only(text)` is the shortcut).
- `Error` gained `Schema`, `Budget` and `Incomplete` variants;
  `Outcome` gained `usage` and `finish_reason` fields.

### Known gaps
- Live endpoint still untested (no key used; HTTPS-only transport).
- Streaming partial/iterable extraction not yet (issue #6).

## 0.2.0 — 2026-12-29
Defaults, email/url/date presets, temperature/max_tokens/system
prompt, strict-mode optional-nullable fix, multibyte character length,
prose stripping, content-parts replies, README diagram, 25 tests.
Published to blood.supply as `zul-qarnain/instructor`.

## 0.1.2 — 2026-12-29
Package capability ceiling declared for installers.

## 0.1.1 — 2026-12-29
Examples declare `needs { std.sys.Stdio }` so consumers build.

## 0.1.0 — 2026-12-29
First release: schema builder, validator with paths, strict
JSON-schema mode + json_object fallback, validation-feedback retry
loop, fake model, examples, agent SKILL.md.
