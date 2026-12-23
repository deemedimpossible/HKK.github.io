import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import {
  RETAINER_TIERS,
  SINGLE_TRIP_TIERS,
  type BillingCadence,
  type RetainerTierId,
} from '../data/retainers';
import {
  DEFAULT_CAD_RATES,
  formatCurrencyValue,
  roundNiceCurrencyAmount,
  type CurrencyCode,
} from '../utils/currency';

interface PricingPageProps {
  currency: CurrencyCode;
  exchangeRates?: Record<CurrencyCode, number>;
  onSelectRetainer: (tierId: RetainerTierId, cadence: BillingCadence) => void;
  onStartInquiry: () => void;
  onBackHome: () => void;
}

type PlanMode = 'retainer' | 'single';

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Pick a plan or send a free form',
    detail:
      'No payment today. Tell us where you want to go, your budget, and what you want handled.',
  },
  {
    step: '02',
    title: 'We plan & book everything',
    detail:
      'Flights, hotels, trains, rental cars, restaurants, tours—whatever your trip needs. You approve every booking before it is finalized.',
  },
  {
    step: '03',
    title: 'Show up and enjoy',
    detail:
      'Every confirmation, ticket note, and day-by-day schedule stays neatly organized inside My Trips.',
  },
];

const RETAINER_TERMS = [
  {
    index: '01',
    title: 'You approve every cost first',
    detail:
      'We share flight, hotel, train, and ticket prices before finalizing any booking—nothing is purchased without your go-ahead.',
  },
  {
    index: '02',
    title: 'Annual retainer, billed once per year',
    detail:
      'Your retainer covers a full 12 months of planning, booking, and ongoing support. You can decide whether to renew before your next annual date.',
  },
  {
    index: '03',
    title: 'Unused trips roll over',
    detail:
      'If life pushes a trip to next season, your unused trip allowance carries forward as long as your retainer stays active.',
  },
];

const ADD_ONS = [
  {
    title: 'Extra travelers / group coordination',
    note: 'Handling split flights, extra hotel rooms, or separate budgets for 5+ travelers.',
    cadPrice: 120,
    unit: 'per trip',
  },
  {
    title: 'Rush 72-hour turnaround',
    note: 'Fast-tracked flight & hotel options and bookings for last-minute trips.',
    cadPrice: 110,
    unit: 'per trip',
  },
  {
    title: 'Hard-to-get reservations watch',
    note: 'Extra monitoring and booking attempts for high-demand dining, ryokans, or tickets.',
    cadPrice: 85,
    unit: 'per trip',
  },
];

const RETAINER_COMPARISON_ROWS: Array<{
  label: string;
  active: string;
  office: string;
}> = [
  {
    label: 'Full trips planned & booked / yr',
    active: '2 trips (up to 10 days)',
    office: '4 trips (up to 14 days)',
  },
  {
    label: 'Flights, hotels & transit booked',
    active: 'Included',
    office: 'Included + groups',
  },
  {
    label: 'Dining, tours & activity bookings',
    active: 'Included',
    office: 'Priority watch',
  },
  {
    label: 'My Trips schedule & confirmations',
    active: 'Full live access',
    office: 'Priority + groups',
  },
  {
    label: 'Extra single-trip plan fees',
    active: 'None (included)',
    office: 'None (included)',
  },
  {
    label: 'Reply time',
    active: 'Within 24 hrs',
    office: 'Same-day priority',
  },
];

const SINGLE_COMPARISON_ROWS: Array<{
  label: string;
  brief: string;
  signature: string;
  bespoke: string;
}> = [
  {
    label: 'Flights & hotels booked for you',
    brief: 'Included',
    signature: 'Included',
    bespoke: 'Included',
  },
  {
    label: 'Trains, cars & transfers booked',
    brief: 'Arrival tips',
    signature: 'Included',
    bespoke: 'Multi-city included',
  },
  {
    label: 'Restaurants, tours & tickets',
    brief: 'Neighborhood tips',
    signature: 'Included',
    bespoke: 'Included + backups',
  },
  {
    label: 'Day-by-day trip schedule',
    brief: '—',
    signature: 'Included',
    bespoke: 'Included',
  },
  {
    label: 'Changes before you depart',
    brief: '1 check-in',
    signature: '1 full round',
    bespoke: 'Unlimited',
  },
  {
    label: 'My Trips confirmation hub',
    brief: 'Included',
    signature: 'Included',
    bespoke: 'Priority support',
  },
];

