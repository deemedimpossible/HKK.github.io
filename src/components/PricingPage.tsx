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

const RETAINER_TERMS = [
  {
    index: '01',
    title: 'Zero commissions or markups',
    detail:
      'You always book and pay flights, hotels, and trains directly at published rates. Retainers strictly cover independent planning and advisory.',
  },
  {
    index: '02',
    title: 'Flexible 3-month start, pause anytime',
    detail:
      'Monthly retainers carry a 3-month initial term so we can build your travel calendar properly. After that, pause or cancel before your next billing date.',
  },
  {
    index: '03',
    title: 'Rollover protection for unused trips',
    detail:
      'If life shifts a trip into the next season, unused itinerary credits roll forward while your membership stays active—never wasted on a slow quarter.',
  },
];

const ADD_ONS = [
  {
    title: 'Extra group / separate travelers',
    note: 'Coordinating split arrivals, separate rooms, or varied budgets for 5+ travelers.',
    cadPrice: 120,
    unit: 'per trip',
  },
  {
    title: 'Expedited 72-hour brief turnaround',
    note: 'Prioritized hotel shortlist and route layout for last-minute departures.',
    cadPrice: 110,
    unit: 'per trip',
  },
  {
    title: 'Dedicated dining & booking watch list',
    note: 'Expanded reservation calendar reminders for high-demand omakase, ryokans, or tickets.',
    cadPrice: 85,
    unit: 'per trip',
  },
];

const RETAINER_COMPARISON_ROWS: Array<{
  label: string;
  standby: string;
  active: string;
  office: string;
}> = [
  { label: 'Full itineraries included / yr', standby: 'Member rate', active: '2 × 10-day trips', office: '4 × 14-day trips' },
  { label: 'Hotel & route gut-checks', standby: 'Included', active: 'Unlimited', office: 'Unlimited' },
  { label: 'Live My Trips calendar sync', standby: 'Summary', active: 'Full access', office: 'Priority + groups' },
  { label: 'Booking & dining watch alerts', standby: 'Seasonal tips', active: 'Included', office: 'Dedicated watch' },
  { label: 'Extra trip member discount', standby: '20% off', active: '25% off', office: '35% off' },
  { label: 'Response cadence', standby: 'Within 48 hrs', active: 'Within 24 hrs', office: 'Same-day priority' },
];

const SINGLE_COMPARISON_ROWS: Array<{
  label: string;
  brief: string;
  signature: string;
  bespoke: string;
}> = [
  { label: 'Vetted hotel matches', brief: '3–5 stays', signature: 'Up to 3 per base', bespoke: 'Unlimited shortlists' },
  { label: 'Day-by-day calendar plan', brief: '—', signature: 'Included', bespoke: 'Included' },
  { label: 'Rail & transit routing', brief: 'Overview', signature: 'Full route plan', bespoke: 'Multi-region logistics' },
  { label: 'Dining & neighborhood guide', brief: 'Neighborhoods', signature: 'Shortlists + timing', bespoke: 'Custom + backups' },
  { label: 'Revision rounds', brief: '—', signature: '1 full round', bespoke: 'Unlimited pre-trip' },
  { label: 'Shared My Trips updates', brief: 'Summary', signature: 'Calendar + notes', bespoke: 'Priority updates' },
];

