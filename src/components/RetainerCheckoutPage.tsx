import { AlertCircle, ArrowLeft, ArrowRight, Check, Loader2, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import {
  getRetainerPriceCad,
  getRetainerTierById,
  RETAINER_TIERS,
  type BillingCadence,
  type PreferredContactMethod,
  type RetainerTierId,
  type SavedRetainerEnrollment,
} from '../data/retainers';
import {
  DEFAULT_CAD_RATES,
  formatCurrencyValue,
  roundNiceCurrencyAmount,
  type CurrencyCode,
} from '../utils/currency';
import { playPassportStamp, playSoftClick } from '../utils/sound';
import { submitRetainerEnrollment } from '../utils/submitForm';

interface RetainerCheckoutPageProps {
  initialTierId: RetainerTierId;
  initialCadence: BillingCadence;
  currency: CurrencyCode;
  exchangeRates?: Record<CurrencyCode, number>;
  soundEnabled: boolean;
  onCompleteEnrollment: (enrollment: SavedRetainerEnrollment) => void;
  onBackToPricing: () => void;
  onViewMyTrips: () => void;
}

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

const CONTACT_METHODS: PreferredContactMethod[] = ['Phone / Text', 'WhatsApp', 'Email'];

export function RetainerCheckoutPage({
  initialTierId,
  initialCadence,
  currency,
  exchangeRates = DEFAULT_CAD_RATES,
  soundEnabled,
  onCompleteEnrollment,
  onBackToPricing,
  onViewMyTrips,
}: RetainerCheckoutPageProps) {
  const [tierId, setTierId] = useState<RetainerTierId>(initialTierId);
  const [cadence, setCadence] = useState<BillingCadence>(initialCadence);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [preferredContact, setPreferredContact] = useState<PreferredContactMethod>('Phone / Text');
  const [travelGoals, setTravelGoals] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<SavedRetainerEnrollment | null>(null);

  const selectedTier = getRetainerTierById(tierId);
  const priceCad = getRetainerPriceCad(selectedTier, cadence);
  const monthlyEquivalentCad =
    cadence === 'annual' ? Math.round(selectedTier.annualCad / 12) : selectedTier.monthlyCad;

  const requiresEmail = preferredContact === 'Email';
  const requiresPhone = preferredContact === 'Phone / Text' || preferredContact === 'WhatsApp';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanName = customerName.trim();
    const cleanEmail = customerEmail.trim();
    const cleanPhone = customerPhone.trim();

    if (!cleanName) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (requiresPhone && !cleanPhone) {
      setErrorMsg(
        preferredContact === 'WhatsApp'
          ? 'Please enter your WhatsApp number so we can reach you.'
          : 'Please enter your phone number so we can call or text you.'
      );
      return;
    }
    if (requiresPhone && cleanPhone.replace(/\D/g, '').length < 7) {
      setErrorMsg('Please enter a valid phone number.');
      return;
    }
    if (requiresEmail && (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
      setErrorMsg('Please enter a valid email address so we can send confirmation details.');
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address or leave it blank.');
      return;
    }

    setSubmitting(true);
    try {
      const { referenceCode, enrollmentId } = await submitRetainerEnrollment({
        tierId: selectedTier.id,
        tierName: selectedTier.name,
        billingCadence: cadence,
        currency,
        priceCad,
        customerName: cleanName,
        customerEmail: cleanEmail,
        customerPhone: customerPhone.trim(),
        preferredContact,
        travelGoals: travelGoals.trim(),
      });

      const saved: SavedRetainerEnrollment = {
        id: enrollmentId,
        referenceCode,
        tierId: selectedTier.id,
        tierName: selectedTier.name,
        billingCadence: cadence,
        currency,
        priceCad,
        customerName: cleanName,
        customerEmail: cleanEmail,
        customerPhone: customerPhone.trim(),
        preferredContact,
        travelGoals: travelGoals.trim(),
        status: 'Pending Payment',
        submittedAt: new Date().toISOString(),
      };

      playPassportStamp(soundEnabled);
      setConfirmed(saved);
      onCompleteEnrollment(saved);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save your retainer checkout right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmed) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-3xl mx-auto px-4 sm:px-8 pt-10 pb-16 sm:pt-14"
      >
        <div className="bg-white border border-[#E4DFD5] rounded-2xl shadow-sm overflow-hidden">
          <div className="px-6 sm:px-8 py-5 bg-[#EFF6FF] border-b border-dashed border-[#BFDBFE] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#1E3A8A]">
                Retainer Selection Reserved
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-medium text-[#18181B] mt-1">
                {confirmed.tierName}
              </h1>
            </div>
            <div className="font-mono-tabular text-xs font-semibold text-[#1E3A8A]">
              Ref · {confirmed.referenceCode}
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              Thank you, <span className="font-medium text-[#18181B]">{confirmed.customerName}</span>.
              Your concierge retainer request has been recorded and added to your{' '}
              <span className="font-medium text-[#18181B]">My Trips</span> hub. We&apos;ll follow up
              via {confirmed.preferredContact.toLowerCase()} at{' '}
              <span className="font-medium text-[#18181B]">
                {confirmed.preferredContact === 'Email'
                  ? confirmed.customerEmail
                  : confirmed.customerPhone || confirmed.customerEmail}
              </span>{' '}
              to finalize onboarding and send payment instructions.
            </p>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-y border-[#EFECE4] text-sm">
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-stone-500">Selected Tier</dt>
                <dd className="font-medium text-[#18181B] mt-0.5">{confirmed.tierName}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-stone-500">Billing Cycle</dt>
                <dd className="font-medium text-[#18181B] mt-0.5">
                  {confirmed.billingCadence === 'annual' ? 'Annual (2 months free)' : 'Monthly'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-stone-500">
                  Amount Due Upon Confirmation
                </dt>
                <dd className="font-mono-tabular font-semibold text-[#1E3A8A] mt-0.5">
                  {formatPrice(confirmed.priceCad, currency, exchangeRates)}
                  {confirmed.billingCadence === 'annual' ? ' / year' : ' / month'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-stone-500">Status</dt>
                <dd className="font-medium text-[#18181B] mt-0.5">Pending Payment</dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onViewMyTrips}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
              >
                View in My Trips
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onBackToPricing}
                className="px-4 py-2.5 text-sm font-medium text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#D6CFC2] rounded-lg transition-colors whitespace-nowrap"
              >
                Back to Pricing
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    );
  }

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
          onClick={onBackToPricing}
          className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 hover:text-[#18181B] transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Pricing
        </button>
      </div>

      <div className="max-w-3xl mb-8">
        <div className="text-xs font-medium text-stone-500">
          HKK Concierge Travel · Retainer Checkout · Displayed in {currency}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#18181B] mt-2 leading-tight text-balance">
          Confirm your concierge retainer selection
        </h1>
        <p className="text-sm sm:text-base text-stone-600 mt-2.5 leading-relaxed">
          Enter your contact details below to lock in your tier. No card is charged on this page—we
          confirm fit first and send an invoice directly.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Enrollment Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6"
        >
          <div>
            <div className="text-xs font-medium text-stone-500 mb-2.5">1. Retainer Tier</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {RETAINER_TIERS.map((tier) => {
                const active = tier.id === tierId;
                const unitPrice =
                  cadence === 'annual' ? Math.round(tier.annualCad / 12) : tier.monthlyCad;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => {
                      playSoftClick(soundEnabled);
                      setTierId(tier.id);
                    }}
                    className={`text-left p-3.5 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[#EFF6FF] border-[#1E3A8A] text-[#18181B]'
                        : 'bg-[#F7F5F0]/70 border-[#E4DFD5] text-stone-700 hover:border-stone-400'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#18181B]">{tier.name}</div>
                    <div className="font-mono-tabular text-xs font-medium text-[#1E3A8A] mt-1">
                      {formatPrice(unitPrice, currency, exchangeRates)}/mo
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-stone-500 mb-2.5">2. Billing Cycle</div>
            <div className="inline-flex items-center gap-1 p-1 bg-[#F7F5F0] border border-[#E4DFD5] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  playSoftClick(soundEnabled);
                  setCadence('annual');
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  cadence === 'annual'
                    ? 'bg-white text-[#1E3A8A] shadow-sm'
                    : 'text-stone-600 hover:text-[#18181B]'
                }`}
              >
                Annual (2 months free)
              </button>
              <button
                type="button"
                onClick={() => {
                  playSoftClick(soundEnabled);
                  setCadence('monthly');
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  cadence === 'monthly'
                    ? 'bg-white text-[#1E3A8A] shadow-sm'
                    : 'text-stone-600 hover:text-[#18181B]'
                }`}
              >
                Monthly
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-[#EFECE4] space-y-4">
            <div className="text-xs font-medium text-stone-500">3. Member Contact Details</div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="retainer-name"
                  className="block text-xs font-medium text-stone-700 mb-1"
                >
                  Full Name *
                </label>
                <input
                  id="retainer-name"
                  type="text"
                  required
                  maxLength={100}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Alex Chen"
                  className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="retainer-contact-method"
                  className="block text-xs font-medium text-stone-700 mb-1"
                >
                  Preferred Contact Method
                </label>
                <select
                  id="retainer-contact-method"
                  value={preferredContact}
                  onChange={(e) => {
                    setPreferredContact(e.target.value as PreferredContactMethod);
                    setErrorMsg(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                >
                  {CONTACT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {requiresEmail ? (
                <>
                  <div>
                    <label
                      htmlFor="retainer-email"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      Email Address *
                    </label>
                    <input
                      id="retainer-email"
                      type="email"
                      required
                      maxLength={160}
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="alex@example.com"
                      className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="retainer-phone"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      Phone / WhatsApp (Optional)
                    </label>
                    <input
                      id="retainer-phone"
                      type="tel"
                      maxLength={60}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="+1 (555) 123-4567"
                      className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="retainer-phone"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      {preferredContact === 'WhatsApp' ? 'WhatsApp Number *' : 'Phone Number *'}
                    </label>
                    <input
                      id="retainer-phone"
                      type="tel"
                      required
                      maxLength={60}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="+1 (555) 123-4567"
                      className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="retainer-email"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      Email Address (Optional)
                    </label>
                    <input
                      id="retainer-email"
                      type="email"
                      maxLength={160}
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="alex@example.com"
                      className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                    />
                  </div>
                </>
              )}
            </div>

            <div>
              <label
                htmlFor="retainer-goals"
                className="block text-xs font-medium text-stone-700 mb-1"
              >
                Upcoming trips or travel goals (Optional)
              </label>
              <textarea
                id="retainer-goals"
                rows={3}
                maxLength={1200}
                value={travelGoals}
                onChange={(e) => setTravelGoals(e.target.value)}
                placeholder="e.g., Planning 2 trips next year—Kyushu in autumn and a week in Portugal."
                className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="px-4 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Reserving Tier...
              </>
            ) : (
              <>
                Confirm {selectedTier.name} Checkout
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <p className="text-[11px] text-stone-500 text-center">
            No credit card required today. We follow up with your onboarding invoice after
            confirming your tier selection.
          </p>
        </form>

        {/* Right: Order Summary Ticket */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 bg-white border border-[#E4DFD5] rounded-2xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 bg-[#F7F5F0] border-b border-dashed border-[#D6CFC2] flex items-center justify-between gap-3">
            <div>
              <div className="font-mono-tabular text-[11px] uppercase tracking-[0.14em] text-stone-500">
                Membership Summary
              </div>
              <div className="font-display text-xl font-medium text-[#18181B] mt-0.5">
                {selectedTier.index}. {selectedTier.name}
              </div>
            </div>
            <ShieldCheck className="w-5 h-5 text-[#1E3A8A] shrink-0" aria-hidden="true" />
          </div>

          <div className="p-6 space-y-5">
            <ul className="space-y-2.5 text-sm text-[#18181B]">
              {selectedTier.features.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-snug">{feat}</span>
                </li>
              ))}
            </ul>

            <dl className="pt-5 border-t border-dashed border-[#D6CFC2] space-y-2 text-sm">
              <div className="flex items-center justify-between text-stone-600">
                <dt>Billing cycle</dt>
                <dd className="font-medium text-[#18181B]">
                  {cadence === 'annual' ? 'Annual' : 'Monthly'}
                </dd>
              </div>
              <div className="flex items-center justify-between text-stone-600">
                <dt>Effective monthly rate</dt>
                <dd className="font-mono-tabular font-medium text-[#18181B]">
                  {formatPrice(monthlyEquivalentCad, currency, exchangeRates)} / mo
                </dd>
              </div>
              {cadence === 'annual' && (
                <div className="flex items-center justify-between text-stone-600">
                  <dt>Annual savings (2 months free)</dt>
                  <dd className="font-mono-tabular font-medium text-[#0F766E]">
                    −{formatPrice(selectedTier.monthlyCad * 2, currency, exchangeRates)}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between pt-3 border-t border-[#EFECE4]">
                <dt className="font-medium text-[#18181B]">
                  Total ({cadence === 'annual' ? 'per year' : 'per month'})
                </dt>
                <dd className="font-mono-tabular text-2xl font-semibold text-[#1E3A8A]">
                  {formatPrice(priceCad, currency, exchangeRates)}
                </dd>
              </div>
            </dl>

            <div className="p-3.5 rounded-xl bg-[#F7F5F0] border border-[#E4DFD5] text-xs text-stone-600 leading-relaxed">
              Includes zero booking markups, rollover protection for unused itinerary credits, and
              flexible pause/switch options after your initial 3-month term. Your tier selection
              will appear immediately inside <span className="font-medium text-[#18181B]">My Trips</span>.
            </div>
          </div>
        </aside>
      </div>
    </motion.div>
  );
}
