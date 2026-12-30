#!/usr/bin/env node
import { readFile, copyFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { z } from "zod"
import { replay, validate } from "../dist/index.js"

const help = `Bahnt provider kit

  bahnt-provider example weather|search|extract NEW_DIRECTORY
  bahnt-provider check DECLARATION.json
  bahnt-provider replay DECLARATION.json REQUEST.json RESPONSE.json
  bahnt-provider schema

All commands run locally. Only use synthetic fixtures.`

async function read(file) {
  const text = await readFile(file, "utf8")
  try {
    return JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error("Invalid JSON")
    throw error
  }
}

async function run([command, ...args]) {
  if (!command || command === "--help" || command === "-h") return help
  if (command === "check" && args.length === 1) {
    const entry = validate(await read(args[0]))
    return { operations: "operations" in entry ? entry.operations.map((op) => op.id) : [entry.id] }
  }
  if (command === "replay" && args.length === 3)
    return replay(...(await Promise.all(args.map(read))))
  if (command === "schema" && !args.length)
    return read(new URL("../dist/schema.json", import.meta.url))
  if (
    command === "example" &&
    args.length === 2 &&
    ["weather", "search", "extract"].includes(args[0])
  ) {
    const [name, destination] = args
    await mkdir(destination)
    for (const suffix of ["", ".request", ".success", ".failure"]) {
      const file = name + suffix + ".json"
      await copyFile(new URL("../examples/" + file, import.meta.url), join(destination, file))
    }
    return "Created " + name + " example"
  }
  throw new Error(help)
}

try {
  const value = await run(process.argv.slice(2))
  console.log(typeof value === "string" ? value : JSON.stringify(value, null, 2))
} catch (error) {
  if (error instanceof z.ZodError) console.error(z.prettifyError(error))
  else if (error?.code === "EEXIST") console.error("Choose a new example directory.")
  else if (error?.code === "ENOENT") console.error("File or directory not found.")
  else console.error(error.message)
  process.exitCode = 1
}
