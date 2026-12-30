# Bahnt provider kit

Test a read-only endpoint with a JSON declaration and sample responses. Replay shows exactly which fields an agent would receive. Validation and replay run locally without an account, API key or network request.

## Try it from source

Use Node.js 22.12 or newer and Bun. Clone the repository and build the CLI with the locked dependencies.

```sh
git clone https://github.com/trybahnt/providers.git
cd providers
bun install --frozen-lockfile --ignore-scripts
npm test
```

Copy the weather example to a new directory, validate its declaration and replay a sample response.

```sh
node bin/cli.mjs example weather demo
node bin/cli.mjs check demo/weather.json
node bin/cli.mjs replay demo/weather.json demo/weather.request.json demo/weather.success.json
```

The weather response contains conditions and a station ID. The declaration selects only the conditions with `"resultPath": ["result", "conditions"]`.

```json
{
  "data": {
    "sky": "clear",
    "temperature": 17
  }
}
```

Swap in `demo/weather.failure.json` to see the check reject an empty result. The CLI exits with status 1 on an invalid declaration, input or response. Only use invented fixture data. The selected output is printed to the terminal.

## Choose a format

| Example                          | Use it for                       | What replay checks                                |
| -------------------------------- | -------------------------------- | ------------------------------------------------- |
| [weather](examples/weather.json) | One or more named reads          | Required parameters, types and selected data      |
| [search](examples/search.json)   | A list of pages matching a query | Titles, snippets, distinct links and result count |
| [extract](examples/extract.json) | Text from one URL                | Status and source URL evidence when declared      |

For each example, run `node bin/cli.mjs example NAME NEW_DIRECTORY` to copy a declaration, a request and two sample responses. Use a different directory for each. See [Preparing a contribution](CONTRIBUTING.md) for the field rules and review process.

## Use from code

After building the kit and creating the weather example, save the following as `replay.mjs` in the repository root. Run it with `node replay.mjs`. The import resolves to the local build.

```js
import { readFile } from "node:fs/promises"
import { validate, replay } from "@bahnt/provider-kit"

const read = async (name) => JSON.parse(await readFile(name, "utf8"))
const declaration = validate(await read("demo/weather.json"))
const request = await read("demo/weather.request.json")
const response = await read("demo/weather.success.json")
console.log(replay(declaration, request, response))
```

- `validate(value)` returns the parsed contribution, including default values. Use `contribution.safeParse(value)` if you prefer a result object. The package also exports the `manifest`, `declaration` and `call` Zod schemas.
- `replay(declaration, request, response)` checks the declared input and projects a supplied JSON response. It throws a Zod validation error for malformed data or a `ReplayError` for a failed operation or result.
- `node bin/cli.mjs schema > provider.schema.json` emits a JSON Schema for editor completion. The same schema is exported at `@bahnt/provider-kit/schema.json`. Run `check` for rules involving multiple fields.

## Submit privately

Keep real integrations private. When submissions open, use your organisation’s Bahnt provider dashboard for declarations and synthetic test cases. Use public issues and pull requests only for toolkit improvements. Never include credentials, customer data or captured responses.

Offline checks do not connect to your endpoint, verify domain ownership or grant a listing. Bahnt reviews new integrations and changes to their behaviour or permissions separately.

[MIT licence](LICENSE)
