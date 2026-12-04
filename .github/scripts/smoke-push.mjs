import { readFileSync } from 'node:fs'
import { createServer } from 'node:https'

// This one disposable subscription accepts a delivery, then expires.
let deliveries = 0
const [key, cert] = process.argv.slice(2)
createServer({ key: readFileSync(key), cert: readFileSync(cert) }, async (req, res) => {
  let bytes = 0
  for await (const chunk of req) bytes += chunk.length
  const valid = req.method === 'POST' && req.url === '/device' && bytes > 0 &&
    req.headers['content-encoding'] === 'aes128gcm' &&
    req.headers['content-type'] === 'application/octet-stream' &&
    /^vapid t=\S+, k=\S+$/.test(req.headers.authorization ?? '')
  const status = valid ? (++deliveries === 1 ? 201 : 410) : 400
  console.log(`push delivery: ${status}`)
  res.writeHead(status).end()
}).listen(8443)
