import crypto from 'node:crypto';
import { db } from './db.js';

export function computeImageHash(buffer) {
  if (!buffer) return '';
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Checks whether a candidate transaction duplicates an existing record.
 * Evaluates in order:
 * 1. Exact screenshot SHA-256 hash match
 * 2. Exact Transaction / UTR reference ID match
 * 3. Same phone number + same amount + same date (fuzzy recharge duplicate)
 */
export function detectDuplicate({ imageHash, transactionRef, phoneNumber, amount, txDate, excludeId = null }) {
  const cleanRef = (transactionRef || '').trim().toUpperCase();
  const cleanPhone = (phoneNumber || '').replace(/\D/g, '').slice(-10);
  const numAmount = Number(amount);

  if (imageHash) {
    const imgMatch = db.prepare(
      `SELECT id, tx_date, amount, user_id FROM transactions
       WHERE image_hash = ? AND (? IS NULL OR id != ?) LIMIT 1`
    ).get(imageHash, excludeId, excludeId);
    if (imgMatch) {
      return {
        isDuplicate: true,
        duplicateOfId: imgMatch.id,
        reason: `Identical screenshot already submitted (matches #${imgMatch.id} on ${imgMatch.tx_date})`
      };
    }
  }

  if (cleanRef.length >= 6) {
    const refMatch = db.prepare(
      `SELECT id, tx_date, amount FROM transactions
       WHERE UPPER(TRIM(transaction_ref)) = ? AND (? IS NULL OR id != ?) LIMIT 1`
    ).get(cleanRef, excludeId, excludeId);
    if (refMatch) {
      return {
        isDuplicate: true,
        duplicateOfId: refMatch.id,
        reason: `Duplicate Transaction/UTR ID: ${cleanRef} (matches #${refMatch.id})`
      };
    }
  }

  if (cleanPhone.length === 10 && numAmount > 0 && txDate) {
    const fuzzyMatch = db.prepare(
      `SELECT id, tx_date, transaction_ref FROM transactions
       WHERE substr(replace(replace(phone_number, '+', ''), ' ', ''), -10) = ?
         AND ABS(amount - ?) < 0.01
         AND tx_date = ?
         AND (? IS NULL OR id != ?)
       LIMIT 1`
    ).get(cleanPhone, numAmount, txDate, excludeId, excludeId);

    if (fuzzyMatch) {
      return {
        isDuplicate: true,
        duplicateOfId: fuzzyMatch.id,
        reason: `Potential duplicate: ₹${numAmount} recharge for ${cleanPhone} on ${txDate} already exists (#${fuzzyMatch.id})`
      };
    }
  }

  return { isDuplicate: false, duplicateOfId: null, reason: '' };
}
