import { Calculator, Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { SubmittedRequest } from '../data/requestHistory';
import { BUDGET_TIERS, calculateNightCount } from '../data/travelForm';
import {
  DEFAULT_CAD_RATES,
  formatCurrencyFromCad,
  formatCurrencyValue,
  formatRawBudgetValue,
  formatTierDisplay,
  roundNiceCurrencyAmount,
  type CurrencyCode,
} from '../utils/currency';
import { playSoftClick } from '../utils/sound';

interface TripCostCalculatorProps {
  requests: SubmittedRequest[];
  soundEnabled: boolean;
  currency?: CurrencyCode;
  exchangeRates?: Record<CurrencyCode, number>;
}

const DURATION_DEFAULT_NIGHTS: Record<string, number> = {
  '0-6 days': 4,
  '7-14 days': 10,
  '15-21 days': 18,
  '22-28 days': 25,
  '29+ days': 30,
};

const TIER_BOUNDS: Record<string, { min: number; max: number | null }> = {
  '100-150': { min: 100, max: 150 },
  '151-200': { min: 151, max: 200 },
  '201-250': { min: 201, max: 250 },
  '251-300': { min: 251, max: 300 },
  '300-400': { min: 300, max: 400 },
  '400-500': { min: 400, max: 500 },
  '500+': { min: 500, max: null },
};

function inferNightsFromRequest(req: SubmittedRequest): number {
  if (req.form.flightBooked === 'Yes') {
    const calculated = calculateNightCount(req.form.landDate, req.form.returnDate);
    if (calculated !== null && calculated > 0) return calculated;
  }
  return DURATION_DEFAULT_NIGHTS[req.form.duration] ?? 7;
}

export function TripCostCalculator({
  requests,
  soundEnabled,
  currency = 'CAD',
  exchangeRates = DEFAULT_CAD_RATES,
}: TripCostCalculatorProps) {
  const [selectedTripId, setSelectedTripId] = useState<string>(requests[0]?.id ?? '');
  const [budgetTier, setBudgetTier] = useState<string>(requests[0]?.form.budget || '251-300');
  const [nights, setNights] = useState<number>(
    requests[0] ? inferNightsFromRequest(requests[0]) : 7
  );
  const [rooms, setRooms] = useState<number>(1);
  const [travelers, setTravelers] = useState<number>(2);
  const [dailyExtrasPerPerson, setDailyExtrasPerPerson] = useState<number>(0);

  // Sync automatically when saved trips list changes or selected trip is updated
  useEffect(() => {
    if (requests.length === 0) {
      setSelectedTripId('');
      return;
    }
    const match = requests.find((r) => r.id === selectedTripId) ?? requests[0];
    if (match) {
      setSelectedTripId(match.id);
      if (match.form.budget) setBudgetTier(match.form.budget);
      setNights(inferNightsFromRequest(match));
    }
  }, [requests, selectedTripId]);

  const handleSelectTrip = (id: string) => {
    playSoftClick(soundEnabled);
    setSelectedTripId(id);
    const trip = requests.find((r) => r.id === id);
    if (trip) {
      if (trip.form.budget) setBudgetTier(trip.form.budget);
      setNights(inferNightsFromRequest(trip));
    }
  };

  const bounds = TIER_BOUNDS[budgetTier] ?? { min: 251, max: 300 };
  const tierMeta = BUDGET_TIERS.find((t) => t.value === budgetTier);

  const estimate = useMemo(() => {
    const safeNights = Math.max(1, Math.min(90, nights || 1));
    const safeRooms = Math.max(1, Math.min(10, rooms || 1));
    const safeTravelers = Math.max(1, Math.min(12, travelers || 1));
    const safeExtras = Math.max(0, dailyExtrasPerPerson || 0);

    const hotelMin = bounds.min * safeNights * safeRooms;
    const hotelMax = bounds.max !== null ? bounds.max * safeNights * safeRooms : null;
    const extrasTotal = safeExtras * safeNights * safeTravelers;

    const totalMin = hotelMin + extrasTotal;
    const totalMax = hotelMax !== null ? hotelMax + extrasTotal : null;
    const midpoint = totalMax !== null ? Math.round((totalMin + totalMax) / 2) : totalMin;

    return {
      safeNights,
      safeRooms,
      safeTravelers,
      hotelMin,
      hotelMax,
      extrasTotal,
      totalMin,
      totalMax,
      midpoint,
      perPersonMid: Math.round(midpoint / safeTravelers),
    };
  }, [bounds, nights, rooms, travelers, dailyExtrasPerPerson]);

  return (
    <section
      aria-label="Trip Cost Estimator"
      className="mt-8 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#EFECE4]">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A8A]">
            <Calculator className="w-3.5 h-3.5" />
            <span>Trip Cost Estimator</span>
          </div>
          <h2 className="font-display text-2xl font-medium text-[#18181B] mt-1">
            Estimate stay &amp; trip budget
          </h2>
        </div>

        {requests.length > 0 && (
          <div className="sm:min-w-[260px]">
            <label htmlFor="calc-trip-select" className="sr-only">
              Load details from a saved trip
            </label>
            <select
              id="calc-trip-select"
              value={selectedTripId}
              onChange={(e) => handleSelectTrip(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium text-[#18181B] bg-[#F7F5F0] border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            >
              {requests.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.form.destination} ({r.referenceCode}) —{' '}
                  {formatRawBudgetValue(r.form.budget, currency, exchangeRates)}/night
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Controls */}
        <div className="lg:col-span-7 space-y-5">
          <div>
            <label
              htmlFor="calc-budget-tier"
              className="block text-xs font-medium text-stone-700 mb-1.5"
            >
              Hotel Budget Tier (per night, {currency})
            </label>
            <select
              id="calc-budget-tier"
              value={budgetTier}
              onChange={(e) => {
                playSoftClick(soundEnabled);
                setBudgetTier(e.target.value);
              }}
              className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
            >
              {BUDGET_TIERS.map((tier) => (
                <option key={tier.value} value={tier.value}>
                  {formatTierDisplay(tier.value, currency, exchangeRates)} / night — {tier.tierName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StepperInput
              id="calc-nights"
              label="Nights"
              value={nights}
              min={1}
              max={90}
              onChange={(val) => {
                playSoftClick(soundEnabled);
                setNights(val);
              }}
            />
            <StepperInput
              id="calc-rooms"
              label="Hotel Rooms"
              value={rooms}
              min={1}
              max={10}
              onChange={(val) => {
                playSoftClick(soundEnabled);
                setRooms(val);
              }}
            />
            <StepperInput
              id="calc-travelers"
              label="Travelers"
              value={travelers}
              min={1}
              max={12}
              onChange={(val) => {
                playSoftClick(soundEnabled);
                setTravelers(val);
              }}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-medium text-stone-700">
                Daily Dining, Transit &amp; Activities (per person)
              </span>
              <span className="font-mono-tabular text-xs font-semibold text-[#1E3A8A]">
                {formatCurrencyFromCad(dailyExtrasPerPerson, currency, exchangeRates)} / day
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { label: 'Hotel Only', amount: 0 },
                {
                  label: `Casual (${formatCurrencyValue(
                    roundNiceCurrencyAmount(75, currency, exchangeRates),
                    currency
                  )})`,
                  amount: 75,
                },
                {
                  label: `Balanced (${formatCurrencyValue(
                    roundNiceCurrencyAmount(150, currency, exchangeRates),
                    currency
                  )})`,
                  amount: 150,
                },
                {
                  label: `Fine Dining (${formatCurrencyValue(
                    roundNiceCurrencyAmount(275, currency, exchangeRates),
                    currency
                  )})`,
                  amount: 275,
                },
              ].map((preset) => {
                const active = dailyExtrasPerPerson === preset.amount;
                return (
                  <button
                    key={preset.amount}
                    type="button"
                    onClick={() => {
                      playSoftClick(soundEnabled);
                      setDailyExtrasPerPerson(preset.amount);
                    }}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'border-[#1E3A8A] bg-[#EFF6FF] text-[#1E3A8A]'
                        : 'border-[#E4DFD5] bg-[#F7F5F0]/70 text-stone-700 hover:border-stone-400'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Estimate Output */}
        <div className="lg:col-span-5 bg-[#F7F5F0] border border-[#E4DFD5] rounded-xl p-5 sm:p-6">
          <div className="text-xs font-medium text-stone-500">
            Estimated Total ({currency}) · {estimate.safeNights}{' '}
            {estimate.safeNights === 1 ? 'night' : 'nights'} · {estimate.safeRooms}{' '}
            {estimate.safeRooms === 1 ? 'room' : 'rooms'}
          </div>

          <div className="font-mono-tabular text-3xl sm:text-4xl font-semibold text-[#1E3A8A] mt-2">
            {estimate.totalMax !== null
              ? `${formatCurrencyFromCad(
                  estimate.totalMin,
                  currency,
                  exchangeRates
                )} – ${formatCurrencyFromCad(estimate.totalMax, currency, exchangeRates)}`
              : `${formatCurrencyFromCad(estimate.totalMin, currency, exchangeRates)}+`}
          </div>

          <div className="text-xs text-stone-600 mt-1.5">
            {tierMeta ? `${tierMeta.tierName} tier` : 'Custom tier'} · Approx.{' '}
            <span className="font-mono-tabular font-semibold text-[#18181B]">
              {formatCurrencyFromCad(estimate.perPersonMid, currency, exchangeRates)}
              {estimate.totalMax === null ? '+' : ''}
            </span>{' '}
            per traveler
          </div>

          <dl className="mt-5 pt-4 border-t border-[#E4DFD5] space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-stone-600">Estimated Hotel Stay</dt>
              <dd className="font-mono-tabular font-medium text-[#18181B]">
                {estimate.hotelMax !== null
                  ? `${formatCurrencyFromCad(
                      estimate.hotelMin,
                      currency,
                      exchangeRates
                    )} – ${formatCurrencyFromCad(estimate.hotelMax, currency, exchangeRates)}`
                  : `${formatCurrencyFromCad(estimate.hotelMin, currency, exchangeRates)}+`}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-stone-600">
                Daily Extras ({estimate.safeTravelers}{' '}
                {estimate.safeTravelers === 1 ? 'person' : 'people'})
              </dt>
              <dd className="font-mono-tabular font-medium text-[#18181B]">
                {formatCurrencyFromCad(estimate.extrasTotal, currency, exchangeRates)}
              </dd>
            </div>
          </dl>

          <p className="text-[11px] text-stone-500 mt-4 leading-relaxed">
            Preliminary hotel &amp; ground estimate in {currency} excluding airfare and seasonal
            taxes.
          </p>
        </div>
      </div>
    </section>
  );
}

function StepperInput({
  id,
  label,
  value,
  min,
  max,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-stone-700 mb-1.5">
        {label}
      </label>
      <div className="flex items-center border border-[#D6CFC2] rounded-xl bg-[#F7F5F0]/60 overflow-hidden">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="px-3 py-2.5 text-stone-600 hover:text-[#18181B] hover:bg-[#EDE9E0] transition-colors"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (!Number.isNaN(parsed)) {
              onChange(Math.max(min, Math.min(max, Math.round(parsed))));
            }
          }}
          className="w-full text-center font-mono-tabular text-sm font-medium text-[#18181B] bg-transparent py-2 focus:outline-none"
        />
        <button
          type="button"
          aria-label={`Increase ${label}`}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="px-3 py-2.5 text-stone-600 hover:text-[#18181B] hover:bg-[#EDE9E0] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