const FAQS = [
  {
    question: 'Should I choose a retainer or a single-trip plan?',
    answer:
      'If you only travel once this year and want a single itinerary, a one-off plan is usually cheaper. If you take two or more trips a year—or want year-round help watching routes, hotels, and booking windows—a retainer saves money and keeps every trip organized together.',
  },
  {
    question: 'Do I pay for flights and hotels through you?',
    answer:
      'No. You book and pay airlines, hotels, and rail operators directly at their published rates. Our fee covers independent planning and ongoing concierge support only, with zero markups or commissions.',
  },
  {
    question: 'What happens if I want to pause or switch plans?',
    answer:
      'Submitting the travel form is free with no commitment. Once onboarded on a monthly retainer, you can pause or switch between Standby, Active Traveler, and Private Travel Desk anytime after the first 3 months.',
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

export function PricingPage({
  currency,
  exchangeRates = DEFAULT_CAD_RATES,
  onSelectRetainer,
  onStartInquiry,
  onBackHome,
}: PricingPageProps) {
  const [planMode, setPlanMode] = useState<PlanMode>('retainer');
  const [cadence, setCadence] = useState<BillingCadence>('annual');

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

      {/* Editorial Header + Plan Mode Switch */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-3xl">
          <div className="text-xs font-medium text-stone-500">
            HKK Concierge Travel · Retainer &amp; Per-Trip Pricing · Displayed in {currency}
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-medium tracking-tight text-[#18181B] mt-3 leading-[1.1] text-balance">
            {planMode === 'retainer'
              ? 'An ongoing travel desk, ready before every departure.'
              : 'Clear, flat-rate trip planning with zero booking markups.'}
          </h1>
          <p className="text-base text-stone-600 leading-relaxed mt-4 max-w-2xl">
            {planMode === 'retainer'
              ? 'Keep Heather and Kevin on retainer for year-round trip pacing, hotel gut-checks, and booking-window alerts. You always pay airlines, hotels, and rail directly at cost.'
              : 'Prefer to start with a single journey? Submit the travel form for free first, agree on a flat planning fee upfront, and always book travel directly at cost.'}
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2.5 shrink-0">
          <div
            role="tablist"
            aria-label="Pricing model"
            className="inline-flex items-center gap-1 p-1 bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={planMode === 'retainer'}
              onClick={() => setPlanMode('retainer')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                planMode === 'retainer'
                  ? 'bg-white text-[#1E3A8A] shadow-sm'
                  : 'text-stone-600 hover:text-[#18181B]'
              }`}
            >
              Concierge Retainers
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={planMode === 'single'}
              onClick={() => setPlanMode('single')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                planMode === 'single'
                  ? 'bg-white text-[#1E3A8A] shadow-sm'
                  : 'text-stone-600 hover:text-[#18181B]'
              }`}
            >
              Single-Trip Plans
            </button>
          </div>

          {planMode === 'retainer' && (
            <div
              role="group"
              aria-label="Billing cadence"
              className="inline-flex items-center gap-3 text-xs"
            >
              <button
                type="button"
                onClick={() => setCadence('monthly')}
                className={`transition-colors whitespace-nowrap ${
                  cadence === 'monthly'
                    ? 'font-semibold text-[#18181B] underline underline-offset-4'
                    : 'text-stone-500 hover:text-[#18181B]'
                }`}
              >
                Monthly billing
              </button>
              <span aria-hidden="true" className="text-stone-300">
                /
              </span>
              <button
                type="button"
                onClick={() => setCadence('annual')}
                className={`transition-colors whitespace-nowrap ${
                  cadence === 'annual'
                    ? 'font-semibold text-[#1E3A8A] underline underline-offset-4'
                    : 'text-stone-500 hover:text-[#18181B]'
                }`}
              >
                Annual (2 months free)
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Tier Cards */}
      {planMode === 'retainer' ? (
        <section
          aria-label="Concierge retainer tiers"
          className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch"
        >
          {RETAINER_TIERS.map((tier) => {
            const isHighlighted = Boolean(tier.highlighted);
            const displayPrice =
              cadence === 'annual' ? Math.round(tier.annualCad / 12) : tier.monthlyCad;
            return (
              <article
                key={tier.id}
                className={`rounded-2xl p-6 sm:p-8 flex flex-col justify-between transition-colors ${
                  isHighlighted
                    ? 'bg-[#EFF6FF]/65 border border-[#1E3A8A]/45 shadow-sm'
                    : 'bg-white border border-[#E4DFD5] shadow-sm'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <span className="font-mono-tabular text-[#1E3A8A]">
                      {tier.index}. {tier.name}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="font-mono-tabular text-4xl font-semibold tracking-tight text-[#18181B]">
                      {formatPrice(displayPrice, currency, exchangeRates)}
                    </span>
                    <span className="text-xs text-stone-500">/ month</span>
                  </div>

                  <p className="text-xs text-stone-500 mt-1.5 font-mono-tabular">
                    {cadence === 'annual'
                      ? `${formatPrice(tier.annualCad, currency, exchangeRates)} billed annually · Save ${formatPrice(tier.monthlyCad * 2, currency, exchangeRates)}`
                      : `Billed monthly · 3-month minimum`}
                  </p>
                  <p className="text-xs font-medium text-[#1E3A8A] mt-2">{tier.kicker}</p>
                  <p className="text-sm text-stone-600 leading-relaxed mt-3">{tier.summary}</p>

                  <ul className="mt-6 pt-5 border-t border-[#E4DFD5] space-y-2.5 text-sm text-[#18181B]">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5"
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
                    onClick={() => onSelectRetainer(tier.id, cadence)}
                    className={`w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      isHighlighted
                        ? 'text-white bg-[#1E3A8A] hover:bg-[#172554]'
                        : 'text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#D6CFC2]'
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
          className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch"
        >
          {SINGLE_TRIP_TIERS.map((tier) => {
            const isHighlighted = Boolean(tier.highlighted);
            return (
              <article
                key={tier.id}
                className={`rounded-2xl p-6 sm:p-8 flex flex-col justify-between transition-colors ${
                  isHighlighted
                    ? 'bg-[#EFF6FF]/65 border border-[#1E3A8A]/45 shadow-sm'
                    : 'bg-white border border-[#E4DFD5] shadow-sm'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <span className="font-mono-tabular text-[#1E3A8A]">
                      {tier.index}. {tier.name}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="font-mono-tabular text-4xl font-semibold tracking-tight text-[#18181B]">
                      {formatPrice(tier.baseCad, currency, exchangeRates)}
                    </span>
                    <span className="text-xs text-stone-500">
                      {tier.includedDays
                        ? `base · up to ${tier.includedDays} days`
                        : 'flat per trip'}
                    </span>
                  </div>

                  <p className="text-xs text-stone-500 mt-1.5">{tier.kicker}</p>
                  <p className="text-sm text-stone-600 leading-relaxed mt-4">{tier.summary}</p>

                  <ul className="mt-6 pt-5 border-t border-[#E4DFD5] space-y-2.5 text-sm text-[#18181B]">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5"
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
                    className={`w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      isHighlighted
                        ? 'text-white bg-[#1E3A8A] hover:bg-[#172554]'
                        : 'text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#D6CFC2]'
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

      {/* Retainer Terms Strip */}
      {planMode === 'retainer' && (
        <section
          aria-label="How the retainer works"
          className="mt-10 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm"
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
            <table className="w-full mt-5 text-left border-collapse min-w-[480px]">
              <thead>
                <tr className="border-b border-[#E4DFD5] text-[11px] uppercase tracking-wider text-stone-500">
                  <th className="pb-3 font-medium">Benefit</th>
                  <th className="pb-3 font-medium">Standby</th>
                  <th className="pb-3 font-medium text-[#1E3A8A]">Active</th>
                  <th className="pb-3 font-medium">Travel Desk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4] text-sm">
                {RETAINER_COMPARISON_ROWS.map((row) => (
                  <tr key={row.label}>
                    <td className="py-3 pr-3 font-medium text-[#18181B]">{row.label}</td>
                    <td className="py-3 pr-3 text-stone-600">{row.standby}</td>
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
                  <th className="pb-3 font-medium">Deliverable</th>
                  <th className="pb-3 font-medium">Brief</th>
                  <th className="pb-3 font-medium text-[#1E3A8A]">Signature</th>
                  <th className="pb-3 font-medium">Concierge</th>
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
