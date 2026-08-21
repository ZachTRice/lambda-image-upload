'use strict'

const busboy = require('busboy')

/**
 * @typedef {Object} UploadedFile
 * @property {string} filename  Original filename from the client (may be empty).
 * @property {string} mimeType  Reported MIME type (e.g. "image/png").
 * @property {Buffer} buffer    The file bytes.
 * @property {boolean} truncated True if the file hit the configured size limit.
 */

/**
 * Parse a `multipart/form-data` body out of an AWS API Gateway (proxy) Lambda
 * event. Handles base64-encoded bodies (the API Gateway default for binary).
 *
 * @param {{ headers?: Object, body?: string|Buffer, isBase64Encoded?: boolean }} event
 * @param {{ limits?: import('busboy').Limits }} [options]
 * @returns {Promise<{ files: Record<string, UploadedFile>, fields: Record<string, string> }>}
 */
function parseMultipart (event, options = {}) {
  const { limits } = options
  return new Promise((resolve, reject) => {
    const headers = event.headers || {}
    const contentType = headers['content-type'] || headers['Content-Type'] || ''
    if (!/multipart\/form-data/i.test(contentType)) {
      reject(new Error('Content-Type is not multipart/form-data'))
      return
    }

    let bb
    try {
      bb = busboy({ headers: { 'content-type': contentType }, limits })
    } catch (err) {
      reject(err)
      return
    }

    const files = {}
    const fields = {}

    bb.on('file', (name, stream, info) => {
      const chunks = []
      let truncated = false
      stream.on('data', (chunk) => chunks.push(chunk))
      stream.on('limit', () => { truncated = true })
      stream.on('end', () => {
        files[name] = {
          filename: info.filename || '',
          mimeType: info.mimeType || '',
          buffer: Buffer.concat(chunks),
          truncated
        }
      })
      stream.on('error', reject)
    })

    bb.on('field', (name, value) => { fields[name] = value })
    bb.on('close', () => resolve({ files, fields }))
    bb.on('error', reject)

    const body = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64')
      : Buffer.from(event.body || '')
    bb.end(body)
  })
}

module.exports = { parseMultipart }
