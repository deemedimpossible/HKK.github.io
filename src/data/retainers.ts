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
  discountPct: number;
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
    id: 'standby',
    index: '01',
    name: 'Standby Concierge',
    kicker: '1–2 trips per year · Ongoing advice',
    monthlyCad: 45,
    annualCad: 450,
    includedFullTrips: 0,
    includedTripDays: 0,
    discountPct: 20,
    summary:
      'Keep us in your corner between trips for honest hotel checks, route planning, and booking-window reminders.',
    features: [
      'Direct Q&A for hotels, neighborhoods, and transit checks',
      'Annual destination & PTO calendar planning call',
      'Fare, rail pass, and seasonal booking-window alerts',
      '20% member rate on full day-by-day itineraries',
      'All notes and shortlists kept organized in My Trips',
    ],
    ctaLabel: 'Join Standby',
  },
  {
    id: 'active',
    index: '02',
    name: 'Active Traveler',
    kicker: 'Most chosen · 2 full trips / year included',
    monthlyCad: 125,
    annualCad: 1250,
    includedFullTrips: 2,
    includedTripDays: 10,
    discountPct: 25,
    summary:
      'Built for couples and frequent flyers taking multiple trips a year who want every stay, train, and day paced seamlessly.',
    features: [
      'Everything in Standby Concierge',
      '2 full Signature Itineraries per year (up to 10 days each)',
      'Shared My Trips live calendar sync & concierge comments',
      'Dining shortlists and reservation calendar reminders',
      'Pre-departure check-ins and rain-day backup routes',
      '25% member rate on additional trips or extra days',
    ],
    highlighted: true,
    ctaLabel: 'Start Active Retainer',
  },
  {
    id: 'office',
    index: '03',
    name: 'Private Travel Desk',
    kicker: 'Up to 4 full trips / year · Household & groups',
    monthlyCad: 295,
    annualCad: 2950,
    includedFullTrips: 4,
    includedTripDays: 14,
    discountPct: 35,
    summary:
      'Year-round, priority trip management for busy households, milestone years, or complex multi-region schedules.',
    features: [
      'Everything in Active Traveler',
      'Up to 4 full itineraries per year (up to 14 days each)',
      'Unlimited hotel & route briefs between major trips',
      'Family or small-group coordination (up to 6 travelers)',
      'Priority same-day planning replies & live trip check-ins',
      'Dedicated dining, ryokan & seasonal ticket watch lists',
    ],
    ctaLabel: 'Request Travel Desk',
  },
];

export const SINGLE_TRIP_TIERS: SingleTripTier[] = [
  {
    id: 'brief',
    index: '01',
    name: 'Hotel & Route Brief',
    kicker: 'Best for short trips or self-planners',
    baseCad: 150,
    includedDays: null,
    extraDayCad: 0,
    summary:
      'Targeted lodging matches and practical routing notes when you want to keep the day-to-day schedule flexible.',
    features: [
      'Review of your completed travel brief',
      '3 to 5 vetted hotel options in your nightly tier',
      'Neighborhood pros, cons, and transit access notes',
      'Flight timing and arrival connection tips',
      'Digital summary saved in My Trips',
    ],
    ctaLabel: 'Start With This Tier',
  },
  {
    id: 'signature',
    index: '02',
    name: 'Signature Itinerary',
    kicker: 'Most chosen · Up to 10 days included',
    baseCad: 350,
    includedDays: 10,
    extraDayCad: 25,
    summary:
      'A complete day-by-day itinerary paced for real travel, including rail routing, stay pairing, and food shortlists.',
    features: [
      'Everything in Hotel & Route Brief',
      'Day-by-day morning, afternoon, and evening plan',
      'Rail pass and intercity transit guidance',
      'Curated dining shortlists and booking timelines',
      'Shared trip calendar with direct concierge notes',
      'One full itinerary revision before departure',
    ],
    highlighted: true,
    ctaLabel: 'Plan Signature Trip',
  },
  {
    id: 'bespoke',
    index: '03',
    name: 'Full Concierge',
    kicker: 'Honeymoons & complex routes · Up to 14 days',
    baseCad: 650,
    includedDays: 14,
    extraDayCad: 35,
    summary:
      'Hands-on planning for multi-region journeys, milestone trips, or travelers who want extra peace of mind through departure.',
    features: [
      'Everything in Signature Itinerary',
      'Multi-country or regional route sequencing',
      'Unlimited refinements leading up to departure',
      'Rain-day swaps and flexible pacing backups',
      'Custom pre-trip checklist, etiquette, and transit guide',
      'Priority response for trip follow-up questions',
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
  return RETAINER_TIERS.find((t) => t.id === id) ?? RETAINER_TIERS[1];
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