const FAQS = [
  {
    question: 'Do you actually book my flights, hotels, and activities?',
    answer:
      'Yes! We handle accommodations, flights, trains, rental cars, restaurants, tours, and tickets—whatever your trip needs. We always confirm prices and details with you before locking anything in.',
  },
  {
    question: 'What does the plan fee cover vs. actual travel costs?',
    answer:
      'The plan price covers our time to research, plan, coordinate, and book everything for you. The actual cost of your flights, hotels, and bookings is separate and charged transparently with zero hidden markups.',
  },
  {
    question: 'Should I choose a retainer or a single-trip plan?',
    answer:
      'Pick a Single-Trip Plan if you just want help with one vacation this year. Pick a Concierge Retainer if you take 2+ trips a year or want us available whenever flights, hotels, or reservations pop up—you won’t pay extra for single-trip plans while on retainer.',
  },
];

function formatPrice(
  cadAmount: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number>
): string {
  if (currency === 'CAD') {
    return `CA$${Math.round(cadAmount).toLocaleString('en-US')}`;
  }
  const rounded = roundNiceCurrencyAmount(cadAmount, currency, rates);
  return formatCurrencyValue(rounded, currency);
}

function formatPriceRange(
  minCad: number,
  maxCad: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number>
): string {
  const minStr = formatPrice(minCad, currency, rates);
  const maxStr = formatPrice(maxCad, currency, rates);
  if (currency === 'CAD') {
    return `${minStr}–${maxStr.replace(/^CA/, '')}`;
  }
  return `${minStr}–${maxStr}`;
}

