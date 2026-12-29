# blood-instructor

[![CI](https://github.com/Zul-Qarnain/blood-instructor/actions/workflows/ci.yml/badge.svg)](https://github.com/Zul-Qarnain/blood-instructor/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Blood 0.0.26](https://img.shields.io/badge/Blood-0.0.26-red.svg)](https://github.com/anomalyco/blood)
[![Tests](https://img.shields.io/badge/tests-47%20offline-brightgreen.svg)](#develop)
[![blood.supply](https://img.shields.io/badge/blood.supply-zul--qarnain%2Finstructor-red.svg)](https://blood.supply/registry/#/zul-qarnain/instructor)
[![Docs](https://img.shields.io/badge/docs-zul--qarnain.github.io-blue.svg)](https://zul-qarnain.github.io/blood-instructor/)

📖 **Documentation:** https://zul-qarnain.github.io/blood-instructor/ — guide, API reference, examples, changelog and FAQ.

**Structured extraction for LLM agents in [Blood](https://github.com/anomalyco/blood).**
Define the shape once, the model fills it in, and if the reply doesn't
fit, blood-instructor automatically asks again — telling the model
exactly what was wrong — until it fits or retries run out. Your code
only ever receives data that matches your shape.

![How blood-instructor works: messy message, schema, validated JSON, retry loop](assets/how-it-works.svg)

**The problem:** an LLM replies with messy text, but your app needs
exact fields — a name, a phone number, a quantity — in an exact shape.

Messy chat message in (all example data in this repo is fake):

```text
Hi, I'd like 2 printed kurtis please. Alex Carter, number 01000000000
```

Clean, checked data out:

```json
{ "customer": "Alex Carter", "phone": "01000000000",
  "product": "printed kurti", "quantity": 2, "payment": "cash" }
```

Inspired by Python's [Instructor](https://github.com/567-labs/instructor)
library; this is an original implementation for Blood, no code copied.

> **Pre-alpha warning:** Blood itself is early pre-alpha with no backward
> compatibility before 1.0, and its TLS/crypto are unaudited. Do not use
> this package (or Blood's TLS) for production secrets or payments yet.
> This package is pinned to Blood **0.0.26**.

## Features

- **Schema builder** — strings, integers, numbers, booleans, enums,
  arrays, nested objects, optional/nullable fields
- **Validation with paths** — every problem collected at once
  (`$.items[2].qty`), fed back to the model for one-shot repair
- **Retry loop** — `max_retries` re-asks with the exact errors;
  exhaustion fails with a typed `Error.Validation` carrying all issues
- **Defaults** — `.default_str("cash")`, `.default_int(1)`,
  `.default_bool(false)` fill fields the model omits
- **Presets** — `Schema.email()`, `Schema.url()`, `Schema.date()`
  (real calendar: leap years, month lengths), `Schema.uuid()`,
  `Schema.slug()`, `Schema.semver()`, plus `.pattern`, `.range`,
  `.length` (characters, not bytes), `.check_str(fn)` for custom
  string rules and `.check_value(fn)` for cross-field rules with a
  caller `Context` ("end must be after start")
- **Fail-fast schema checking** — `schema_errors(schema)` catches
  inverted ranges, duplicate fields/enum values, wrong-kind
  constraints, bad regexes and defaults that don't fit their own
  schema; `extract` raises `Error.Schema` before any model call, so
  a broken schema never burns tokens. Defaults are validated and
  the filled value is re-validated: `extract` never returns data
  that violates your schema
- **Four enforcement modes** — `.JsonSchema` (strict
  `response_format`, optional fields required-but-nullable as strict
  mode demands), `.Tools` (forced tool/function call), `.JsonObject`
  (schema in the prompt), `.MdJson` (markdown fence, no
  `response_format`) for endpoints with different support
- **Usage, budget, hooks** — `Outcome.usage` sums tokens across
  retries; `Config.token_budget` fails with `Error.Budget`;
  `finish_reason: "length"` fails with `Error.Incomplete` instead of
  retrying truncated JSON; `Config.on_event` hooks report
  attempt/validation/retry/success; transport failures (429/5xx,
  network) retry with exponential backoff via `Config.retry`
- **Provider presets** — `Config.openai/groq/openrouter/together/
  deepseek(model, key)` fill in OpenAI-compatible base URLs
- **List extraction** — `extract_list` / `extract_list_typed<T>`
  pull a list of schema-fitting items
- **Forgiving reply parsing** — code fences and prose around the JSON
  are stripped; content-parts response shapes are understood
- **Typed results** — decode straight into your `@derive(std.Json)`
  struct with `extract_typed<T>`
- **Swappable transports** — transports are Blood services:
  `Model.OpenAi` for real endpoints, `Model.Fake` for offline tests,
  or your own layer (see the custom-transport example)
- **No network in tests** — 47 tests, fake model only, no API key

## Install

Listed on the [blood.supply registry](https://blood.supply/registry/#/zul-qarnain/instructor)
as `zul-qarnain/instructor` v0.3.1. The registry's pinned install
command:

```sh
blood pkg add github:Zul-Qarnain/blood-instructor@9e61a68c97e3c6591b90a434102adae0f4472cba --name instructor
```

Or install by tag directly from Git:

```sh
blood pkg add github:Zul-Qarnain/blood-instructor@v0.3.1 --name instructor
```

`blood pkg add` prints the capability lines this package needs (it
depends on the official `http` and `regex` packages); paste them into
your `package.blood`, then run `blood pkg lock`.

## Quickstart

```blood
namespace app

@derive(std.Json, std.Show)
struct Order {
    customer: str,
    phone: str,
    product: str,
    quantity: u64,
    payment: str,
}

pub fn main() fails { instructor.Error, std.sys.IoError } {
    let schema = instructor.Schema.object([
        instructor.Field.req("customer", instructor.Schema.string().length(1, 80)),
        instructor.Field.req("phone", instructor.Schema.string().pattern("^01[0-9]{9}$")),
        instructor.Field.req("product", instructor.Schema.string()),
        instructor.Field.req("quantity", instructor.Schema.integer().range(1.0, 100.0)),
        instructor.Field.req("payment",
            instructor.Schema.enumeration(["cash", "card"]).default_str("cash")),
    ])
    let config = instructor.Config {
        model: "gpt-4o-mini",
        api_key: "sk-...", // read from your secret store, never commit a key
        max_retries: 3,
        temperature: .Some(0.0),
    }
    provide { http.Client.Host, instructor.Model.OpenAi(config) } {
        let order = instructor.extract_typed<Order>(
            schema,
            "order",
            "Hi, I'd like 2 printed kurtis please. Alex Carter, number 01000000000",
            config,
        )?
        std.sys.Stdio.write_out("$order\n")?
    }
}
```

If the model replies `{"phone": "1000000000", "quantity": 0, ...}`, the
validator collects every problem and the next request tells the model
exactly what to fix:

```text
- $.phone: string "1000000000" does not match pattern ^01[0-9]{9}$
- $.quantity: expected a number >= 1, got 0
```

After `max_retries` retries it fails with `instructor.Error.Validation`,
carrying all issues, the attempt count, and the last raw reply.

## API

Schemas (`instructor.Schema`):

- Constructors: `string()`, `integer()`, `number()`, `boolean()`,
  `enumeration(["a", "b"])`, `array(item_schema)`,
  `object([Field.req(name, schema), Field.opt(name, schema)])`,
  `optional(schema)` (also allows JSON `null`),
  presets `email()`, `url()`, `date()`, `uuid()`, `slug()`, `semver()`
- Refinements: `.describe(text)`, `.range(min, max)` (numbers),
  `.pattern(regex)` (strings), `.length(min, max)` (string characters /
  array items), `.check_str(fn)` — a plain function returning
  `.Some(message)` to reject; `.check_value(fn)` — whole-value /
  cross-field rule receiving `(value, Context)`. Refinements after
  `optional(...)` apply to the inner schema
- Defaults: `.default_str(v)`, `.default_int(v)`, `.default_bool(v)`,
  `.default_json(json_text)` — filled in when the field is missing
- `schema.to_json_schema()` — the JSON Schema text sent to the model

Extraction:

- `extract(schema, name, prompt, config) -> Outcome` — validated
  `std.json.Value`, JSON text (defaults filled), attempt count,
  cumulative `usage`, `finish_reason`
- `extract_list(item_schema, name, prompt, config)` /
  `extract_list_typed<T>(...)` — a list of fitting items
- `schema_errors(schema)` — schema mistakes, checked before any
  model call
- `extract_messages(schema, name, messages, config)` — full message list
- `extract_typed<T: std.Json>(schema, name, prompt, config) -> T` —
  decode into your own `@derive(std.Json)` struct
- `validate(schema, value) -> Vec<Issue>` and `validate_text(schema, text)`
  — the validator on its own, no model involved
- `apply_defaults(schema, value)` — fill schema defaults into a value
- `build_request_body(req)` / `parse_reply_content(body)` — building
  blocks for custom `Model` layers

Config (`instructor.Config`): `base_url` (default
`https://api.openai.com/v1`; any OpenAI-compatible **HTTPS** endpoint
works — Blood's `pkg/http` client rejects plain `http://`, so a local
server like Ollama needs an HTTPS proxy in front of it), `api_key`
(empty = no auth header), `model`, `max_retries` (default 3),
`mode`: `.JsonSchema` (strict `response_format`) or `.JsonObject`
(schema in the prompt, for endpoints without structured outputs),
`temperature` / `max_tokens` (`.None` = endpoint default),
`system_prompt` (extra instructions appended to the built-in system
message).

Transports are Blood services, so they swap cleanly:

- `instructor.Model.OpenAi(config)` — real HTTP via `pkg/http`;
  provide `http.Client.Host` in `main`
- `instructor.Model.Fake(["{...}", "{...}"])` — scripted replies for
  tests and examples, no network, no API key;
  `Model.FakeFull([Completion { ... }])` scripts usage/finish
  reasons too. `instructor.FakeCtrl` reports `calls()`, `prompts()`
  and `requests()` it saw. Custom layers return
  `instructor.Completion` (`Completion.text_only(text)` shortcut)
- Your own layer — see `examples/custom_transport.blood`

Errors are one typed enum, `instructor.Error`: `Transport`, `Http`
(status + body), `BadResponse`, `Validation` (issues + attempts +
last raw text), `Schema` (broken schema, raised before any model
call), `Budget` (token budget exceeded), `Incomplete` (reply cut
off at `max_tokens`).

## Examples

All examples run offline against the fake model:

```sh
blood run instructor.examples.order.main            # shop order from a messy chat message, retry + defaults
blood run instructor.examples.ticket.main           # support-ticket classification into a struct
blood run instructor.examples.robot.main            # robot command parsing with bounds
blood run instructor.examples.custom_transport.main # write your own Model layer
```

## Develop

```sh
blood test    # 47 tests, fake model only, no network
blood check
blood lint
```

## Contributing

⭐ **Star first:** please star this repository before contributing — a `star-gate` check blocks merging PRs from authors who have not starred. See [CONTRIBUTING.md](CONTRIBUTING.md).

Issues and PRs welcome — start with the
[good first issues](https://github.com/Zul-Qarnain/blood-instructor/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)
or the [full issue list](https://github.com/Zul-Qarnain/blood-instructor/issues).
Please keep example/test data obviously fake (phone numbers like
`01000000000`), run `blood check && blood lint && blood test` before
pushing, and note Blood is pre-alpha: pin versions, expect breakage.

## License

MIT © Mohammad Shihab Hossain
