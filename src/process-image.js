'use strict'

const sharp = require('sharp')

const CONTENT_TYPES = {
  webp: 'image/webp',
  jpeg: 'image/jpeg',
  png: 'image/png',
  avif: 'image/avif',
  gif: 'image/gif'
}

/**
 * @typedef {Object} ProcessImageOptions
 * @property {number|null} [maxWidth]  Max output width (px). Null = unconstrained.
 * @property {number|null} [maxHeight] Max output height (px). Null = unconstrained.
 * @property {('webp'|'jpeg'|'png'|'avif')} [format=webp] Output format.
 * @property {number} [quality=82] Encoder quality (1-100).
 * @property {boolean} [rotate=true] Honour EXIF orientation (phone photos).
 * @property {boolean} [withoutEnlargement=true] Never upscale past the source.
 * @property {('inside'|'cover'|'contain'|'fill'|'outside')} [fit=inside] Resize fit.
 */

/**
 * Normalize an image buffer: honour EXIF orientation, optionally resize to fit
 * a bounding box, and re-encode to a target format.
 *
 * @param {Buffer} input
 * @param {ProcessImageOptions} [options]
 * @returns {Promise<{ buffer: Buffer, format: string, contentType: string, width: number|undefined, height: number|undefined }>}
 */
async function processImage (input, options = {}) {
  const {
    maxWidth = null,
    maxHeight = null,
    format = 'webp',
    quality = 82,
    rotate = true,
    withoutEnlargement = true,
    fit = 'inside'
  } = options

  const outFormat = String(format).toLowerCase() === 'jpg' ? 'jpeg' : String(format).toLowerCase()

  let pipeline = sharp(input, { failOn: 'none' })
  if (rotate) pipeline = pipeline.rotate()
  if (maxWidth || maxHeight) {
    pipeline = pipeline.resize({ width: maxWidth || null, height: maxHeight || null, fit, withoutEnlargement })
  }
  pipeline = pipeline.toFormat(outFormat, { quality })

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true })
  return {
    buffer: data,
    format: outFormat,
    contentType: CONTENT_TYPES[outFormat] || `image/${outFormat}`,
    width: info && info.width,
    height: info && info.height
  }
}

module.exports = { processImage, CONTENT_TYPES }