export function PricingPage({
  currency,
  exchangeRates = DEFAULT_CAD_RATES,
  onSelectRetainer,
  onStartInquiry,
  onBackHome,
}: PricingPageProps) {
  const [planMode, setPlanMode] = useState<PlanMode>('retainer');
  const [hoveredMode, setHoveredMode] = useState<PlanMode | null>(null);
  const [hoveredRetainerTier, setHoveredRetainerTier] = useState<RetainerTierId | null>(null);
  const [hoveredSingleTier, setHoveredSingleTier] = useState<
    (typeof SINGLE_TRIP_TIERS)[number]['id'] | null
  >(null);
  const visualActiveMode: PlanMode = hoveredMode ?? planMode;
  const activeRetainerTierId: RetainerTierId =
    hoveredRetainerTier ??
    RETAINER_TIERS.find((t) => t.highlighted)?.id ??
    RETAINER_TIERS[0].id;
  const activeSingleTierId =
    hoveredSingleTier ??
    SINGLE_TRIP_TIERS.find((t) => t.highlighted)?.id ??
    SINGLE_TRIP_TIERS[0].id;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-16 sm:pt-12"
    >
      <div className="mb-6">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 hover:text-[#18181B] transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Travel Form
        </button>
      </div>

      {/* Editorial Header */}
      <section className="max-w-3xl">
        <div className="text-xs font-medium text-stone-500">
          HKK Concierge Travel · Pricing · Displayed in {currency}
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-medium tracking-tight text-[#18181B] mt-3 leading-[1.1] text-balance">
          {planMode === 'retainer'
            ? 'We plan and book your trips—all year long.'
            : 'One flat fee to plan and book your whole trip.'}
        </h1>
        <p className="text-base text-stone-600 leading-relaxed mt-4 max-w-2xl">
          We book accommodations, flights, trains, restaurants, activities—whatever your trip needs.
          Choose below whether you want ongoing coverage or help with a single trip.
        </p>
      </section>

      {/* Elevated Fee-Transparency & Retainer Guarantee Callout */}
      <section
        aria-label="Fee transparency and retainer guarantee"
        className="mt-7 bg-[#EFF6FF] border border-[#BFDBFE] rounded-2xl p-5 sm:p-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-0 divide-y md:divide-y-0 md:divide-x divide-[#BFDBFE]">
          <div className="md:col-span-7 md:pr-7">
            <div className="font-mono-tabular text-xs font-semibold text-[#1E3A8A]">
              Transparent Pricing · No Hidden Markups
            </div>
            <p className="text-sm sm:text-base font-medium text-[#18181B] leading-relaxed mt-1.5">
              Our fee covers our planning and booking service. The actual cost of flights, hotels,
              trains, and tickets is always shared and approved by you first—no hidden markups.
            </p>
          </div>

          <div className="pt-4 md:pt-0 md:col-span-5 md:pl-7 flex flex-col justify-center">
            <div className="font-mono-tabular text-xs font-semibold text-[#1E3A8A]">
              Retainer Clients
            </div>
            <p className="text-sm text-[#18181B] leading-relaxed mt-1.5">
              Have us on retainer? You won&apos;t pay extra for{' '}
              <span className="font-semibold text-[#1E3A8A]">Single-Trip Plans</span>—they&apos;re
              already covered while your retainer is active.
            </p>
          </div>
        </div>
      </section>

      {/* Option A: Stacked Boarding-Pass Split Ledger Picker */}
      <section aria-label="Choose a pricing path" className="mt-8">
        <div className="text-xs font-medium text-stone-500">
          Choose how you&apos;d like to work together
        </div>

        <div
          className="mt-3 space-y-4"
          onMouseLeave={() => setHoveredMode(null)}
        >
          {[
            {
              mode: 'retainer' as PlanMode,
              eyebrow: 'Year-round service',
              title: 'Concierge Retainers',
              bullets: [
                'Full-service booking: flights, hotels, trains & tickets',
                'Priority replies & ongoing trip adjustments',
                'Single-trip plans always included at $0 extra',
              ],
              priceRange: formatPriceRange(
                RETAINER_TIERS[0].monthlyCad,
                RETAINER_TIERS[RETAINER_TIERS.length - 1].monthlyCad,
                currency,
                exchangeRates
              ),
              priceCaption: '/ month · billed annually',
            },
            {
              mode: 'single' as PlanMode,
              eyebrow: 'Pay per journey',
              title: 'Single-Trip Plans',
              bullets: [
                'One bespoke trip, planned and booked end to end',
                'Flat transparent fee paid once',
                'No annual commitment',
              ],
              priceRange: formatPriceRange(
                SINGLE_TRIP_TIERS[0].baseCad,
                SINGLE_TRIP_TIERS[SINGLE_TRIP_TIERS.length - 1].baseCad,
                currency,
                exchangeRates
              ),
              priceCaption: 'flat fee per trip',
            },
          ].map((option) => {
            const isSelected = planMode === option.mode;
            const isHighlighted = visualActiveMode === option.mode;
            return (
              <button
                key={option.mode}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setPlanMode(option.mode)}
                onMouseEnter={() => setHoveredMode(option.mode)}
                onFocus={() => setHoveredMode(option.mode)}
                onBlur={() => setHoveredMode(null)}
                className={`group relative w-full text-left rounded-2xl bg-white overflow-hidden border-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F7F5F0] ${
                  isHighlighted
                    ? 'border-[#1E3A8A] shadow-sm'
                    : 'border-[#D8D1C5] bg-[#FCFBF9]'
                }`}
              >
                <div className="flex flex-col md:flex-row items-stretch">
                  {/* Left ticket accent strip */}
                  <div
                    aria-hidden="true"
                    className={`h-1.5 w-full md:h-auto md:w-2.5 shrink-0 transition-colors duration-200 ${
                      isHighlighted ? 'bg-[#DBEAFE]' : 'bg-[#ECE7DD]'
                    }`}
                  />

                  {/* Main left details */}
                  <div className="flex-1 px-5 sm:px-7 py-5 sm:py-6 min-w-0">
                    <div
                      className={`font-mono-tabular text-[11px] font-semibold tracking-[0.14em] uppercase transition-colors duration-200 ${
                        isHighlighted ? 'text-[#1E3A8A]' : 'text-stone-500'
                      }`}
                    >
                      {isSelected ? `Selected · ${option.eyebrow}` : option.eyebrow}
                    </div>
                    <div className="font-display text-2xl sm:text-[30px] font-medium tracking-tight text-[#18181B] mt-1 leading-tight">
                      {option.title}
                    </div>
                    <ul className="mt-3.5 space-y-1.5 text-sm text-[#18181B]">
                      {option.bullets.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <Check
                            aria-hidden="true"
                            className={`w-4 h-4 shrink-0 mt-0.5 transition-colors duration-200 ${
                              isHighlighted ? 'text-[#1E3A8A]' : 'text-stone-500'
                            }`}
                          />
                          <span className="leading-snug">{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Right perforated price stub */}
                  <div
                    className={`relative md:w-[270px] lg:w-[300px] shrink-0 px-5 sm:px-7 py-5 sm:py-6 flex flex-row md:flex-col items-center md:items-stretch justify-between gap-4 border-t md:border-t-0 md:border-l border-dashed transition-colors duration-200 ${
                      isHighlighted ? 'border-[#93C5FD]' : 'border-[#D6CFC2]'
                    }`}
                  >
                    {/* Boarding-pass top & bottom punch notches (desktop) */}
                    <span
                      aria-hidden="true"
                      className={`hidden md:block absolute -top-2.5 -left-2.5 w-5 h-5 rounded-full bg-[#F7F5F0] border-2 transition-colors duration-200 ${
                        isHighlighted ? 'border-[#1E3A8A]' : 'border-[#D8D1C5]'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`hidden md:block absolute -bottom-2.5 -left-2.5 w-5 h-5 rounded-full bg-[#F7F5F0] border-2 transition-colors duration-200 ${
                        isHighlighted ? 'border-[#1E3A8A]' : 'border-[#D8D1C5]'
                      }`}
                    />

                    <div className="order-2 md:order-1 flex justify-end shrink-0">
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors duration-200 ${
                          isSelected
                            ? isHighlighted
                              ? 'bg-[#1E3A8A] text-white shadow-sm'
                              : 'bg-stone-300 text-white'
                            : isHighlighted
                              ? 'border-2 border-[#1E3A8A] bg-[#EFF6FF]'
                              : 'border border-[#C9C1B4] bg-white'
                        }`}
                      >
                        {isSelected && <Check className="w-4 h-4 stroke-[2.75]" />}
                      </span>
                    </div>

                    <div className="order-1 md:order-2 md:my-auto">
                      <div
                        className={`font-mono-tabular text-2xl sm:text-[28px] font-semibold tracking-tight leading-none transition-colors duration-200 ${
                          isHighlighted ? 'text-[#1E3A8A]' : 'text-[#18181B]'
                        }`}
                      >
                        {option.priceRange}
                      </div>
                      <div className="text-xs sm:text-sm text-stone-600 mt-1.5">
                        {option.priceCaption}
                      </div>
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Tier Grid Header */}
      <div className="mt-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#18181B]">
          {planMode === 'retainer' ? 'Concierge Retainer Tiers' : 'Single-Trip Plan Options'}
        </h2>

        {planMode === 'retainer' && (
          <div className="font-mono-tabular text-xs font-medium text-stone-600">
            Billed annually · No monthly billing
          </div>
        )}
      </div>

      {/* Tier Cards */}
      {planMode === 'retainer' ? (
        <section
          aria-label="Concierge retainer tiers"
          className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch"
          onMouseLeave={() => setHoveredRetainerTier(null)}
        >
          {RETAINER_TIERS.map((tier) => {
            const isHighlighted = activeRetainerTierId === tier.id;
            return (
              <article
                key={tier.id}
                onMouseEnter={() => setHoveredRetainerTier(tier.id)}
                onFocus={() => setHoveredRetainerTier(tier.id)}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) {
                    setHoveredRetainerTier(null);
                  }
                }}
                className={`rounded-2xl p-6 sm:p-8 flex flex-col justify-between border-2 transition-all duration-200 ${
                  isHighlighted
                    ? 'bg-[#EFF6FF]/65 border-[#1E3A8A] shadow-sm'
                    : 'bg-white border-[#E4DFD5] shadow-sm'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <span
                      className={`font-mono-tabular transition-colors duration-200 ${
                        isHighlighted ? 'text-[#1E3A8A] font-semibold' : 'text-stone-500'
                      }`}
                    >
                      {tier.index}. {tier.name}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline gap-2">
                    <span
                      className={`font-mono-tabular text-4xl font-semibold tracking-tight transition-colors duration-200 ${
                        isHighlighted ? 'text-[#1E3A8A]' : 'text-[#18181B]'
                      }`}
                    >
                      {formatPrice(tier.monthlyCad, currency, exchangeRates)}
                    </span>
                    <span className="text-xs text-stone-500">/ month</span>
                  </div>

                  <p className="text-xs text-stone-500 mt-1.5 font-mono-tabular">
                    {formatPrice(tier.annualCad, currency, exchangeRates)} billed annually
                  </p>
                  <p
                    className={`text-xs font-medium mt-2 transition-colors duration-200 ${
                      isHighlighted ? 'text-[#1E3A8A]' : 'text-stone-600'
                    }`}
                  >
                    {tier.kicker}
                  </p>
                  <p className="text-sm text-stone-600 leading-relaxed mt-3">{tier.summary}</p>

                  <ul className="mt-6 pt-5 border-t border-[#E4DFD5] space-y-2.5 text-sm text-[#18181B]">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className={`w-4 h-4 shrink-0 mt-0.5 transition-colors duration-200 ${
                            isHighlighted ? 'text-[#1E3A8A]' : 'text-stone-500'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="leading-snug">{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-4">
                  <button
                    type="button"
                    onClick={() => onSelectRetainer(tier.id, 'annual')}
                    className={`w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border transition-colors duration-200 whitespace-nowrap ${
                      isHighlighted
                        ? 'text-white bg-[#1E3A8A] border-[#1E3A8A] hover:bg-[#172554]'
                        : 'text-[#18181B] bg-[#F7F5F0] border-[#D6CFC2] hover:bg-[#EDE9E0]'
                    }`}
                  >
                    {tier.ctaLabel}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <section
          aria-label="Single-trip pricing plans"
          className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch"
          onMouseLeave={() => setHoveredSingleTier(null)}
        >
          {SINGLE_TRIP_TIERS.map((tier) => {
            const isHighlighted = activeSingleTierId === tier.id;
            return (
              <article
                key={tier.id}
                onMouseEnter={() => setHoveredSingleTier(tier.id)}
                onFocus={() => setHoveredSingleTier(tier.id)}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) {
                    setHoveredSingleTier(null);
                  }
                }}
                className={`rounded-2xl p-6 sm:p-8 flex flex-col justify-between border-2 transition-all duration-200 ${
                  isHighlighted
                    ? 'bg-[#EFF6FF]/65 border-[#1E3A8A] shadow-sm'
                    : 'bg-white border-[#E4DFD5] shadow-sm'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <span
                      className={`font-mono-tabular transition-colors duration-200 ${
                        isHighlighted ? 'text-[#1E3A8A] font-semibold' : 'text-stone-500'
                      }`}
                    >
                      {tier.index}. {tier.name}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline gap-2">
                    <span
                      className={`font-mono-tabular text-4xl font-semibold tracking-tight transition-colors duration-200 ${
                        isHighlighted ? 'text-[#1E3A8A]' : 'text-[#18181B]'
                      }`}
                    >
                      {formatPrice(tier.baseCad, currency, exchangeRates)}
                    </span>
                    <span className="text-xs text-stone-500">
                      {tier.includedDays
                        ? `base · up to ${tier.includedDays} days`
                        : 'flat per trip'}
                    </span>
                  </div>

                  <p
                    className={`text-xs mt-1.5 transition-colors duration-200 ${
                      isHighlighted ? 'text-[#1E3A8A] font-medium' : 'text-stone-500'
                    }`}
                  >
                    {tier.kicker}
                  </p>
                  <p className="text-sm text-stone-600 leading-relaxed mt-4">{tier.summary}</p>

                  <ul className="mt-6 pt-5 border-t border-[#E4DFD5] space-y-2.5 text-sm text-[#18181B]">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className={`w-4 h-4 shrink-0 mt-0.5 transition-colors duration-200 ${
                            isHighlighted ? 'text-[#1E3A8A]' : 'text-stone-500'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="leading-snug">{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-4">
                  <button
                    type="button"
                    onClick={onStartInquiry}
                    className={`w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border transition-colors duration-200 whitespace-nowrap ${
                      isHighlighted
                        ? 'text-white bg-[#1E3A8A] border-[#1E3A8A] hover:bg-[#172554]'
                        : 'text-[#18181B] bg-[#F7F5F0] border-[#D6CFC2] hover:bg-[#EDE9E0]'
                    }`}
                  >
                    {tier.ctaLabel}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {tier.extraDayCad > 0 && (
                    <p className="text-[11px] text-stone-500 text-center mt-2.5 font-mono-tabular">
                      +{formatPrice(tier.extraDayCad, currency, exchangeRates)} per extra day past{' '}
                      {tier.includedDays}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Simple 3-Step Strip */}
      <section
        aria-label="How our concierge service works"
        className="mt-10 bg-white border border-[#E4DFD5] rounded-2xl p-5 sm:p-6 shadow-sm"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6 divide-y md:divide-y-0 md:divide-x divide-[#EFECE4]">
          {HOW_IT_WORKS.map((item, idx) => (
            <div key={item.step} className={idx === 0 ? '' : 'pt-4 md:pt-0 md:pl-6'}>
              <div className="font-mono-tabular text-xs font-semibold text-[#1E3A8A]">
                {item.step}. {item.title}
              </div>
              <p className="text-sm text-stone-600 leading-relaxed mt-1.5">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Retainer Terms Strip */}
      {planMode === 'retainer' && (
        <section
          aria-label="How the retainer works"
          className="mt-6 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 divide-y md:divide-y-0 md:divide-x divide-[#EFECE4]">
            {RETAINER_TERMS.map((item, idx) => (
              <div key={item.index} className={idx === 0 ? 'pt-1 md:pt-0' : 'pt-5 md:pt-0 md:pl-8'}>
                <div className="font-mono-tabular text-xs font-medium text-[#1E3A8A]">
                  {item.index}. {item.title}
                </div>
                <p className="text-sm text-stone-600 leading-relaxed mt-2">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Feature Comparison Table & Optional Add-Ons */}
      <section className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm overflow-x-auto">
          <h2 className="font-display text-2xl font-medium text-[#18181B]">
            Compare what&apos;s included
          </h2>
          {planMode === 'retainer' ? (
            <table className="w-full mt-5 text-left border-collapse min-w-[420px]">
              <thead>
                <tr className="border-b border-[#E4DFD5] text-[11px] uppercase tracking-wider text-stone-500">
                  <th className="pb-3 font-medium">What&apos;s Included</th>
                  <th className="pb-3 font-medium text-[#1E3A8A]">Active Traveler</th>
                  <th className="pb-3 font-medium">Private Travel Desk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4] text-sm">
                {RETAINER_COMPARISON_ROWS.map((row) => (
                  <tr key={row.label}>
                    <td className="py-3 pr-3 font-medium text-[#18181B]">{row.label}</td>
                    <td className="py-3 pr-3 font-medium text-[#1E3A8A]">{row.active}</td>
                    <td className="py-3 text-stone-700">{row.office}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full mt-5 text-left border-collapse min-w-[460px]">
              <thead>
                <tr className="border-b border-[#E4DFD5] text-[11px] uppercase tracking-wider text-stone-500">
                  <th className="pb-3 font-medium">What&apos;s Included</th>
                  <th className="pb-3 font-medium">Flights &amp; Stays</th>
                  <th className="pb-3 font-medium text-[#1E3A8A]">Complete Trip</th>
                  <th className="pb-3 font-medium">Full Concierge</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4] text-sm">
                {SINGLE_COMPARISON_ROWS.map((row) => (
                  <tr key={row.label}>
                    <td className="py-3 pr-3 font-medium text-[#18181B]">{row.label}</td>
                    <td className="py-3 pr-3 text-stone-600">{row.brief}</td>
                    <td className="py-3 pr-3 font-medium text-[#1E3A8A]">{row.signature}</td>
                    <td className="py-3 text-stone-700">{row.bespoke}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm">
          <h2 className="font-display text-2xl font-medium text-[#18181B]">Optional add-ons</h2>
          <ul className="mt-5 divide-y divide-[#EFECE4]">
            {ADD_ONS.map((addon) => (
              <li
                key={addon.title}
                className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#18181B]">{addon.title}</div>
                  <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">{addon.note}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono-tabular text-sm font-semibold text-[#1E3A8A]">
                    +{formatPrice(addon.cadPrice, currency, exchangeRates)}
                  </div>
                  <div className="text-[11px] text-stone-400">{addon.unit}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Common Questions */}
      <section className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
        {FAQS.map((item) => (
          <div key={item.question} className="pt-5 border-t border-[#D6CFC2]">
            <h3 className="font-display text-lg font-medium text-[#18181B]">{item.question}</h3>
            <p className="text-sm text-stone-600 leading-relaxed mt-2">{item.answer}</p>
          </div>
        ))}
      </section>

      {/* Bottom CTA Band */}
      <section className="mt-12 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="max-w-xl">
          <div className="text-xs font-medium text-[#1E3A8A]">No obligation to submit</div>
          <h3 className="font-display text-2xl font-medium text-[#18181B] mt-1">
            Tell us about your upcoming trips and we&apos;ll recommend the right fit together.
          </h3>
        </div>
        <button
          type="button"
          onClick={onStartInquiry}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          Open Travel Form
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>
    </motion.div>
  );
}
