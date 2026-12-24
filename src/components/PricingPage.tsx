import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import {
  RETAINER_TIERS,
  SINGLE_TRIP_TIERS,
  type BillingCadence,
  type RetainerTierId,
  type SingleTripTier,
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
  onSelectSingleTrip: (tierId: SingleTripTier['id']) => void;
  isPostBookingSelection?: boolean;
  postBookingRef?: string | null;
  onSelectPostBookingTier?: (tierName: string) => void;
  onStartInquiry: () => void;
  onBackHome: () => void;
}

type PlanMode = 'retainer' | 'single';

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'We get to know you first',
    detail:
      'No payment today. We start by learning what type of traveler you are, your pace, your desires, and what you truly want out of your trips.',
  },
  {
    step: '02',
    title: 'Hand in hand on every detail',
    detail:
      'We work closely with you to understand exactly what you want—shaping your ideas together and sharing every travel cost for your approval first.',
  },
  {
    step: '03',
    title: 'We take care of everything',
    detail:
      'Flights, accommodations, trains, dining, and activities—we handle every booking and keep everything organized in My Trips so you just enjoy the journey.',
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
    active: '6 trips (up to 14 days)',
    office: '1 trip/month (12/yr, up to 14 days)',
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
    label: 'Area guide & what to watch out for',
    brief: 'Included',
    signature: 'Included',
    bespoke: 'Included',
  },
  {
    label: 'Flights & hotels booked for you',
    brief: 'Advice only',
    signature: 'Included',
    bespoke: 'Included',
  },
  {
    label: 'Trains, cars & transfers booked',
    brief: 'Tips & advice',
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
    label: 'Backup plans & rainy-day ideas',
    brief: 'General tips',
    signature: 'Included',
    bespoke: 'Full backup plans',
  },
  {
    label: 'Bookings & tips in one place',
    brief: 'Written recap',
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
  onSelectSingleTrip,
  isPostBookingSelection = false,
  postBookingRef = null,
  onSelectPostBookingTier,
  onStartInquiry,
  onBackHome,
}: PricingPageProps) {
  const [planMode, setPlanMode] = useState<PlanMode>('single');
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
          {isPostBookingSelection ? 'Back to Booking Confirmation' : 'Back to Travel Form'}
        </button>
      </div>

      {isPostBookingSelection && (
        <div
          role="note"
          className="mb-6 px-5 py-4 rounded-2xl bg-[#EFF6FF] border-2 border-[#1E3A8A]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
        >
          <div>
            <span className="font-semibold text-[#1E3A8A]">
              Selecting a pricing tier{postBookingRef ? ` for ${postBookingRef}` : ''}
            </span>
            <p className="text-[#18181B] mt-0.5 leading-relaxed">
              Choose any option below to attach it directly to your booking confirmation.{' '}
              <span className="font-medium">No payment required at this time.</span>
            </p>
          </div>
        </div>
      )}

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

      {/* Reassuring No-Obligation CTA Band */}
      <section
        aria-label="No obligation to submit"
        className="mt-7 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-7 shadow-sm"
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <div className="text-xs font-medium text-[#1E3A8A]">No obligation to submit</div>
            <h2 className="mt-1 leading-tight">
              <span className="font-display text-3xl sm:text-4xl font-semibold text-[#1E3A8A] tracking-tight">
                Relax!
              </span>{' '}
              <span className="font-display text-xl sm:text-2xl font-medium text-[#18181B]">
                Don&apos;t worry about pricing!
              </span>
            </h2>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed mt-1.5">
              Tell us about your upcoming trips and we will work together to find the right fit!
            </p>
          </div>
          <button
            type="button"
            onClick={onStartInquiry}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Open Travel Form
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-4 pt-3.5 border-t border-[#EFECE4] text-xs font-medium text-stone-500">
          Please see below for more pricing information!
        </p>
      </section>

      {/* Elevated Fee-Transparency & Retainer Guarantee Callout */}
      <section
        aria-label="Fee transparency and retainer guarantee"
        className="mt-5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-2xl p-5 sm:p-6"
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
            {
              mode: 'retainer' as PlanMode,
              eyebrow: 'Year-round · No payment today',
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

      {/* Prominent No Payment Today callout for Concierge Retainers */}
      {planMode === 'retainer' && (
        <div
          role="note"
          aria-label="No payment today for concierge retainers"
          className="mt-4 bg-[#EFF6FF] border-2 border-[#1E3A8A]/35 rounded-2xl px-5 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div>
            <div className="font-mono-tabular text-sm sm:text-base font-bold tracking-wide text-[#1E3A8A] uppercase">
              No payment today — let&apos;s get to know you first
            </div>
            <p className="text-sm text-[#18181B] leading-relaxed mt-1">
              Choosing a Concierge Retainer simply lets us connect first—no card or payment is
              required today. We&apos;ll talk through your travel style and goals to make sure
              we&apos;re the right fit before anything begins.
            </p>
          </div>
        </div>
      )}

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
                    onClick={() =>
                      isPostBookingSelection && onSelectPostBookingTier
                        ? onSelectPostBookingTier(`${tier.name} (Retainer)`)
                        : onSelectRetainer(tier.id, 'annual')
                    }
                    className={`w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border transition-colors duration-200 whitespace-nowrap ${
                      isHighlighted
                        ? 'text-white bg-[#1E3A8A] border-[#1E3A8A] hover:bg-[#172554]'
                        : 'text-[#18181B] bg-[#F7F5F0] border-[#D6CFC2] hover:bg-[#EDE9E0]'
                    }`}
                  >
                    {isPostBookingSelection ? 'Select This Tier' : tier.ctaLabel}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <p className="text-xs font-medium text-[#1E3A8A] text-center mt-2.5">
                    {isPostBookingSelection
                      ? 'No payment required at this time'
                      : 'No payment today — we get to know you first'}
                  </p>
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
                    onClick={() =>
                      isPostBookingSelection && onSelectPostBookingTier
                        ? onSelectPostBookingTier(tier.name)
                        : onSelectSingleTrip(tier.id)
                    }
                    className={`w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border transition-colors duration-200 whitespace-nowrap ${
                      isHighlighted
                        ? 'text-white bg-[#1E3A8A] border-[#1E3A8A] hover:bg-[#172554]'
                        : 'text-[#18181B] bg-[#F7F5F0] border-[#D6CFC2] hover:bg-[#EDE9E0]'
                    }`}
                  >
                    {isPostBookingSelection ? 'Select This Tier' : tier.ctaLabel}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {isPostBookingSelection && (
                    <p className="text-xs font-medium text-[#1E3A8A] text-center mt-2.5">
                      No payment required at this time
                    </p>
                  )}
                  {tier.extraDayCad > 0 && (
                    <p
                      className={`text-[11px] text-stone-500 text-center font-mono-tabular ${
                        isPostBookingSelection ? 'mt-1.5' : 'mt-2.5'
                      }`}
                    >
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

      {/* Unified Personal 3-Step Strip */}
      <section
        aria-label="How we work together"
        className="mt-10 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-7 shadow-sm"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-7 divide-y md:divide-y-0 md:divide-x divide-[#EFECE4]">
          {HOW_IT_WORKS.map((item, idx) => (
            <div key={item.step} className={idx === 0 ? '' : 'pt-5 md:pt-0 md:pl-7'}>
              <div className="font-mono-tabular text-xs font-semibold text-[#1E3A8A]">
                {item.step}. {item.title}
              </div>
              <p className="text-sm text-stone-600 leading-relaxed mt-2">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Feature Comparison Table & Optional Add-Ons */}
      <section className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm overflow-x-auto">
          <h2 className="font-display text-2xl font-medium text-[#18181B]">
            Compare what&apos;s included
          </h2>
          {planMode === 'retainer' ? (
            <table
              className="w-full mt-5 text-left border-collapse min-w-[420px]"
              onMouseLeave={() => setHoveredRetainerTier(null)}
            >
              <thead>
                <tr className="border-b border-[#E4DFD5] text-[11px] uppercase tracking-wider text-stone-500">
                  <th className="pb-3 pr-3 font-medium">What&apos;s Included</th>
                  {(
                    [
                      { id: 'active' as const, label: 'Active Traveler' },
                      { id: 'office' as const, label: 'Private Travel Desk' },
                    ]
                  ).map((col) => {
                    const isColActive = activeRetainerTierId === col.id;
                    return (
                      <th
                        key={col.id}
                        onMouseEnter={() => setHoveredRetainerTier(col.id)}
                        className={`pb-3 px-3 pt-2 rounded-t-lg font-semibold border-b-2 transition-colors duration-200 ${
                          isColActive
                            ? 'bg-[#EFF6FF] text-[#1E3A8A] border-[#1E3A8A]'
                            : 'text-stone-500 border-transparent'
                        }`}
                      >
                        {col.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4] text-sm">
                {RETAINER_COMPARISON_ROWS.map((row, rowIdx) => {
                  const isLast = rowIdx === RETAINER_COMPARISON_ROWS.length - 1;
                  return (
                    <tr key={row.label}>
                      <td className="py-3 pr-3 font-medium text-[#18181B]">{row.label}</td>
                      {(
                        [
                          { id: 'active' as const, value: row.active },
                          { id: 'office' as const, value: row.office },
                        ]
                      ).map((col) => {
                        const isColActive = activeRetainerTierId === col.id;
                        return (
                          <td
                            key={col.id}
                            onMouseEnter={() => setHoveredRetainerTier(col.id)}
                            className={`py-3 px-3 transition-colors duration-200 ${
                              isLast ? 'rounded-b-lg' : ''
                            } ${
                              isColActive
                                ? 'bg-[#EFF6FF]/75 font-medium text-[#1E3A8A]'
                                : 'text-stone-600'
                            }`}
                          >
                            {col.value}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table
              className="w-full mt-5 text-left border-collapse min-w-[460px]"
              onMouseLeave={() => setHoveredSingleTier(null)}
            >
              <thead>
                <tr className="border-b border-[#E4DFD5] text-[11px] uppercase tracking-wider text-stone-500">
                  <th className="pb-3 pr-3 font-medium">What&apos;s Included</th>
                  {(
                    [
                      { id: 'brief' as const, label: 'Consultation' },
                      { id: 'signature' as const, label: 'Complete Trip' },
                      { id: 'bespoke' as const, label: 'Full Concierge' },
                    ]
                  ).map((col) => {
                    const isColActive = activeSingleTierId === col.id;
                    return (
                      <th
                        key={col.id}
                        onMouseEnter={() => setHoveredSingleTier(col.id)}
                        className={`pb-3 px-3 pt-2 rounded-t-lg font-semibold border-b-2 transition-colors duration-200 ${
                          isColActive
                            ? 'bg-[#EFF6FF] text-[#1E3A8A] border-[#1E3A8A]'
                            : 'text-stone-500 border-transparent'
                        }`}
                      >
                        {col.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4] text-sm">
                {SINGLE_COMPARISON_ROWS.map((row, rowIdx) => {
                  const isLast = rowIdx === SINGLE_COMPARISON_ROWS.length - 1;
                  return (
                    <tr key={row.label}>
                      <td className="py-3 pr-3 font-medium text-[#18181B]">{row.label}</td>
                      {(
                        [
                          { id: 'brief' as const, value: row.brief },
                          { id: 'signature' as const, value: row.signature },
                          { id: 'bespoke' as const, value: row.bespoke },
                        ]
                      ).map((col) => {
                        const isColActive = activeSingleTierId === col.id;
                        return (
                          <td
                            key={col.id}
                            onMouseEnter={() => setHoveredSingleTier(col.id)}
                            className={`py-3 px-3 transition-colors duration-200 ${
                              isLast ? 'rounded-b-lg' : ''
                            } ${
                              isColActive
                                ? 'bg-[#EFF6FF]/75 font-medium text-[#1E3A8A]'
                                : 'text-stone-600'
                            }`}
                          >
                            {col.value}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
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
    </motion.div>
  );
}
