import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

test("a provider can start with an example, check it and replay both outcomes", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "bahnt-kit-"))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const cli = fileURLToPath(new URL("../bin/cli.mjs", import.meta.url))
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", env: {} })
  assert.equal(run("example", "weather", "demo").status, 0)
  assert.equal(run("example", "weather", "demo").status, 1)
  const file = "demo/weather.json"
  const check = run("check", file)
  assert.equal(check.status, 0, check.stderr)
  assert.deepEqual(JSON.parse(check.stdout).operations, [
    "example.weather.current@1",
    "example.weather.forecast@1",
  ])
  const success = run("replay", file, "demo/weather.request.json", "demo/weather.success.json")
  assert.equal(success.status, 0, success.stderr)
  assert.deepEqual(JSON.parse(success.stdout), { data: { sky: "clear", temperature: 17 } })
  const failure = run("replay", file, "demo/weather.request.json", "demo/weather.failure.json")
  assert.equal(failure.status, 1)
  assert.match(failure.stderr, /resultPath/)
  assert.equal(failure.stdout, "")
  writeFileSync(join(cwd, "bad.json"), "{synthetic data")
  assert.equal(run("check", "bad.json").stderr.trim(), "Invalid JSON")
  assert.equal(run("check", "missing.json").status, 1)
  assert.equal(run("example", "../other", "any").status, 1)
  assert.equal(run("unknown").status, 1)
  assert.ok(JSON.parse(run("schema").stdout).anyOf)
})
