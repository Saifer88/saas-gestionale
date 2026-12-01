#!/usr/bin/env node
// Lists the endpoints mocked in src/mocks/handlers that are missing from the OpenAPI snapshot
// (openapi/openapi.json) and are not mentioned in BACKEND_GAPS.md. Exit 1 if there is any.
// A gap counts as mentioned when BACKEND_GAPS.md contains "METHOD /api/path" (path params as {name}).
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const handlersDir = join(root, 'src/mocks/handlers')
const openapi = JSON.parse(readFileSync(join(root, 'openapi/openapi.json'), 'utf8'))
const gapsDoc = readFileSync(join(root, 'BACKEND_GAPS.md'), 'utf8')

const handlerPattern = /http\.(get|post|put|patch|delete)\(\s*`\$\{API\}([^`]*)`/g
/** "/clients/:id/restore" -> "/api/clients/{}/restore" (param names do not matter). */
const normalize = (path) => path.replace(/\{[^}]+\}|:[A-Za-z0-9_]+/g, '{}')

const documented = new Set()
for (const [path, operations] of Object.entries(openapi.paths ?? {})) {
  for (const method of Object.keys(operations)) {
    documented.add(`${method.toUpperCase()} ${normalize(path)}`)
  }
}

const mentioned = new Set()
for (const match of gapsDoc.matchAll(/\b(GET|POST|PUT|PATCH|DELETE)\s+(\/api\/[^\s`?|]*)/g)) {
  mentioned.add(`${match[1]} ${normalize(match[2])}`)
}

const mocked = []
for (const file of readdirSync(handlersDir)
  .filter((name) => name.endsWith('.ts'))
  .sort()) {
  const source = readFileSync(join(handlersDir, file), 'utf8')
  for (const match of source.matchAll(handlerPattern)) {
    const path = `/api${match[2]}`
    mocked.push({
      file,
      key: `${match[1].toUpperCase()} ${normalize(path)}`,
      label: `${match[1].toUpperCase()} ${path}`,
    })
  }
}

if (mocked.length === 0) {
  console.error('check-gaps: no mocked endpoint found in src/mocks/handlers (pattern changed?)')
  process.exit(1)
}

const gaps = mocked.filter(({ key }) => !documented.has(key))
const missing = gaps.filter(({ key }) => !mentioned.has(key))

console.log(
  `check-gaps: ${mocked.length} mocked endpoints, ${gaps.length} not in openapi/openapi.json`,
)
for (const { label, file, key } of gaps) {
  console.log(`  ${mentioned.has(key) ? 'ok     ' : 'MISSING'} ${label}  (${file})`)
}
if (missing.length > 0) {
  console.error(
    `check-gaps: ${missing.length} mocked gap endpoint(s) not listed in BACKEND_GAPS.md`,
  )
  process.exit(1)
}
