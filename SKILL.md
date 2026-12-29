---
name: blood-instructor
description: Structured LLM extraction in Blood — define an instructor.Schema, call instructor.extract / extract_typed with a Model layer (OpenAi for real endpoints, Fake for tests), and let validation-feedback retries fix bad replies. Use when a Blood program needs typed JSON out of an OpenAI-compatible model.
---

# blood-instructor

Package `instructor` (repo `Zul-Qarnain/blood-instructor`), pinned to
Blood 0.0.26. Blood is pre-alpha; its TLS is unaudited — no production
secrets.

## Install

```sh
blood pkg add github:Zul-Qarnain/blood-instructor@v0.3.0 --name instructor  # paste caps/grants lines, then:
blood pkg lock
```

## Core pattern

```blood
let schema = instructor.Schema.object([
    instructor.Field.req("name", instructor.Schema.string().length(1, 80)),
    instructor.Field.req("qty", instructor.Schema.integer().range(1.0, 100.0)),
    instructor.Field.opt("note", instructor.Schema.optional(instructor.Schema.string())),
])
provide { http.Client.Host, instructor.Model.OpenAi(instructor.Config {
    model: "gpt-4o-mini", api_key: key_from_secret_store, max_retries: 3,
}) } {
    let outcome = instructor.extract(schema, "order", prompt, instructor.Config { model: "gpt-4o-mini" })?
    // outcome.value: std.json.Value, outcome.text, outcome.attempts
}
```

- Typed struct instead: `@derive(std.Json) struct Order { ... }`, then
  `instructor.extract_typed<Order>(schema, "order", prompt, config)?`.
- `extract` needs `{ instructor.Model }` and fails `{ instructor.Error }`
  (`Transport` / `Http { status, body }` / `BadResponse` /
  `Validation { issues, attempts, last_text }` / `Schema` (broken
  schema, before any model call) / `Budget` / `Incomplete`).
  `outcome` carries `value`, `text`, `attempts`, cumulative `usage`,
  `finish_reason`. `extract_list`/`extract_list_typed<T>` for lists.
- Schema builders: `string/integer/number/boolean/enumeration([...])/
  array(s)/object([Field.req/Field.opt])/optional(s)`, presets
  `email()/url()/date()/uuid()/slug()/semver()`, refined with `.describe`, `.range`, `.pattern`,
  `.length` (characters), `.check_str(fn)` where `fn` is a plain named
  `fn(str) -> Option<str>` (`.Some(msg)` rejects; stored functions
  cannot capture). Defaults: `.default_str/.default_int/.default_bool/
  .default_json` fill missing fields; `outcome.text` has defaults
  applied. Optional fields are sent required-but-nullable for strict
  structured-output mode; missing or null both validate.
- Unknown object fields are validation errors. All issues are collected
  and fed back to the model each retry; `max_retries` counts retries
  after the first attempt.
- `Config.mode`: `.JsonSchema` (default), `.Tools` (forced tool call),
  `.JsonObject`, `.MdJson`. Presets `Config.openai/groq/openrouter/
  together/deepseek(model, key)`. `Config.token_budget`, `retry`
  (transport backoff), `on_event` hook, `context` for
  `.check_value(fn)` cross-field rules. Custom `Model` layers return
  `instructor.Completion` (`Completion.text_only(text)` shortcut);
  `Model.FakeFull` scripts usage/finish reasons in tests.
  `Config.temperature`/`max_tokens` are `Option`s (`.None` = endpoint
  default); `Config.system_prompt` appends extra instructions.
  Code fences/prose around the JSON reply are stripped automatically.
  `Config.base_url` accepts any OpenAI-compatible HTTPS endpoint
  (plain `http://` is rejected by `pkg/http`, so local Ollama needs an
  HTTPS proxy); empty `api_key` sends no auth header.

## Tests

No network, no key: provide the fake and script the replies.

```blood
provide { instructor.Model.Fake(["{\"qty\":0}", "{\"qty\":2}"]) } {
    let outcome = instructor.extract(schema, "order", "hi", instructor.Config { model: "fake" })?
    assert outcome.attempts == 2
    assert instructor.FakeCtrl.calls() == 2
    assert instructor.FakeCtrl.prompts()[1].contains("$.qty")
}
```

Validator alone: `instructor.validate(schema, value)` /
`instructor.validate_text(schema, text)` return `Vec<instructor.Issue>`
(empty = fits); `instructor.issues_text(issues)` renders them for a prompt.
