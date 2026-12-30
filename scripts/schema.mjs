import { writeFile } from "node:fs/promises"
import { z } from "zod"
import { contribution } from "../dist/index.js"

const schema = z.toJSONSchema(contribution, { io: "input" })
await writeFile(
  new URL("../dist/schema.json", import.meta.url),
  JSON.stringify(schema, null, 2) + "\n",
)
