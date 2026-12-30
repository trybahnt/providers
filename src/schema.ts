import { z } from "zod"

const supplier = z
  .string()
  .regex(/^[a-z][a-z0-9_-]{0,48}$/u)
  .refine((name) => name !== "native", "Reserved provider ID")
const id = z
  .string()
  .max(160)
  .regex(/^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+@[1-9][0-9]*$/u, "Expected provider.name@1")
  .refine((value) => supplier.safeParse(value.split(".")[0]).success, "Invalid provider ID")

const blockedFields = new Set([
  "constructor",
  "prototype",
  "__proto__",
  "auth",
  "authorization",
  "bearer",
  "key",
  "cookie",
  "cookies",
  "token",
  "secret",
  "session",
  "headers",
  "proxy",
  "proxy_url",
  "endpoint",
  "callback",
  "callback_url",
  "webhook",
  "webhook_url",
  "javascript",
  "custom_js",
  "custom_headers",
  "client-id",
  "authkey",
  "sessionid",
  "session_id",
  "session_token",
  "sessiontoken",
  "appsecret",
  "postback",
  "postback_url",
  "pingback_url",
  "raw",
  "raw_html",
  "html",
  "output",
  "output_format",
  "async",
  "enable_javascript",
  "useragent",
  "set_cookies",
  "auth-id",
  "api_key_override",
  "proxy_address",
  "proxy_type",
  "proxy_country",
  "proxyconfig",
  "proxyconfiguration",
  "personal_data",
  "personaldata",
])
function publicField(name: string) {
  return (
    !blockedFields.has(name.toLowerCase()) &&
    !/(?:api[-_]?(?:key|token|secret)|auth[-_]?token|access[-_]?(?:key|token)|password|credential|client[-_]?secret)$/iu.test(
      name,
    )
  )
}
const field = z
  .string()
  .regex(/^[a-zA-Z_][a-zA-Z0-9_-]{0,79}(?:\.[a-zA-Z][a-zA-Z0-9_-]{0,31})?$/u)
  .refine((name) => name.split(".").every(publicField), "Reserved field")
const key = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/u)
  .refine(publicField, "Reserved field")
const path = z.array(key).min(1).max(5)

function publicURL(value: string) {
  const url = URL.parse(value)
  if (!url) return false
  return (
    !url.username &&
    !url.password &&
    !url.port &&
    !url.hostname.endsWith(".internal") &&
    !url.hostname.endsWith(".local")
  )
}
const endpoint = z
  .url({ protocol: /^https$/u, hostname: z.regexes.domain })
  .refine(
    (value) => publicURL(value) && !value.includes("?") && !value.includes("#"),
    "Use an HTTPS endpoint without credentials, port, query or fragment",
  )
export const webUrl = z
  .url({ protocol: /^https?$/u, hostname: z.regexes.domain })
  .max(2048)
  .refine(publicURL, "Expected a public web URL")

const scalar = z.enum([
  "string",
  "integer",
  "number",
  "boolean",
  "country",
  "date",
  "segment",
  "csv",
])
const scalars = {
  string: z.string().trim().min(1).max(4096),
  integer: z.int(),
  number: z.number(),
  boolean: z.boolean(),
  country: z.string().regex(/^[a-zA-Z]{2}$/u),
  date: z.iso.date(),
  segment: z
    .string()
    .max(256)
    .regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/u),
  csv: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(256)
        .refine((value) => !value.includes(",")),
    )
    .min(1)
    .max(100),
} satisfies Record<z.infer<typeof scalar>, z.ZodType>
const limits = z.union([
  z.strictObject({ values: z.array(z.string().trim().min(1).max(512)).min(1).max(256) }),
  z
    .strictObject({ minimum: z.number().optional(), maximum: z.number().optional() })
    .refine(
      ({ minimum, maximum }) =>
        minimum === undefined ? maximum !== undefined : maximum === undefined || minimum <= maximum,
      "Specify an ordered numeric range",
    ),
])
const route = z
  .string()
  .max(512)
  .regex(
    /^(?:\/(?:[a-zA-Z0-9_-][a-zA-Z0-9_.~-]*|\{[a-zA-Z_][a-zA-Z0-9_]*\}(?:\.json)?))+$/u,
    "Expected an absolute path such as /v1/current or /v1/cities/{city}",
  )
