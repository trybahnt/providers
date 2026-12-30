# Preparing a contribution

Choose a declaration format, provide a request and try both success and failure cases. Each input is a separate JSON file. Keep real integrations in your private workspace. Use only invented records and public example domains in public discussions.

## Named reads

Start with [weather.json](examples/weather.json). Choose a lowercase provider name, a fixed HTTPS origin without a trailing slash, and an authentication scheme of `bearer`, `basic`, `x-api-key` or `x-api-token`. Include the scheme name only. Keep `format` at 1, `protocol` at `json` and `unit` at `request`.

1. Give every operation a unique ID, such as `example.weather.current@1`. The first part must match the provider. Increase the major version for incompatible changes.
2. Declare a GET or a read-only JSON POST. Set a fixed path with no query string. For GET, each `{name}` slot needs a required `segment` parameter, or a two-letter `country` parameter for `{country}`.
3. Map each entry in `params` to `string`, `integer`, `number`, `boolean`, `date`, `country`, `segment` or `csv`. Dates use YYYY-MM-DD. A CSV argument is an array of strings without embedded commas.
4. List mandatory parameters under `required`. For alternatives, list at least two distinct optional fields under `anyOf`. At least one must appear in a request. Use `constraints` for numeric bounds or a list of string values.
5. Set `resultPath` to the sequence of object keys leading to the public value. The entire selected value is returned inside `data`. Check that this value has no private fields.

For example, to accept forecasts for one to seven days in two cities, add this property to the forecast operation.

```json
{
  "constraints": {
    "days": { "minimum": 1, "maximum": 7 },
    "city": { "values": ["Eastmere", "Westmere"] }
  }
}
```

## Search and extraction

Mapped declarations describe one read. Set `id`, an HTTPS `endpoint` with no query or fragment, and `unit` set to `request`. The authentication scheme defaults to `bearer`. The other options are `x-api-key` and `subscription-token`.

**Search.** In [search.json](examples/search.json), `query` and `count` name the provider’s request fields. Use `null` for a fixed first page. Set the largest supported result count in `maxResults`. A search request includes `query`, an optional `limit` of 1–10 (default 5) and a `minimum` of 1–10 (default 1). The minimum cannot exceed the limit. The limit cannot exceed the declared maximum.

Set `results` to the path of an array. Map each row’s title, URL and snippet to distinct field names. Use `snippetList` for arrays of text. POST is the default method. Use GET for simple query parameters. Replay removes common tracking parameters and fragments before counting distinct links.

**Extraction.** In [extract.json](examples/extract.json), `url` names the request field and `multiple` indicates whether the endpoint expects a one-element array. The caller supplies one URL. Set `text` to the path of the article. When a response contains a list, declare its path in `results` and include a matching `url` in the selected item. An optional `status` path must point to a successful HTTP status code. When supplied, `sourceUrls` lists paths to evidence in the selected item. Contradictory evidence fails replay.

## Private review

Run `check`, replay a successful case, and confirm a realistic failure is rejected. When submissions open, send the declaration and synthetic examples through your team’s private Bahnt provider dashboard. Never submit credentials, customer payloads, executable code or live response captures as fixtures.

Bahnt checks ownership, existing operation IDs, destinations, behaviour, permissions and pricing. An approved version stays live while a change is reviewed. Passing validation alone grants no access or automatic routing.

## Contributing to the kit

Use Node.js 22.12+ and Bun with the checked-in lockfile.

```sh
bun install --frozen-lockfile --ignore-scripts
npm test
node bin/cli.mjs check examples/search.json
node bin/cli.mjs replay examples/search.json examples/search.request.json examples/search.success.json
```

Edit schemas in `src/schema.ts`. The build generates the package’s JSON Schema. Include tests for successful and rejected cases. Keep public reports and patches synthetic.
