import type { CurrencyCode } from '../utils/currency';

export type RetainerTierId = 'standby' | 'active' | 'office';
export type BillingCadence = 'monthly' | 'annual';
export type PreferredContactMethod = 'Email' | 'Phone / Text' | 'WhatsApp';
export type RetainerEnrollmentStatus = 'Pending Payment' | 'Active' | 'Paused' | 'Cancelled';

export interface RetainerTier {
  id: RetainerTierId;
  index: string;
  name: string;
  kicker: string;
  monthlyCad: number;
  annualCad: number;
  includedFullTrips: number;
  includedTripDays: number;
  summary: string;
  features: string[];
  highlighted?: boolean;
  ctaLabel: string;
}

export interface SingleTripTier {
  id: 'brief' | 'signature' | 'bespoke';
  index: string;
  name: string;
  kicker: string;
  baseCad: number;
  includedDays: number | null;
  extraDayCad: number;
  summary: string;
  features: string[];
  highlighted?: boolean;
  ctaLabel: string;
}

export interface SavedRetainerEnrollment {
  id: string;
  referenceCode: string;
  tierId: RetainerTierId;
  tierName: string;
  billingCadence: BillingCadence;
  currency: CurrencyCode;
  priceCad: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  preferredContact: PreferredContactMethod;
  travelGoals: string;
  status: RetainerEnrollmentStatus;
  submittedAt: string;
}

export const RETAINER_TIERS: RetainerTier[] = [
  {
    id: 'active',
    index: '01',
    name: 'Active Traveler',
    kicker: '6 trips/year planned & booked',
    monthlyCad: 150,
    annualCad: 1800,
    includedFullTrips: 6,
    includedTripDays: 14,
    summary:
      'For couples and frequent travelers who want us to handle everything—booking flights, hotels, trains, restaurants, and day-by-day plans.',
    features: [
      '6 trips a year (up to 14 days each), planned & booked',
      'We book accommodations, flights, trains & activities for you',
      'Restaurant bookings, check-ins & rain-day backup plans',
      'Live My Trips schedule updated with every confirmation',
      'Message us anytime about flights, hotels & where to stay',
      'No extra fee for single-trip plans while on retainer',
    ],
    highlighted: true,
    ctaLabel: 'Start Active Retainer',
  },
  {
    id: 'office',
    index: '02',
    name: 'Private Travel Desk',
    kicker: '1 trip/month (12/year) · Families & groups',
    monthlyCad: 500,
    annualCad: 6000,
    includedFullTrips: 12,
    includedTripDays: 14,
    summary:
      'Year-round, done-for-you travel management for busy households, milestone trips, or group vacations—we book whatever you need.',
    features: [
      'Everything in Active Traveler',
      '1 trip a month (12 trips/year, up to 14 days each), booked end-to-end',
      'Family or small-group coordination (up to 6 travelers)',
      'Unlimited quick bookings & hotel changes between major trips',
      'Same-day priority replies before and during your trip',
      'No extra fee for single-trip plans while on retainer',
    ],
    ctaLabel: 'Request Travel Desk',
  },
];

export const SINGLE_TRIP_TIERS: SingleTripTier[] = [
  {
    id: 'brief',
    index: '01',
    name: 'Trip Consultation',
    kicker: 'Best for DIY planners who want local insight',
    baseCad: 83,
    includedDays: null,
    extraDayCad: 0,
    summary:
      'Planning to book things yourself? Get honest advice to understand the area, pick the right neighborhoods, and know what to watch out for before you go.',
    features: [
      '1-on-1 consultation call or chat tailored to your trip',
      'Getting to know the area: best neighborhoods & local vibe',
      'Things to look out for: tourist traps, timing & etiquette',
      'Honest feedback on your draft hotel, route, or flight ideas',
      'Written recap with key tips saved inside My Trips',
    ],
    ctaLabel: 'Book a Consultation',
  },
  {
    id: 'signature',
    index: '02',
    name: 'Complete Trip',
    kicker: 'Most popular · Up to 14 days handled',
    baseCad: 249,
    includedDays: 14,
    extraDayCad: 25,
    summary:
      'Every piece of your trip planned and booked for you—flights, stays, trains, restaurants, and tours—with a clear day-by-day schedule.',
    features: [
      'Includes Trip Consultation insights plus full booking',
      'We book accommodations, flights, trains, rental cars & tours',
      'Full morning, afternoon & evening day-by-day plan',
      'Every confirmation, booking detail & tip organized in one place',
      'Rain-day & backup options ready for your key days',
    ],
    highlighted: true,
    ctaLabel: 'Plan My Trip',
  },
  {
    id: 'bespoke',
    index: '03',
    name: 'Full Concierge',
    kicker: 'Honeymoons & multi-country · Up to 29 days',
    baseCad: 649,
    includedDays: 29,
    extraDayCad: 35,
    summary:
      'Complete white-glove booking and planning for complex, multi-stop, or milestone trips—we handle every detail from start to finish.',
    features: [
      'Everything in Complete Trip',
      'Multi-city or multi-country flights, hotels & transfers booked',
      'Unlimited edits and backup plans right up to departure',
      'Custom packing, etiquette & transit cheat-sheet',
      'Priority support for questions before and during travel',
    ],
    ctaLabel: 'Request Full Concierge',
  },
];

export const RETAINER_STATUS_OPTIONS: RetainerEnrollmentStatus[] = [
  'Pending Payment',
  'Active',
  'Paused',
  'Cancelled',
];

const RETAINER_STORAGE_KEY = 'hkk_concierge_retainer_v1';

export function getRetainerTierById(id: RetainerTierId): RetainerTier {
  return RETAINER_TIERS.find((t) => t.id === id) ?? RETAINER_TIERS[0];
}

export function getRetainerPriceCad(tier: RetainerTier, cadence: BillingCadence): number {
  return cadence === 'annual' ? tier.annualCad : tier.monthlyCad;
}

export function loadSavedRetainer(): SavedRetainerEnrollment | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(RETAINER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedRetainerEnrollment>;
    if (!parsed || typeof parsed.referenceCode !== 'string' || typeof parsed.tierId !== 'string') {
      return null;
    }
    if (!['standby', 'active', 'office'].includes(parsed.tierId)) return null;
    return parsed as SavedRetainerEnrollment;
  } catch {
    return null;
  }
}

export function saveRetainerLocally(enrollment: SavedRetainerEnrollment): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RETAINER_STORAGE_KEY, JSON.stringify(enrollment));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSavedRetainer(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(RETAINER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
