import { createWorker } from 'tesseract.js';

let workerPromise = null;

async function getOcrWorker() {
  if (!workerPromise) {
    workerPromise = createWorker('eng');
  }
  return workerPromise;
}

/**
 * Extracts structured telecom recharge / expense / income fields from raw OCR text.
 */
export function parseReceiptText(rawText) {
  const text = (rawText || '').replace(/\r/g, '\n');
  const lower = text.toLowerCase();

  // 1. Amount extraction (₹, Rs, INR, Total, Paid)
  let amount = null;
  const amountPatterns = [
    /(?:₹|rs\.?|inr)\s*([0-9]{1,6}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i,
    /(?:amount|paid|total|recharge\s*amount)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]{1,6}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  ];
  for (const pat of amountPatterns) {
    const m = text.match(pat);
    if (m) {
      const parsed = parseFloat(m[1].replace(/,/g, ''));
      if (!Number.isNaN(parsed) && parsed > 0 && parsed < 500000) {
        amount = parsed;
        break;
      }
    }
  }

  // 2. Operator detection
  let operator = 'Other';
  if (/\bjio\b|jiofiber|reliance\s*jio/i.test(text)) operator = 'Jio';
  else if (/\bairtel\b|bharti\s*airtel|xstream/i.test(text)) operator = 'Airtel';
  else if (/\bvodafone\b|\bidea\b|\bvi\s*(?:prepaid|postpaid|recharge|max)\b/i.test(text)) operator = 'Vi';
  else if (/\bbsnl\b|bharat\s*sanchar/i.test(text)) operator = 'BSNL';

  // 3. 10-digit Indian mobile number
  let phoneNumber = '';
  const phoneMatch = text.match(/(?:\+91[\s\-]?)?([6-9][0-9]{9})\b/);
  if (phoneMatch) {
    phoneNumber = phoneMatch[1];
  }

  // 4. Transaction / UTR / Ref ID
  let transactionRef = '';
  const refPatterns = [
    /(?:utr|upi\s*ref(?:\s*no)?|txn\s*id|transaction\s*id|ref(?:erence)?\s*(?:no|id)?|order\s*id)\s*[:\-#]?\s*([A-Z0-9]{8,24})/i,
    /\b([0-9]{12})\b/
  ];
  for (const pat of refPatterns) {
    const m = text.match(pat);
    if (m && m[1] !== phoneNumber) {
      transactionRef = m[1].toUpperCase();
      break;
    }
  }

  // 5. Date extraction (normalize to YYYY-MM-DD)
  let txDate = new Date().toISOString().slice(0, 10);
  const isoMatch = text.match(/\b(202[0-9]|203[0-5])[-\/](0[1-9]|1[0-2])[-\/](0[1-9]|[12][0-9]|3[01])\b/);
  const dmyMatch = text.match(/\b(0?[1-9]|[12][0-9]|3[01])[-\/](0?[1-9]|1[0-2])[-\/](202[0-9]|203[0-5])\b/);
  const monthNameMatch = text.match(/\b(0?[1-9]|[12][0-9]|3[01])\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,]+(202[0-9]|203[0-5])\b/i);

  if (isoMatch) {
    txDate = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  } else if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    txDate = `${dmyMatch[3]}-${mm}-${dd}`;
  } else if (monthNameMatch) {
    const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
    const dd = monthNameMatch[1].padStart(2, '0');
    const mm = months[monthNameMatch[2].slice(0, 3).toLowerCase()];
    txDate = `${monthNameMatch[3]}-${mm}-${dd}`;
  }

  // 6. Entry Type & Category
  let entryType = 'expense';
  if (/received\s+from|credited\s+to|reimbursement|invoice\s+paid|income/i.test(lower)) {
    entryType = 'income';
  }

  let category = 'Telecom Recharge';
  if (entryType === 'income') {
    category = /reimbursement/i.test(lower) ? 'Client Reimbursement' : 'Service Revenue';
  } else if (/fiber|broadband|wifi|xstream/i.test(lower)) {
    category = 'Broadband / Fiber';
  } else if (/roaming|international|data\s*pack|booster/i.test(lower)) {
    category = 'Roaming & Data';
  }

  return {
    entryType,
    category,
    operator,
    phoneNumber,
    amount: amount ?? '',
    transactionRef,
    txDate
  };
}

export async function runOcrOnBuffer(buffer) {
  const worker = await getOcrWorker();
  const { data } = await worker.recognize(buffer);
  const rawText = (data?.text || '').trim();
  const confidence = Math.round((data?.confidence || 0) * 10) / 10;
  const parsed = parseReceiptText(rawText);

  return {
    rawText,
    confidence,
    parsed
  };
}
