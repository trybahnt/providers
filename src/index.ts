import { z } from "zod"
import { call, contribution, declaration, namedInput, webUrl, type Contribution } from "./schema.js"
export { call, contribution, declaration, manifest } from "./schema.js"
export type { Contribution, Operation } from "./schema.js"

export function validate(raw: unknown): Contribution {
  return contribution.parse(raw)
}

type Json = z.JSONType
type Row = Record<string, Json>
type Mapping = z.output<typeof declaration>
const document = z.record(z.string(), z.json())
const searchInput = z
  .strictObject({
    query: z.string().trim().min(1).max(500),
    minimum: z.int().min(1).max(10).default(1),
    limit: z.int().min(1).max(10).default(5),
  })
  .refine((value) => value.minimum <= value.limit, "minimum exceeds limit")
const result = z.strictObject({
  title: z.string().trim().min(1).max(1000),
  url: webUrl,
  snippet: z.string().trim().min(1).max(10000),
})
const extractInput = z.strictObject({ url: webUrl })
const article = z.string().trim().min(1).max(250000)

function select(row: Row, path: string[]): Json | undefined {
  let current: Json | undefined = row
  for (const key of path) {
    if (
      !current ||
      typeof current !== "object" ||
      Array.isArray(current) ||
      !Object.hasOwn(current, key)
    )
      return undefined
    current = current[key]
  }
  return current
}

function present(value: Json | undefined) {
  if (value == null) return false
  if (typeof value === "string") return !!value.trim()
  if (typeof value === "object") return Object.keys(value).length > 0
  return true
}

function usable(value: Json) {
  if (!present(value)) return false
  if (!value || typeof value !== "object" || Array.isArray(value)) return true
  return (
    value.success !== false &&
    !value.error &&
    value.items_count !== 0 &&
    (!Object.hasOwn(value, "items") || present(value.items))
  )
}

export class ReplayError extends Error {
  override name = "ReplayError"
}

function checkResponse(row: Row) {
  if (
    row.error ||
    row.error_message ||
    row.errorMessage ||
    (row.error_code && row.error_code !== "0") ||
    row.isPartial === true ||
    row.incomplete_results === true ||
    row.pending === true ||
    present(row.errors) ||
    row.success === false ||
    row.ok === false ||
    row.found === false
  )
    throw new ReplayError("The response reports failure or incomplete results")
}

function canonicalLink(value: string) {
  const url = new URL(value)
  url.hash = ""
  for (const name of Array.from(url.searchParams.keys()))
    if (name.startsWith("utm_") || name === "gclid" || name === "fbclid")
      url.searchParams.delete(name)
  return url.href
}

function search(entry: Extract<Mapping, { kind: "search" }>, input: Row, body: Row) {
  const { limit, minimum } = searchInput.parse(input)
  if (limit > entry.maxResults) throw new ReplayError("limit exceeds maxResults")
  const rows = z.array(document).min(1).max(100).parse(select(body, entry.results))
  const hits = new Map<string, z.output<typeof result>>()
  for (const row of rows) {
    checkResponse(row)
    const raw = row[entry.snippet]
    const hit = result.parse({
      title: row[entry.title],
      url: row[entry.url],
      snippet:
        entry.highlights || entry.snippetList ? z.array(z.string()).parse(raw).join(" ") : raw,
    })
    const url = canonicalLink(hit.url)
    if (hits.size < limit && !hits.has(url)) hits.set(url, { ...hit, url })
  }
  if (hits.size < minimum) throw new ReplayError("Too few distinct result URLs")
  return { results: [...hits.values()] }
}

function extract(entry: Extract<Mapping, { kind: "extract" }>, input: Row, body: Row) {
  const { url } = extractInput.parse(input)
  const requested = new URL(url).href
  if (entry.status) z.int().min(200).max(299).parse(select(body, entry.status))
  let item = body
  if (entry.results) {
    const matches = z.array(document).parse(select(body, entry.results))
    const match = matches.find(
      (row) => typeof row.url === "string" && URL.parse(row.url)?.href === requested,
    )
    if (!match) throw new ReplayError("No result matched the requested URL")
    checkResponse(match)
    item = match
  }
  let matched = !!entry.results
  for (const path of entry.sourceUrls ?? []) {
    const value = select(item, path)
    if (value === undefined) continue
    if (typeof value !== "string" || URL.parse(value)?.href !== requested)
      throw new ReplayError("Source URL mismatch")
    matched = true
  }
  if (entry.sourceUrls && !matched) throw new ReplayError("Missing source URL")
  return { url, text: article.parse(select(item, entry.text)) }
}

/** Validate the declared input and project a supplied JSON response without sending requests. */
export function replay(raw: unknown, request: unknown, response: unknown) {
  const entry = validate(raw)
  const { operation, input } = call.parse(request)
  const body = document.parse(response)
  checkResponse(body)
  if ("operations" in entry) {
    const op = entry.operations.find((candidate) => candidate.id === operation)
    if (!op) throw new ReplayError("Unknown operation")
    namedInput(op).parse(input)
    const data = select(body, op.resultPath)
    if (data === undefined || !(Array.isArray(data) ? data.some(usable) : usable(data)))
      throw new ReplayError("No usable data at resultPath")
    return { data }
  }
  if (entry.id !== operation) throw new ReplayError("Unknown operation")
  return entry.kind === "search" ? search(entry, input, body) : extract(entry, input, body)
}
