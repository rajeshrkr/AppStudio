'use strict';
/**
 * Project assets: every uploaded picture is stored in ONE format (WebP) and a fixed size per category, so the app
 * gets small, consistent files whatever the Project Manager uploads:
 *   icon        192 x 192, square (transparent padding), lossless; at least 96 px on the shorter side
 *   logo        up to 512 x 512
 *   image       up to 1280 px on the longer side
 *   background  up to 1920 px on the longer side
 *   fallback    up to 512 x 512 (placeholders)
 * Photos are turned upright (EXIF) and their metadata (camera, GPS location) is dropped. Never enlarged, except icons.
 * Input: PNG, JPEG or WebP (checked from the content, not the name), at most 5 MB and 50 megapixels.
 */
const sharp = require('sharp');
const { resourceRefs } = require('rnlcs-generator');
const { AppError } = require('../../shared/errors/AppError');

const { ASSET_RULES } = resourceRefs;
const MAX_INPUT_BYTES = 5 * 1024 * 1024;
const MAX_PIXELS = 50 * 1000 * 1000;
const INPUT_FORMATS = ['png', 'jpeg', 'webp'];

/** Converts one upload. Returns { data: Buffer, width, height, contentType: 'image/webp' }. */
async function processAsset(input, category) {
  const rule = ASSET_RULES[category];
  if (!rule) throw AppError.badRequest('Choose a category: icon, logo, image, background or placeholder.');
  if (!Buffer.isBuffer(input) || input.length < 8) throw AppError.badRequest('The file is empty.');
  if (input.length > MAX_INPUT_BYTES) throw AppError.badRequest('The picture must be 5 MB or smaller.');
  let meta;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).metadata();
  } catch {
    throw AppError.badRequest('This is not a picture the Studio can read. Upload a PNG, JPG or WebP.');
  }
  if (!INPUT_FORMATS.includes(meta.format)) throw AppError.badRequest('Upload a PNG, JPG or WebP picture.');
  // Upright size (a photo taken sideways is stored with an EXIF rotation).
  const upright = meta.orientation && meta.orientation >= 5 ? { w: meta.height, h: meta.width } : { w: meta.width, h: meta.height };
  if (rule.minSide && Math.min(upright.w, upright.h) < rule.minSide) {
    throw AppError.badRequest(`An icon must be at least ${rule.minSide} x ${rule.minSide} pixels (this one is ${upright.w} x ${upright.h}).`);
  }
  let pipeline = sharp(input, { limitInputPixels: MAX_PIXELS }).rotate();
  pipeline =
    rule.fit === 'exact'
      ? pipeline.resize(rule.width, rule.height, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      : pipeline.resize(rule.width, rule.height, { fit: 'inside', withoutEnlargement: true });
  pipeline = rule.lossless ? pipeline.webp({ lossless: true, effort: 5 }) : pipeline.webp({ quality: rule.quality, alphaQuality: 100, effort: 5 });
  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, contentType: 'image/webp' };
}

module.exports = { processAsset, ASSET_RULES, MAX_INPUT_BYTES };
