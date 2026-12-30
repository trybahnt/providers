import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { z } from "zod"
import { call, contribution, replay, ReplayError, validate } from "@bahnt/provider-kit"
import schema from "@bahnt/provider-kit/schema.json" with { type: "json" }

const load = (name) =>
  JSON.parse(readFileSync(new URL("../examples/" + name + ".json", import.meta.url)))
const weather = load("weather")
const search = load("search")
const extract = load("extract")
const current = weather.operations[0]

test("the published JSON Schema is the input contract", () => {
  assert.deepEqual(schema, z.toJSONSchema(contribution, { io: "input" }))
})

for (const name of ["weather", "search", "extract"]) {
  test(name + " examples replay without a transport and reject a failed response", (t) => {
    const fetch = t.mock.method(globalThis, "fetch", () =>
      assert.fail("Unexpected network request"),
    )
    const definition = load(name)
    const request = load(name + ".request")
    const reply = load(name + ".success")
    assert.ok(validate(definition))
    assert.ok(replay(definition, request, reply))
    assert.throws(() => replay(definition, request, load(name + ".failure")))
    assert.throws(
      () => replay(definition, { ...request, operation: "example.missing@1" }, reply),
      ReplayError,
    )
    assert.throws(() => replay(definition, request, { ...reply, success: false }), ReplayError)
    assert.equal(fetch.mock.callCount(), 0)
  })
}

test("invalid destinations are validation failures, including malformed URLs", () => {
  for (const origin of [
    "invalid",
    "http://demo.example.com",
    "https://localhost",
    "https://demo.internal",
    "https://demo.example.com:8443",
    "https://user@demo.example.com",
    "https://demo.example.com?q=1",
    "https://127.0.0.1",
    "https://demo.example.com#anchor",
  ]) {
    assert.equal(contribution.safeParse({ ...weather, origin }).success, false)
    assert.equal(contribution.safeParse({ ...search, endpoint: origin }).success, false)
  }
  assert.equal(contribution.safeParse({ ...weather, origin: weather.origin + "/" }).success, false)
})

test("the declaration cannot grant permissions, supply credentials or set commercial terms", () => {
  for (const entry of [weather, search, extract]) {
    for (const extra of [
      { secret: "example" },
      { price: 0 },
      { customerKeyOnly: true },
      { namedOperation: current.id },
    ])
      assert.throws(() => validate({ ...entry, ...extra }), z.ZodError)
  }
  for (const field of [
    "constructor",
    "prototype",
    "nested.apiKey",
    "Authorization",
    "token",
    "callback_url",
    "password",
    "__proto__",
  ]) {
    assert.throws(
      () =>
        validate({
          ...weather,
          operations: [{ ...current, params: { ...current.params, [field]: "string" } }],
        }),
      z.ZodError,
    )
  }
  assert.equal(
    call.safeParse({ operation: current.id, input: JSON.parse('{"__proto__":true}') }).success,
    false,
  )
})

test("named reads reject foreign or duplicate IDs, unsafe paths and inconsistent parameters", () => {
  assert.throws(() => validate({ ...weather, operations: [current, current] }), /duplicate/)
  for (const changes of [
    { id: "other.current@1" },
    { id: "example.current@0" },
    { method: "DELETE" },
    { path: "/v1/../current" },
    { path: "/v1/{city}" },
    { path: "/v1/current?city=Eastmere" },
    { required: ["noSuchInput"] },
    { required: ["city", "city"] },
    { resultPath: [] },
    { constraints: { city: { minimum: 2 } } },
    { anyOf: ["city", "metric"] },
  ])
    assert.throws(
      () => validate({ ...weather, operations: [{ ...current, ...changes }] }),
      z.ZodError,
    )
})

test("project one named output, validating the selected operation's input", () => {
  const request = load("weather.request")
  const reply = load("weather.success")
  assert.deepEqual(replay(weather, request, reply), { data: reply.result.conditions })
  for (const input of [
    {},
    { city: " " },
    { city: "Eastmere", metric: "yes" },
    { city: "Eastmere", unexpected: 4 },
  ])
    assert.throws(() => replay(weather, { ...request, input }, reply), z.ZodError)
  for (const data of [0, false])
    assert.deepEqual(replay(weather, request, { result: { conditions: data } }), { data })
  for (const data of [null, " ", {}, [null], { error: true }])
    assert.throws(() => replay(weather, request, { result: { conditions: data } }), ReplayError)
})

test("numeric bounds, alternative fields and path parameters constrain calls", () => {
  const forecast = { ...weather.operations[1], constraints: { days: { minimum: 1, maximum: 7 } } }
  const entry = { ...weather, operations: [forecast] }
  const reply = { result: { forecast: ["clear"] } }
  const run = (days) =>
    replay(entry, { operation: forecast.id, input: { city: "Eastmere", days } }, reply)
  assert.deepEqual(run(1), { data: ["clear"] })
  for (const value of [0, 2.5, 8]) assert.throws(() => run(value), z.ZodError)
  const op = {
    ...current,
    params: { station: "segment", city: "string", region: "string" },
    required: ["station"],
    path: "/stations/{station}",
    anyOf: ["city", "region"],
  }
  const select = (input) =>
    replay({ ...weather, operations: [op] }, { operation: op.id, input }, load("weather.success"))
  assert.ok(select({ station: "north", region: "West" }))
  assert.throws(() => select({ station: "north" }), z.ZodError)
  assert.throws(() => select({ station: "../south", city: "West" }), z.ZodError)
})

test("mapped searches deduplicate links before enforcing the requested minimum", () => {
  const request = load("search.request")
  const reply = load("search.success")
  const output = replay(search, request, reply)
  assert.deepEqual(
    output.results.map((row) => row.url),
    ["https://guide.example.com/eastmere", "https://guide.example.com/times"],
  )
  assert.equal(output.results[0].title, "Eastmere station")
  const searchFor = (limit, minimum) =>
    replay(search, { ...request, input: { ...request.input, limit, minimum } }, reply)
  assert.equal(searchFor(1, 1).results.length, 1)
  assert.throws(() => searchFor(3, 3), /distinct/)
  assert.throws(() => searchFor(6, 1), /maxResults/)
  assert.throws(() => searchFor(1, 2), z.ZodError)
  assert.throws(() => validate({ ...search, query: search.count }), z.ZodError)
  assert.throws(() => validate({ ...search, queryList: true }), z.ZodError)
  assert.throws(() => replay(search, request, { ...reply, pending: true }), ReplayError)
})

test("extract requires matching source evidence and successful status when specified", () => {
  const request = load("extract.request")
  const response = load("extract.success")
  assert.deepEqual(replay(extract, request, response), {
    url: request.input.url,
    text: response.page.article,
  })
  assert.throws(() => replay(extract, request, { ...response, statusCode: 404 }), z.ZodError)
  assert.throws(
    () => replay(extract, request, { ...response, page: { article: "Unverified" } }),
    /Missing source/,
  )
  const list = { ...extract, results: ["pages"] }
  const page = { url: request.input.url, ...response }
  assert.equal(
    replay(list, request, { statusCode: 200, pages: [page] }).text,
    response.page.article,
  )
  assert.throws(() => replay(list, request, { statusCode: 200, pages: [] }), /matched/)
})
