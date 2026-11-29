/**
 * Display-only text cleaning for strings that come from the engine.
 *
 * The engine's labels and citations use an em dash as a separator
 * ("M3 s21 — Standard Cost"). The interface never prints one, so every engine
 * string passes through here on its way to the screen. The engine itself is
 * not touched: this is presentation, not data.
 */

const SPACED_DASH = /\s+—\s+/g;
const BARE_DASH = /—/g;

/** "Teak bench — standard cost per unit" becomes "Teak bench: standard cost per unit". */
export function plain(text: string): string;
export function plain(text: string | undefined): string | undefined;
export function plain(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  return text.replace(SPACED_DASH, ': ').replace(BARE_DASH, ', ');
}

const ONES = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n] ?? '';
  const t = TENS[Math.floor(n / 10)] ?? '';
  const o = ONES[n % 10] ?? '';
  return o ? `${t}-${o}` : t;
}

function belowThousand(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} hundred`);
  if (rest > 0) parts.push(belowHundred(rest));
  return parts.join(' and ');
}

/**
 * Rupees in words, Indian grouping, the way a voucher states its amount:
 * 2300 becomes "Rupees two thousand three hundred only".
 */
export function rupeesInWords(value: number): string {
  let n = Math.round(Math.abs(value));
  if (n === 0) return 'Rupees zero only';
  const crore = Math.floor(n / 1_00_00_000);
  n %= 1_00_00_000;
  const lakh = Math.floor(n / 1_00_000);
  n %= 1_00_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const parts: string[] = [];
  if (crore > 0) parts.push(`${belowThousand(crore)} crore`);
  if (lakh > 0) parts.push(`${belowHundred(lakh)} lakh`);
  if (thousand > 0) parts.push(`${belowHundred(thousand)} thousand`);
  if (n > 0) parts.push(belowThousand(n));
  return `Rupees ${parts.join(' ')} only`;
}
