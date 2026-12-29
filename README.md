# blood-instructor

**The problem:** an LLM replies with messy text, but your app needs exact
fields — a name, a phone number, a quantity — in an exact shape.

**What this does:** you define the shape once. The model fills it in. If
the reply has the wrong shape (missing field, bad phone format, quantity
0), blood-instructor automatically asks again, telling the model exactly
what was wrong, until the reply fits or retries run out. Your code only
ever receives data that matches your shape.

Messy chat message in (all example data in this repo is fake):

```text
vai 2 ta printed kurti lagbe, Rahim Uddin, number 01000000000
```

Clean, checked data out:

```json
{ "customer": "Rahim Uddin", "phone": "01000000000",
  "product": "printed kurti", "quantity": 2 }
```

Structured extraction for LLM agents in [Blood](https://github.com/anomalyco/blood),
inspired by Python's Instructor library.

> **Pre-alpha warning:** Blood itself is early pre-alpha with no backward
> compatibility before 1.0, and its TLS/crypto are unaudited. Do not use
> this package (or Blood's TLS) for production secrets or payments yet.
> This package is pinned to Blood **0.0.26**.

## Install

```sh
blood pkg add Zul-Qarnain/instructor
```

`blood pkg add` prints the capability lines this package needs (it depends
on the official `http` and `regex` packages); paste them into your
`package.blood`, then run `blood pkg lock`.

Directly from Git instead:

```sh
blood pkg add github:Zul-Qarnain/blood-instructor@v0.1.0
```

## Quickstart

```blood
namespace app

@derive(std.Json, std.Show)
struct Order {
    customer: str,
    phone: str,
    product: str,
    quantity: u64,
}

pub fn main() fails { instructor.Error, std.sys.IoError } {
    let schema = instructor.Schema.object([
        instructor.Field.req("customer", instructor.Schema.string().length(1, 80)),
        instructor.Field.req("phone", instructor.Schema.string().pattern("^01[0-9]{9}$")),
        instructor.Field.req("product", instructor.Schema.string()),
        instructor.Field.req("quantity", instructor.Schema.integer().range(1.0, 100.0)),
    ])
    provide { http.Client.Host, instructor.Model.OpenAi(instructor.Config {
        model: "gpt-4o-mini",
        api_key: "sk-...", // read from your secret store, never commit a key
        max_retries: 3,
    }) } {
        let order = instructor.extract_typed<Order>(
            schema,
            "order",
            "vai 2 ta printed kurti lagbe, Rahim Uddin, number 01000000000",
            instructor.Config { model: "gpt-4o-mini" },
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
  `optional(schema)` (also allows JSON `null`)
- Refinements: `.describe(text)`, `.range(min, max)` (numbers),
  `.pattern(regex)` (strings), `.length(min, max)` (strings/arrays),
  `.check_str(fn)` — a plain function returning `.Some(message)` to reject
- `schema.to_json_schema()` — the JSON Schema text sent to the model

Extraction:

- `extract(schema, name, prompt, config) -> Outcome` — validated
  `std.json.Value`, raw text, attempt count
- `extract_messages(schema, name, messages, config)` — full message list
- `extract_typed<T: std.Json>(schema, name, prompt, config) -> T` —
  decode into your own `@derive(std.Json)` struct
- `validate(schema, value) -> Vec<Issue>` and `validate_text(schema, text)`
  — the validator on its own, no model involved

Config (`instructor.Config`): `base_url` (default
`https://api.openai.com/v1`; any OpenAI-compatible **HTTPS** endpoint
works — Blood's `pkg/http` client rejects plain `http://`, so a local
server like Ollama needs an HTTPS proxy in front of it), `api_key`
(empty = no auth header), `model`,
`max_retries` (default 3), `mode`: `.JsonSchema` (strict
`response_format`) or `.JsonObject` (schema in the prompt, for endpoints
without structured outputs).

Transports are Blood services, so they swap cleanly:

- `instructor.Model.OpenAi(config)` — real HTTP via `pkg/http`;
  provide `http.Client.Host` in `main`
- `instructor.Model.Fake(["{...}", "{...}"])` — scripted replies for
  tests and examples, no network, no API key. `instructor.FakeCtrl`
  reports `calls()` and the `prompts()` it saw

Errors are one typed enum, `instructor.Error`: `Transport`, `Http`
(status + body), `BadResponse`, `Validation` (issues + attempts +
last text).

## Examples

All examples run offline against the fake model:

```sh
blood run instructor.examples.order.main    # shop order from a messy chat message, with a retry
blood run instructor.examples.ticket.main   # support-ticket classification into a struct
blood run instructor.examples.robot.main    # robot command parsing with bounds
```

## Develop

```sh
blood test    # 10 tests, fake model only, no network
blood check
blood lint
```

## Inspiration

The concept — schema-first extraction with validation-feedback retries —
is inspired by the Python [Instructor](https://github.com/567-labs/instructor)
library. This is an original implementation for Blood; no Instructor code
was copied.

## License

MIT © Mohammad Shihab Hossain
