'use strict'

const { parseMultipart } = require('./parse-multipart')
const { processImage } = require('./process-image')

/**
 * Store a body on S3. The AWS SDK is never bundled by this package: you pass in
 * an S3 client instance and the `PutObjectCommand` class, so your app controls
 * the SDK version (and Lambda's built-in v3 SDK can be reused for free).
 *
 * @param {Object} params
 * @param {import('@aws-sdk/client-s3').S3Client} params.client
 * @param {typeof import('@aws-sdk/client-s3').PutObjectCommand} params.PutObjectCommand
 * @param {string} params.bucket
 * @param {string} params.key
 * @param {Buffer|Uint8Array|string} params.body
 * @param {string} [params.contentType]
 * @param {string} [params.cacheControl='public, max-age=31536000']
 * @returns {Promise<{ bucket: string, key: string, contentType: string|undefined }>}
 */
async function uploadToS3 ({ client, PutObjectCommand, bucket, key, body, contentType, cacheControl = 'public, max-age=31536000' }) {
  if (!client || !PutObjectCommand) throw new Error('client and PutObjectCommand are required')
  if (!bucket || !key) throw new Error('bucket and key are required')
  await client.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: body,
    ContentType: contentType,
    CacheControl: cacheControl
  }))
  return { bucket, key, contentType }
}

/**
 * Create a typed error with a stable `code` so callers can map it to an HTTP
 * status (NO_FILE / TOO_LARGE / NOT_IMAGE -> 400/413).
 */
function uploadError (message, code) {
  const err = new Error(message)
  err.code = code
  return err
}

/**
 * One-shot helper: parse the multipart upload, validate + transform the first
 * matching image, and store it on S3. Returns the stored key.
 *
 * @param {Object} event API Gateway (proxy) Lambda event.
 * @param {Object} options
 * @param {string} [options.field=image] Multipart field name to read.
 * @param {string} options.bucket S3 bucket.
 * @param {(meta: { filename: string, mimeType: string, ext: string }) => string} options.keyFor Build the object key.
 * @param {import('@aws-sdk/client-s3').S3Client} options.s3Client
 * @param {typeof import('@aws-sdk/client-s3').PutObjectCommand} options.PutObjectCommand
 * @param {import('./process-image').ProcessImageOptions} [options.process] sharp options.
 * @param {string} [options.cacheControl]
 * @param {number} [options.maxBytes] Reject files larger than this.
 * @returns {Promise<{ key: string, contentType: string, bytes: number }>}
 */
async function handleImageUpload (event, {
  field = 'image',
  bucket,
  keyFor,
  s3Client,
  PutObjectCommand,
  process: processOptions = {},
  cacheControl,
  maxBytes
} = {}) {
  if (!bucket) throw new Error('bucket is required')
  if (typeof keyFor !== 'function') throw new Error('keyFor(fn) is required')

  const limits = { files: 1 }
  if (maxBytes) limits.fileSize = maxBytes

  const { files } = await parseMultipart(event, { limits })
  const file = files[field]

  if (!file || !file.buffer || file.buffer.length === 0) throw uploadError('No file was provided.', 'NO_FILE')
  if (file.truncated) throw uploadError('The file is too large.', 'TOO_LARGE')
  if (!file.mimeType || !file.mimeType.startsWith('image/')) throw uploadError('Only image uploads are allowed.', 'NOT_IMAGE')

  const { buffer, format, contentType } = await processImage(file.buffer, processOptions)
  const key = keyFor({ filename: file.filename, mimeType: file.mimeType, ext: format })

  await uploadToS3({ client: s3Client, PutObjectCommand, bucket, key, body: buffer, contentType, cacheControl })
  return { key, contentType, bytes: buffer.length }
}

module.exports = { uploadToS3, handleImageUpload, uploadError }
