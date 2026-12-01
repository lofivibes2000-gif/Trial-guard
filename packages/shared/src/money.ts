const SYMBOL_TO_CURRENCY: Record<string, string> = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  '₹': 'INR',
  '₽': 'RUB',
  '₩': 'KRW',
  '₺': 'TRY',
  'R$': 'BRL',
  C$: 'CAD',
  A$: 'AUD',
};

export function currencyFromSymbol(symbol: string): string | null {
  return SYMBOL_TO_CURRENCY[symbol.trim()] ?? null;
}

export function formatMoney(amount: number | null | undefined, currency: string | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  const code = (currency ?? 'USD').toUpperCase();
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

/**
 * Parse a money amount out of free text: "$14.99", "14,99 €", "USD 9.99", "9.99 USD".
 * Returns the numeric value and the detected ISO currency code (if any).
 */
export function parseAmount(text: string): { amount: number | null; currency: string | null } {
  const symbolMatch = text.match(/([$€£¥₹₽₩₺]|R\$|C\$|A\$)\s?(\d{1,4}(?:[.,]\d{1,2})?)/);
  if (symbolMatch) {
    const currency = currencyFromSymbol(symbolMatch[1]);
    const amount = Number(symbolMatch[2].replace(',', '.'));
    if (Number.isFinite(amount)) return { amount, currency };
  }

  const codeMatch = text.match(
    /\b(USD|EUR|GBP|JPY|CAD|AUD|CHF|SEK|NOK|DKK|INR|BRL|MXN|NZD|SGD|HKD)\b\s?(\d{1,4}(?:[.,]\d{1,2})?)|(\d{1,4}(?:[.,]\d{1,2})?)\s?\b(USD|EUR|GBP|JPY|CAD|AUD|CHF|SEK|NOK|DKK|INR|BRL|MXN|NZD|SGD|HKD)\b/i,
  );
  if (codeMatch) {
    const currency = (codeMatch[1] ?? codeMatch[4]).toUpperCase();
    const raw = codeMatch[2] ?? codeMatch[3];
    const amount = Number(raw.replace(',', '.'));
    if (Number.isFinite(amount)) return { amount, currency };
  }

  const bare = text.match(/\b(\d{1,4}[.,]\d{2})\b/);
  if (bare) {
    const amount = Number(bare[1].replace(',', '.'));
    if (Number.isFinite(amount)) return { amount, currency: null };
  }
  return { amount: null, currency: null };
}
