import { Check, Copy, Download, Plane } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import {
  BUDGET_TIERS,
  calculateNightCount,
  deriveAirportCode,
  formatShortDate,
  joinTripleNotes,
  type TravelFormState,
} from '../data/travelForm';

import {
  DEFAULT_CAD_RATES,
  formatTierDisplay,
  type CurrencyCode,
} from '../utils/currency';

interface BoardingPassPreviewProps {
  form: TravelFormState;
  progressRatio: number;
  submittedRef: string | null;
  currency?: CurrencyCode;
  exchangeRates?: Record<CurrencyCode, number>;
}

export function BoardingPassPreview({
  form,
  progressRatio,
  submittedRef,
  currency = 'CAD',
  exchangeRates = DEFAULT_CAD_RATES,
}: BoardingPassPreviewProps) {
  const [copied, setCopied] = useState(false);

  const destCode = deriveAirportCode(form.destination);
  const nights = calculateNightCount(form.landDate, form.returnDate);
  const budgetObj = BUDGET_TIERS.find((b) => b.value === form.budget);
  const formattedBudget = budgetObj
    ? formatTierDisplay(budgetObj.value, currency, exchangeRates)
    : null;

  const timelineText = (() => {
    if (form.flightBooked === 'Yes') {
      if (form.landDate && form.returnDate) {
        const nightLabel =
          nights !== null
            ? ` (${nights === 0 ? '1 day' : `${nights} ${nights === 1 ? 'night' : 'nights'}`})`
            : '';
        return `${formatShortDate(form.landDate)} – ${formatShortDate(form.returnDate)}${nightLabel}`;
      }
      if (form.landDate) return `Arriving ${formatShortDate(form.landDate)}`;
      return 'Awaiting flight dates';
    }
    if (form.flightBooked === 'No') {
      if (form.travelMonth && form.duration) {
        return `${form.travelMonth} · ${form.duration}`;
      }
      if (form.travelMonth) return form.travelMonth;
      if (form.duration) return form.duration;
      return 'Flexible dates';
    }
    return 'Not selected yet';
  })();

  const experienceText = (() => {
    if (form.flightBooked === 'No') return 'Exploratory Itinerary';
    if (form.flightBooked === 'Yes') {
      if (form.firstTime === 'Yes') return 'First-Time Discovery';
      if (form.firstTime === 'No') return 'Returning Explorer';
      return 'Flight Confirmed';
    }
    return 'Pending';
  })();

  const hasFlightStamp = form.flightBooked !== '';
  const hasDestStamp = form.destination.trim().length >= 2;
  const hasDetailStamp =
    (form.flightBooked === 'No' && Boolean(form.travelMonth && form.duration)) ||
    (form.flightBooked === 'Yes' && Boolean(form.firstTime));
  const hasBudgetStamp = Boolean(form.budget);

  const planeAngle = -24 + progressRatio * 48;
  const planeX = 16 + progressRatio * 188;
  const arcY = 34 - Math.sin(progressRatio * Math.PI) * 24;

  const buildSummaryText = () => {
    const lines = [
      'HKK CONCIERGE TRAVEL — TRIP BRIEF',
      submittedRef ? `Reference: ${submittedRef}` : null,
      form.selectedPlan?.trim() ? `Selected Tier: ${form.selectedPlan.trim()}` : null,
      form.travelerName?.trim() ? `Traveler: ${form.travelerName.trim()}` : null,
      form.travelerContact?.trim() ? `Best Contact: ${form.travelerContact.trim()}` : null,
      `Flight Booked: ${form.flightBooked || 'Pending'}`,
      form.flightBooked === 'Yes' && form.flightNumber.trim()
        ? `Flight Number: ${form.flightNumber.trim().toUpperCase()}`
        : null,
      `Destination: ${form.destination || 'Pending'} (${destCode})`,
      `Timeline: ${timelineText}`,
      `Hotel Budget / Night (${currency}): ${
        budgetObj && formattedBudget ? `${formattedBudget} (${budgetObj.tierName})` : 'Pending'
      }`,
    ];

    if (form.flightBooked === 'Yes') {
      lines.push(`First Time Visiting: ${form.firstTime || 'Pending'}`);
      if (form.firstTime === 'Yes') {
        const excited = joinTripleNotes(form.excitedFor);
        if (excited) lines.push(`Excited For:\n${excited}`);
      } else if (form.firstTime === 'No') {
        const highlights = joinTripleNotes(form.highlights);
        if (highlights) lines.push(`Last Trip Highlights:\n${highlights}`);
        if (form.missed.trim()) lines.push(`Missed Last Time:\n${form.missed.trim()}`);
      }
    }

    if (form.additionalInfo?.trim()) {
      lines.push(`Additional Info / Concerns:\n${form.additionalInfo.trim()}`);
    }

    return lines.filter(Boolean).join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildSummaryText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission failures
    }
  };

  const handleDownload = () => {
    const blob = new Blob([buildSummaryText()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${submittedRef || 'HKK-Travel-Brief'}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      id="your-pass"
      aria-label="Live Boarding Pass Preview"
      className="bg-white border border-[#E4DFD5] rounded-2xl shadow-sm overflow-hidden"
    >
      {/* Top Header Strip */}
      <div className="px-6 py-4 bg-[#18181B] text-white flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-[0.16em] text-stone-400 font-medium">
            HKK Concierge Travel · Boarding Pass
          </div>
          <div className="text-sm font-medium text-white truncate mt-0.5">
            {submittedRef ? `Issued · ${submittedRef}` : experienceText}
          </div>
        </div>
        <div className="font-mono-tabular text-xs text-stone-300 shrink-0">
          {Math.round(progressRatio * 100)}% Ready
        </div>
      </div>

      {/* Flight Route Arc */}
      <div className="px-6 pt-6 pb-5 border-b border-dashed border-[#D6CFC2] relative">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-stone-500">Origin</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#18181B] tracking-tight mt-0.5">
              HOME
            </div>
            <div className="text-xs text-stone-500 mt-0.5">Departure City</div>
          </div>

          <div className="flex-1 px-2 pb-2">
            <svg
              viewBox="0 0 220 48"
              className="w-full h-12 overflow-visible"
              aria-hidden="true"
            >
              <path
                d="M 16 34 Q 110 -8 204 34"
                fill="none"
                stroke="#E4DFD5"
                strokeWidth="1.75"
                strokeDasharray="4 4"
              />
              <path
                d="M 16 34 Q 110 -8 204 34"
                fill="none"
                stroke="#1E3A8A"
                strokeWidth="2"
                strokeDasharray="220"
                strokeDashoffset={220 - progressRatio * 220}
                className="transition-all duration-300 ease-out"
              />
              <g
                transform={`translate(${planeX}, ${arcY}) rotate(${planeAngle})`}
                className="transition-transform duration-300 ease-out"
              >
                <circle r="11" fill="#EFF6FF" stroke="#1E3A8A" strokeWidth="1.25" />
                <Plane className="text-[#1E3A8A]" x={-6} y={-6} width={12} height={12} />
              </g>
            </svg>
          </div>

          <div className="text-right min-w-0 max-w-[44%]">
            <div className="text-[11px] uppercase tracking-wider text-stone-500">Destination</div>
            <div
              className={`font-mono-tabular text-2xl sm:text-3xl font-semibold tracking-tight mt-0.5 ${
                form.destination.trim() ? 'text-[#1E3A8A]' : 'text-stone-300'
              }`}
            >
              {destCode}
            </div>
            <div className="text-xs text-stone-600 truncate mt-0.5">
              {form.destination.trim() || 'Where to next?'}
            </div>
          </div>
        </div>

        {/* Perforation Notches */}
        <div
          aria-hidden="true"
          className="absolute -left-3 -bottom-3 w-6 h-6 rounded-full bg-[#F7F5F0] border border-[#E4DFD5]"
        />
        <div
          aria-hidden="true"
          className="absolute -right-3 -bottom-3 w-6 h-6 rounded-full bg-[#F7F5F0] border border-[#E4DFD5]"
        />
      </div>

      {/* Key Itinerary Details */}
      <div className="p-6 space-y-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
          <div>
            <dt className="text-[11px] uppercase tracking-wider text-stone-500">Flight Status</dt>
            <dd className="font-medium text-[#18181B] mt-0.5">
              {form.flightBooked === 'Yes'
                ? form.flightNumber.trim()
                  ? `Booked · ${form.flightNumber.trim().toUpperCase()}`
                  : 'Booked'
                : form.flightBooked === 'No'
                  ? 'No, Exploratory Itinerary'
                  : '—'}
            </dd>
          </div>

          <div>
            <dt className="text-[11px] uppercase tracking-wider text-stone-500">Hotel / Night</dt>
            <dd className="font-mono-tabular font-medium text-[#18181B] mt-0.5">
              {formattedBudget ?? '—'}
            </dd>
          </div>

          <div className="col-span-2">
            <dt className="text-[11px] uppercase tracking-wider text-stone-500">
              {form.flightBooked === 'Yes' ? 'Flight Window' : 'Preferred Window'}
            </dt>
            <dd className="font-mono-tabular font-medium text-[#18181B] mt-0.5">{timelineText}</dd>
          </div>

          {form.selectedPlan?.trim() && (
            <div className="col-span-2 pt-2 border-t border-[#EFECE4]">
              <dt className="text-[11px] uppercase tracking-wider text-stone-500">
                Selected Pricing Tier
              </dt>
              <dd className="font-semibold text-[#1E3A8A] mt-0.5">{form.selectedPlan.trim()}</dd>
            </div>
          )}
        </dl>

        {/* Live Notes Snippet if Entered */}
        {(joinTripleNotes(form.excitedFor) ||
          joinTripleNotes(form.highlights) ||
          form.missed.trim() ||
          (form.additionalInfo || '').trim()) && (
          <div className="pt-3 border-t border-[#EFECE4] space-y-2">
            <div className="text-[11px] uppercase tracking-wider text-stone-500">
              Concierge Notes
            </div>
            {form.flightBooked === 'Yes' && form.firstTime === 'Yes' && joinTripleNotes(form.excitedFor) && (
              <p className="text-xs text-stone-700 whitespace-pre-line leading-relaxed">
                {joinTripleNotes(form.excitedFor)}
              </p>
            )}
            {form.flightBooked === 'Yes' && form.firstTime === 'No' && joinTripleNotes(form.highlights) && (
              <p className="text-xs text-stone-700 whitespace-pre-line leading-relaxed">
                {joinTripleNotes(form.highlights)}
              </p>
            )}
            {form.flightBooked === 'Yes' && form.firstTime === 'No' && form.missed.trim() && (
              <p className="text-xs text-stone-600 italic leading-relaxed">
                Next up: {form.missed.trim()}
              </p>
            )}
            {(form.additionalInfo || '').trim() && (
              <p className="text-xs text-stone-700 whitespace-pre-line leading-relaxed">
                <span className="font-semibold text-[#18181B]">Additional info: </span>
                {form.additionalInfo?.trim()}
              </p>
            )}
          </div>
        )}

        {/* Passport Ink Stamps */}
        <div className="pt-4 border-t border-[#EFECE4]">
          <div className="text-[11px] uppercase tracking-wider text-stone-500 mb-3">
            Passport Stamps
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <StampSeal
              active={hasFlightStamp}
              title={form.flightBooked === 'No' ? 'OPEN HORIZON' : 'FLIGHT LOGGED'}
              subtitle="STEP 01"
              tone="cobalt"
              tilt="-2deg"
            />
            <StampSeal
              active={hasDestStamp}
              title={hasDestStamp ? `BOUND FOR ${destCode}` : 'DESTINATION'}
              subtitle="STEP 02"
              tone="cobalt"
              tilt="2deg"
            />
            <StampSeal
              active={hasDetailStamp}
              title={
                form.flightBooked === 'No'
                  ? form.travelMonth.slice(0, 3).toUpperCase() || 'TIMELINE'
                  : form.firstTime === 'No'
                    ? 'WELCOME BACK'
                    : form.firstTime === 'Yes'
                      ? 'FIRST VOYAGE'
                      : 'TRIP MODE'
              }
              subtitle="STEP 03"
              tone="cobalt"
              tilt="1.5deg"
            />
            <StampSeal
              active={Boolean(submittedRef) || hasBudgetStamp}
              title={
                submittedRef
                  ? 'HKK ISSUED'
                  : formattedBudget
                    ? formattedBudget
                    : 'HOTEL TIER'
              }
              subtitle={submittedRef ? 'DISPATCHED' : 'STEP 04'}
              tone={submittedRef ? 'crimson' : 'cobalt'}
              tilt="-1.5deg"
            />
          </div>
        </div>

        {/* Utility Actions */}
        {(hasDestStamp || submittedRef) && (
          <div className="pt-3 border-t border-[#EFECE4] flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg transition-colors whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied Brief' : 'Copy Trip Brief'}
            </button>
            {submittedRef && (
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download Brief
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

function StampSeal({
  active,
  title,
  subtitle,
  tone,
  tilt,
}: {
  active: boolean;
  title: string;
  subtitle: string;
  tone: 'cobalt' | 'crimson';
  tilt: string;
}) {
  const activeBorder =
    tone === 'crimson'
      ? 'border-[#B91C1C]/80 text-[#B91C1C] bg-[#FEF2F2]/60'
      : 'border-[#1E3A8A]/70 text-[#1E3A8A] bg-[#EFF6FF]/60';

  return (
    <motion.div
      initial={false}
      animate={
        active
          ? { scale: 1, opacity: 1 }
          : { scale: 0.98, opacity: 0.55 }
      }
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      style={{ transform: active ? `rotate(${tilt})` : 'none' }}
      className={`px-3 py-2 rounded-lg border-2 border-dashed transition-colors ${
        active ? activeBorder : 'border-stone-200 text-stone-400 bg-stone-50/60'
      }`}
    >
      <div className="font-mono-tabular text-[10px] tracking-widest uppercase opacity-80">
        {subtitle}
      </div>
      <div className="font-mono-tabular text-xs font-semibold tracking-wide truncate mt-0.5">
        {title}
      </div>
    </motion.div>
  );
}
