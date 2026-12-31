import { Jimp } from 'jimp';
import { db } from './db.js';
import { verifyAgainstScrapedPlans } from './planScraper.js';

const EDITOR_SIGNATURES = [
  'photoshop', 'adobe', 'canva', 'gimp', 'picsart', 'snapseed', 'illustrator', 'lightroom', 'paint.net', 'figma'
];

/**
 * Computes a 64-bit Difference Hash (dHash) from an image buffer using Jimp.
 * Robust against minor crops, resizing, and JPEG re-compression.
 */
export async function computePerceptualHash(buffer) {
  if (!buffer) return '';
  try {
    const img = await Jimp.read(buffer);
    img.resize({ w: 9, h: 8 }).greyscale();

    let bits = '';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const left = img.getPixelColor(x, y) & 0xff;
        const right = img.getPixelColor(x + 1, y) & 0xff;
        bits += left > right ? '1' : '0';
      }
    }
    return BigInt('0b' + bits).toString(16).padStart(16, '0');
  } catch {
    return '';
  }
}

export function hammingDistanceHex(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return 64;
  const xor = BigInt('0x' + hexA) ^ BigInt('0x' + hexB);
  let dist = 0;
  let v = xor;
  while (v > 0n) {
    dist += Number(v & 1n);
    v >>= 1n;
  }
  return dist;
}

/**
 * Inspects raw image header/metadata bytes for editing software signatures.
 */
export function inspectImageMetadata(buffer) {
  if (!buffer) return { editedBySoftware: false, matchedTool: null };
  const ascii = buffer.subarray(0, Math.min(buffer.length, 32768)).toString('latin1').toLowerCase();
  for (const sig of EDITOR_SIGNATURES) {
    if (ascii.includes(sig)) {
      return { editedBySoftware: true, matchedTool: sig };
    }
  }
  return { editedBySoftware: false, matchedTool: null };
}

/**
 * Validates UTR / UPI / Operator Transaction Reference format.
 */
export function validateUtrFormat(ref) {
  const clean = (ref || '').trim().toUpperCase();
  if (!clean) return { valid: false, reason: 'Missing UTR / Transaction ID' };
  if (/^\d{12}$/.test(clean)) return { valid: true, reason: 'Valid 12-digit UPI UTR' };
  if (/^[A-Z0-9]{10,24}$/.test(clean)) return { valid: true, reason: 'Valid alphanumeric reference ID' };
  return { valid: false, reason: `Suspicious UTR format (${clean})` };
}

/**
 * Evaluates full anti-fraud & forgery signals and produces a 0-100 Trust Score.
 */
export function evaluateFraudRisk({
  buffer = null,
  phash = '',
  ocrConfidence = 100,
  transactionRef = '',
  operator = 'Other',
  amount = 0,
  entryType = 'expense',
  duplicateCheck = { isDuplicate: false, reason: '' },
  rawText = ''
}) {
  let score = 100;
  const signals = [];

  // 1. Duplicate check
  if (duplicateCheck?.isDuplicate) {
    score -= 45;
    signals.push({ code: 'DUPLICATE_MATCH', severity: 'high', message: duplicateCheck.reason });
  }

  // 2. Perceptual Hash (near-duplicate / cropped screenshot) check
  if (phash) {
    const existingHashes = db.prepare(
      "SELECT id, phash, tx_date FROM transactions WHERE phash != '' AND phash IS NOT NULL"
    ).all();
    for (const row of existingHashes) {
      const dist = hammingDistanceHex(phash, row.phash);
      if (dist <= 6) {
        score -= 35;
        signals.push({
          code: 'PHASH_NEAR_DUPLICATE',
          severity: 'high',
          message: `Near-identical cropped/re-saved screenshot detected (dHash distance ${dist}/64 vs #${row.id})`
        });
        break;
      }
    }
  }

  // 3. Image metadata / editing software signature check
  const meta = inspectImageMetadata(buffer);
  if (meta.editedBySoftware) {
    score -= 35;
    signals.push({
      code: 'METADATA_EDITED',
      severity: 'high',
      message: `Image metadata contains editing software signature (${meta.matchedTool})`
    });
  }

  // 4. UTR / Transaction ID validation
  if (entryType === 'expense') {
    const utrCheck = validateUtrFormat(transactionRef);
    if (!utrCheck.valid) {
      score -= 20;
      signals.push({ code: 'INVALID_UTR', severity: 'medium', message: utrCheck.reason });
    }
  }

  // 5. Web-scraped plan tariff verification
  let planVerification = null;
  if (entryType === 'expense' && operator !== 'Other' && Number(amount) > 0) {
    planVerification = verifyAgainstScrapedPlans(operator, amount);
    if (planVerification && !planVerification.matched) {
      score -= 18;
      signals.push({
        code: 'TARIFF_MISMATCH',
        severity: 'medium',
        message: planVerification.message
      });
    }
  }

  // 6. OCR confidence & text consistency
  if (ocrConfidence > 0 && ocrConfidence < 65) {
    score -= 15;
    signals.push({
      code: 'LOW_OCR_CONFIDENCE',
      severity: 'medium',
      message: `Low OCR clarity (${ocrConfidence}%) — verify screenshot legibility`
    });
  }

  if (/edited|tampered|photoshop|mock/i.test(rawText || '')) {
    score -= 30;
    signals.push({
      code: 'TEXT_TAMPER_MARKER',
      severity: 'high',
      message: 'Suspicious text marker found in extracted receipt content'
    });
  }

  const trustScore = Math.max(0, Math.min(100, Math.round(score)));
  const needsFinanceReview = trustScore < 70 || duplicateCheck?.isDuplicate;

  return {
    trustScore,
    needsFinanceReview,
    signals,
    planVerification
  };
}
