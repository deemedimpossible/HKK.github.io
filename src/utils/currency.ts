export type CurrencyCode = 'CAD' | 'USD' | 'EUR' | 'GBP' | 'JPY' | 'HKD' | 'AUD';

export interface CurrencyMeta {
  code: CurrencyCode;
  label: string;
  symbol: string;
  name: string;
}

export const SUPPORTED_CURRENCIES: CurrencyMeta[] = [
  { code: 'CAD', label: 'CAD', symbol: 'CA$', name: 'Canadian Dollar' },
  { code: 'USD', label: 'USD', symbol: 'US$', name: 'US Dollar' },
  { code: 'EUR', label: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', label: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'JPY', label: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'HKD', label: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar' },
  { code: 'AUD', label: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
];

export const DEFAULT_CAD_RATES: Record<CurrencyCode, number> = {
  CAD: 1,
  USD: 0.72,
  EUR: 0.67,
  GBP: 0.57,
  JPY: 109,
  HKD: 5.6,
  AUD: 1.11,
};

const STORAGE_CURRENCY_KEY = 'hkk_preferred_currency_v1';

const SUPPORTED_SET = new Set<string>(SUPPORTED_CURRENCIES.map((c) => c.code));

const EUROZONE_COUNTRIES = new Set([
  'AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR',
  'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK',
]);

const TIER_BOUNDS_CAD: Record<string, { min: number; max: number | null }> = {
  '100-150': { min: 100, max: 150 },
  '151-200': { min: 151, max: 200 },
  '201-250': { min: 201, max: 250 },
  '251-300': { min: 251, max: 300 },
  '300-400': { min: 300, max: 400 },
  '400-500': { min: 400, max: 500 },
  '500+': { min: 500, max: null },
};

export function isSupportedCurrency(code: string | null | undefined): code is CurrencyCode {
  return Boolean(code && SUPPORTED_SET.has(code.toUpperCase()));
}

export function loadSavedCurrencyPreference(): CurrencyCode | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_CURRENCY_KEY);
    if (raw && isSupportedCurrency(raw)) {
      return raw.toUpperCase() as CurrencyCode;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCurrencyPreference(currency: CurrencyCode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_CURRENCY_KEY, currency);
  } catch {
    // Ignore storage errors
  }
}

function mapCountryToCurrency(countryCode?: string | null, rawCurrency?: string | null): CurrencyCode | null {
  if (rawCurrency && isSupportedCurrency(rawCurrency)) {
    return rawCurrency.toUpperCase() as CurrencyCode;
  }
  const cc = (countryCode || '').trim().toUpperCase();
  if (!cc) return null;
  if (cc === 'CA') return 'CAD';
  if (cc === 'US' || cc === 'PR' || cc === 'VI' || cc === 'GU') return 'USD';
  if (cc === 'GB' || cc === 'UK') return 'GBP';
  if (cc === 'JP') return 'JPY';
  if (cc === 'HK') return 'HKD';
  if (cc === 'AU') return 'AUD';
  if (EUROZONE_COUNTRIES.has(cc)) return 'EUR';
  if (['MX', 'BR', 'PE', 'AR', 'CL', 'CO'].includes(cc)) return 'USD';
  return null;
}

export function detectInitialCurrencyFromLocale(): CurrencyCode {
  if (typeof window === 'undefined') return 'CAD';
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (
      tz.startsWith('America/Toronto') ||
      tz.startsWith('America/Vancouver') ||
      tz.startsWith('America/Edmonton') ||
      tz.startsWith('America/Winnipeg') ||
      tz.startsWith('America/Halifax') ||
      tz.startsWith('America/St_Johns') ||
      tz.startsWith('America/Regina') ||
      tz.startsWith('America/Moncton') ||
      tz.startsWith('America/Whitehorse') ||
      tz.startsWith('America/Yellowknife')
    ) {
      return 'CAD';
    }
    if (
      tz.startsWith('America/New_York') ||
      tz.startsWith('America/Los_Angeles') ||
      tz.startsWith('America/Chicago') ||
      tz.startsWith('America/Denver') ||
      tz.startsWith('America/Phoenix') ||
      tz.startsWith('America/Anchorage') ||
      tz.startsWith('Pacific/Honolulu')
    ) {
      return 'USD';
    }
    if (tz === 'Asia/Tokyo') return 'JPY';
    if (tz === 'Asia/Hong_Kong') return 'HKD';
    if (tz === 'Europe/London') return 'GBP';
    if (tz.startsWith('Australia/')) return 'AUD';
    if (
      tz.startsWith('Europe/Paris') ||
      tz.startsWith('Europe/Berlin') ||
      tz.startsWith('Europe/Rome') ||
      tz.startsWith('Europe/Madrid') ||
      tz.startsWith('Europe/Lisbon') ||
      tz.startsWith('Europe/Amsterdam') ||
      tz.startsWith('Europe/Brussels') ||
      tz.startsWith('Europe/Vienna') ||
      tz.startsWith('Europe/Dublin') ||
      tz.startsWith('Europe/Athens')
    ) {
      return 'EUR';
    }

    const lang = navigator.language || '';
    const region = lang.split('-')[1];
    const mapped = mapCountryToCurrency(region);
    if (mapped) return mapped;
  } catch {
    // Fallback below
  }
  return 'CAD';
}