const method = z.enum(["GET", "POST"])
const unit = z.literal("request")
// Reject reserved keys before parsing a record. Zod otherwise discards __proto__.
function record<T extends z.ZodType>(schema: T) {
  return z.preprocess((raw: z.input<T>) => {
    if (raw !== null && raw !== undefined && Object.hasOwn(raw, "__proto__")) return null
    return raw
  }, schema)
}
const operation = z
  .strictObject({
    id,
    resource: z
      .enum([
        "Web",
        "Companies",
        "People",
        "Jobs",
        "Social",
        "Media",
        "Finance",
        "Advertising",
        "Places",
        "Shopping",
        "Messaging",
        "Developer",
        "Public data",
        "Procurement",
        "Property",
        "Vehicles",
        "Shipping",
        "Other",
      ])
      .optional(),
    description: z.string().trim().min(1).max(220).optional(),
    method,
    path: route,
    params: record(z.record(field, scalar)),
    required: z.array(field),
    anyOf: z.array(field).min(2).optional(),
    constraints: record(z.record(field, limits)).optional(),
    resultPath: z.array(field).min(1).max(6),
  })
  .superRefine((op, ctx) => {
    const required = new Set(op.required)
    const names = [...op.required, ...(op.anyOf ?? [])]
    if (
      Object.keys(op.params).length > 100 ||
      new Set(names).size !== names.length ||
      names.some((name) => !Object.hasOwn(op.params, name))
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Use at most 100 parameters. Required and alternative names must be declared, distinct and disjoint.",
      })
    const slots = new Set(Array.from(op.path.matchAll(/\{(\w+)\}/gu), (match) => match[1]))
    for (const name of slots) {
      if (
        !name ||
        op.method !== "GET" ||
        !required.has(name) ||
        op.params[name] !== (name === "country" ? "country" : "segment")
      )
        ctx.addIssue({
          code: "custom",
          path: ["path"],
          message: "A path variable needs a required GET segment or country",
        })
    }
    for (const [name, type] of Object.entries(op.params)) {
      if (type === "segment" && !slots.has(name))
        ctx.addIssue({ code: "custom", path: ["params", name], message: "Unused path segment" })
    }
    for (const [name, bound] of Object.entries(op.constraints ?? {})) {
      const type = op.params[name]
      if ("values" in bound ? type !== "string" : type !== "integer" && type !== "number")
        ctx.addIssue({
          code: "custom",
          path: ["constraints", name],
          message: "Expected a matching string or numeric parameter",
        })
    }
  })
export type Operation = z.output<typeof operation>

export function namedInput(op: Operation) {
  const required = new Set(op.required)
  const parameters: Record<string, z.ZodType> = {}
  for (const [name, type] of Object.entries(op.params)) {
    const limit = op.constraints?.[name]
    let schema: z.ZodType = scalars[type]
    if (limit && "values" in limit) schema = z.enum(limit.values)
    else if (limit) {
      let numeric = type === "integer" ? z.int() : z.number()
      if (limit.minimum !== undefined) numeric = numeric.min(limit.minimum)
      if (limit.maximum !== undefined) numeric = numeric.max(limit.maximum)
      schema = numeric
    }
    parameters[name] = required.has(name) ? schema : schema.optional()
  }
  return z
    .strictObject(parameters)
    .refine(
      (value) => !op.anyOf || op.anyOf.some((name) => Object.hasOwn(value, name)),
      "Missing an alternative parameter",
    )
}

export const manifest = z
  .strictObject({
    format: z.literal(1),
    provider: supplier,
    origin: endpoint.refine(
      (value) => value === URL.parse(value)?.origin,
      "Use the origin alone, without a path or trailing slash",
    ),
    auth: z.enum(["bearer", "basic", "x-api-key", "x-api-token"]),
    protocol: z.literal("json"),
    unit,
    operations: z.array(operation).min(1),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>()
    for (const [index, op] of value.operations.entries()) {
      if (!op.id.startsWith(value.provider + ".") || seen.has(op.id))
        ctx.addIssue({
          code: "custom",
          path: ["operations", index, "id"],
          message: "Foreign or duplicate operation ID",
        })
      seen.add(op.id)
    }
  })

const mapped = {
  id,
  endpoint,
  unit,
  auth: z.enum(["bearer", "subscription-token", "x-api-key"]).default("bearer"),
}
const search = z
  .strictObject({
    ...mapped,
    kind: z.literal("search"),
    method: method.default("POST"),
    query: key,
    count: key.nullable(),
    maxResults: z.int().min(1).max(100),
    results: path,
    title: key,
    url: key,
    snippet: key,
    snippetList: z.literal(true).optional(),
    queryList: z.literal(true).optional(),
    countIn: key.optional(),
    highlights: z.boolean().default(false),
  })
  .superRefine((entry, ctx) => {
    const fields = [entry.query, entry.count, entry.countIn]
    if (
      entry.count === entry.query ||
      entry.countIn === entry.query ||
      (entry.count === null && entry.countIn) ||
      (entry.highlights && fields.includes("contents")) ||
      new Set([entry.title, entry.url, entry.snippet]).size !== 3
    )
      ctx.addIssue({
        code: "custom",
        message: "Use distinct request fields and distinct result fields",
      })
    if (entry.method === "GET" && (entry.queryList || entry.countIn || entry.highlights))
      ctx.addIssue({
        code: "custom",
        path: ["method"],
        message: "Nested request options require POST",
      })
  })
const extract = z
  .strictObject({
    ...mapped,
    kind: z.literal("extract"),
    url: key,
    multiple: z.boolean(),
    text: path,
    results: path.optional(),
    status: path.optional(),
    sourceUrls: z.array(path).min(1).max(4).optional(),
    liveMarkdown: z.boolean().default(false),
    content: z.enum(["text", "full_content"]).optional(),
  })
  .refine(
    (entry) =>
      !(entry.liveMarkdown && (entry.content || ["formats", "maxAge"].includes(entry.url))) &&
      (!entry.content || entry.url !== (entry.content === "text" ? "text" : "advanced_settings")),
    "Extraction fields must not overwrite one another",
  )

export const declaration = z.discriminatedUnion("kind", [search, extract])
export const contribution = z.union([manifest, declaration])
export type Contribution = z.output<typeof contribution>
export const call = z.strictObject({ operation: id, input: record(z.record(z.string(), z.json())) })
