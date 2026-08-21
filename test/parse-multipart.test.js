'use strict'

const { test } = require('node:test')
const assert = require('node:assert')
const { parseMultipart } = require('../src/parse-multipart')

// Build a minimal multipart/form-data body, base64-encoded like API Gateway.
function multipartEvent (boundary, parts) {
  const chunks = []
  for (const part of parts) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"`
    if (part.filename) head += `; filename="${part.filename}"`
    head += '\r\n'
    if (part.contentType) head += `Content-Type: ${part.contentType}\r\n`
    head += '\r\n'
    chunks.push(Buffer.from(head))
    chunks.push(Buffer.isBuffer(part.data) ? part.data : Buffer.from(String(part.data)))
    chunks.push(Buffer.from('\r\n'))
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`))
  const body = Buffer.concat(chunks)
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body: body.toString('base64'),
    isBase64Encoded: true
  }
}

test('parses fields and a file from a base64 event', async () => {
  const event = multipartEvent('BraveBoundary', [
    { name: 'caption', data: 'hello world' },
    { name: 'image', filename: 'a.png', contentType: 'image/png', data: Buffer.from([0x89, 0x50, 0x4e, 0x47]) }
  ])
  const { files, fields } = await parseMultipart(event)
  assert.strictEqual(fields.caption, 'hello world')
  assert.ok(files.image, 'expected an "image" file')
  assert.strictEqual(files.image.filename, 'a.png')
  assert.strictEqual(files.image.mimeType, 'image/png')
  assert.strictEqual(files.image.buffer.length, 4)
  assert.strictEqual(files.image.truncated, false)
})

test('flags truncated files when a size limit is hit', async () => {
  const event = multipartEvent('BraveBoundary', [
    { name: 'image', filename: 'big.bin', contentType: 'application/octet-stream', data: Buffer.alloc(1024, 1) }
  ])
  const { files } = await parseMultipart(event, { limits: { fileSize: 8 } })
  assert.ok(files.image.truncated, 'expected truncated=true')
})

test('rejects a non-multipart content type', async () => {
  await assert.rejects(
    () => parseMultipart({ headers: { 'content-type': 'application/json' }, body: '{}' }),
    /multipart/
  )
})