export async function detectCurrencyFromIpGeo(): Promise<CurrencyCode | null> {
  if (typeof window === 'undefined') return null;

  const tryEndpoint = async (url: string, parse: (data: Record<string, unknown>) => CurrencyCode | null) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2800);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const json = (await res.json()) as Record<string, unknown>;
      return parse(json);
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  };

  const primary = await tryEndpoint('https://ipapi.co/json/', (data) =>
    mapCountryToCurrency(
      typeof data.country_code === 'string' ? data.country_code : null,
      typeof data.currency === 'string' ? data.currency : null
    )
  );
  if (primary) return primary;

  const secondary = await tryEndpoint('https://ipwho.is/', (data) => {
    const currencyObj =
      data.currency && typeof data.currency === 'object'
        ? (data.currency as Record<string, unknown>)
        : null;
    return mapCountryToCurrency(
      typeof data.country_code === 'string' ? data.country_code : null,
      currencyObj && typeof currencyObj.code === 'string' ? currencyObj.code : null
    );
  });
  return secondary;
}

export async function fetchLiveCadRates(): Promise<Record<CurrencyCode, number> | null> {
  if (typeof window === 'undefined') return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(
      'https://api.frankfurter.app/latest?from=CAD&to=USD,EUR,GBP,JPY,HKD,AUD',
      { signal: controller.signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { rates?: Record<string, unknown> };
    if (!data?.rates || typeof data.rates !== 'object') return null;
    const next: Record<CurrencyCode, number> = { ...DEFAULT_CAD_RATES };
    for (const code of ['USD', 'EUR', 'GBP', 'JPY', 'HKD', 'AUD'] as const) {
      const val = data.rates[code];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        next[code] = val;
      }
    }
    return next;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function convertCadAmount(
  cadAmount: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_CAD_RATES
): number {
  const rate = rates[currency] ?? DEFAULT_CAD_RATES[currency] ?? 1;
  return cadAmount * rate;
}

export function roundNiceCurrencyAmount(
  cadAmount: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_CAD_RATES
): number {
  if (currency === 'CAD') return Math.round(cadAmount);
  const converted = convertCadAmount(cadAmount, currency, rates);
  if (currency === 'JPY') {
    return Math.round(converted / 500) * 500;
  }
  if (currency === 'HKD') {
    return Math.round(converted / 50) * 50;
  }
  return Math.round(converted / 5) * 5;
}

export function formatCurrencyValue(amount: number, currency: CurrencyCode): string {
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  if (currency === 'USD') {
    return formatted.replace(/^\$/, 'US$');
  }
  return formatted;
}

export function formatCurrencyFromCad(
  cadAmount: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_CAD_RATES
): string {
  return formatCurrencyValue(convertCadAmount(cadAmount, currency, rates), currency);
}

export function formatTierDisplay(
  tierValue: string,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_CAD_RATES
): string {
  const bounds = TIER_BOUNDS_CAD[tierValue];
  if (!bounds) {
    return formatRawBudgetValue(tierValue, currency, rates);
  }

  if (currency === 'CAD') {
    if (bounds.max === null) return `CA$${bounds.min}+`;
    return `CA$${bounds.min}–$${bounds.max}`;
  }

  const minConverted = roundNiceCurrencyAmount(bounds.min, currency, rates);
  const minStr = formatCurrencyValue(minConverted, currency);
  if (bounds.max === null) {
    return `${minStr}+`;
  }
  const maxConverted = roundNiceCurrencyAmount(bounds.max, currency, rates);
  const maxStr = formatCurrencyValue(maxConverted, currency);
  return `${minStr}–${maxStr}`;
}

export function formatRawBudgetValue(
  rawBudget: string,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_CAD_RATES
): string {
  if (!rawBudget) return '—';
  if (TIER_BOUNDS_CAD[rawBudget]) {
    return formatTierDisplay(rawBudget, currency, rates);
  }
  const num = Number(rawBudget);
  if (!Number.isNaN(num) && num > 0) {
    return formatCurrencyFromCad(num, currency, rates);
  }
  const meta = SUPPORTED_CURRENCIES.find((c) => c.code === currency);
  return `${meta?.symbol ?? '$'}${rawBudget}`;
}
