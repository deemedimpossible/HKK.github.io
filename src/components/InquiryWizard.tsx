import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Compass,
  Globe2,
  Hotel,
  Loader2,
  Plane,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AIRPORT_DIRECTORY,
  BUDGET_TIERS,
  calculateNightCount,
  DESTINATION_IDEAS,
  DURATIONS,
  EXCITED_PROMPTS,
  joinTripleNotes,
  lookupAirlineName,
  MONTHS,
  type AirportEntry,
  type TravelFormState,
  type YesNo,
} from '../data/travelForm';
import {
  DEFAULT_CAD_RATES,
  formatRawBudgetValue,
  formatTierDisplay,
  type CurrencyCode,
} from '../utils/currency';
import { playPassportStamp, playSoftClick } from '../utils/sound';
import { submitTravelInquiry } from '../utils/submitForm';

interface InquiryWizardProps {
  form: TravelFormState;
  step: number;
  soundEnabled: boolean;
  submittedRef: string | null;
  editingRequestId?: string | null;
  tierJustSelected?: boolean;
  currency?: CurrencyCode;
  exchangeRates?: Record<CurrencyCode, number>;
  onChangeForm: (updater: (prev: TravelFormState) => TravelFormState) => void;
  onStepChange: (nextStep: number) => void;
  onSubmitted: (referenceCode: string) => void;
  onViewRequests?: () => void;
  onOpenPricing?: () => void;
  onReset: () => void;
}

export function InquiryWizard({
  form,
  step,
  soundEnabled,
  submittedRef,
  editingRequestId,
  tierJustSelected = false,
  currency = 'CAD',
  exchangeRates = DEFAULT_CAD_RATES,
  onChangeForm,
  onStepChange,
  onSubmitted,
  onViewRequests,
  onOpenPricing,
  onReset,
}: InquiryWizardProps) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [airportDropdownOpen, setAirportDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const spinTimerRef = useRef<number | null>(null);
  const comboboxRef = useRef<HTMLDivElement | null>(null);

  const filteredAirports = useMemo(() => {
    const q = form.destination.trim().toLowerCase();
    if (!q) return AIRPORT_DIRECTORY.slice(0, 8);
    return AIRPORT_DIRECTORY.filter(
      (a) =>
        a.code.toLowerCase().includes(q) ||
        a.city.toLowerCase().includes(q) ||
        a.country.toLowerCase().includes(q) ||
        a.airport.toLowerCase().includes(q)
    ).slice(0, 8);
  }, [form.destination]);

  const detectedAirline = useMemo(
    () => lookupAirlineName(form.flightNumber),
    [form.flightNumber]
  );

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(event.target as Node)) {
        setAirportDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      if (spinTimerRef.current !== null) {
        window.clearInterval(spinTimerRef.current);
      }
    };
  }, []);

  const stepLabels =
    form.flightBooked === 'Yes'
      ? ['Flight Status', 'Flight Details', 'Area Experience', 'Notes & Hotel']
      : ['Flight Status', 'Destination', 'Timing & Length', 'Hotel Budget'];

  const nights = calculateNightCount(form.landDate, form.returnDate);
  const dateRangeInvalid =
    Boolean(form.landDate && form.returnDate) &&
    new Date(`${form.returnDate}T00:00:00`) < new Date(`${form.landDate}T00:00:00`);

  const hasTravelerContact = Boolean(
    form.travelerName?.trim() && form.travelerContact?.trim()
  );

  const canContinueStep = (targetStep: number): boolean => {
    if (targetStep === 1) {
      return form.flightBooked === 'Yes' || form.flightBooked === 'No';
    }
    if (form.flightBooked === 'No') {
      if (targetStep === 2) return form.destination.trim().length > 0;
      if (targetStep === 3) return Boolean(form.travelMonth && form.duration);
      if (targetStep === 4) return Boolean(form.budget) && hasTravelerContact;
    }
    if (form.flightBooked === 'Yes') {
      if (targetStep === 2) {
        return (
          form.destination.trim().length > 0 &&
          Boolean(form.landDate) &&
          Boolean(form.returnDate) &&
          !dateRangeInvalid
        );
      }
      if (targetStep === 3) return form.firstTime === 'Yes' || form.firstTime === 'No';
      if (targetStep === 4) return Boolean(form.budget) && hasTravelerContact;
    }
    return false;
  };

  const handleNext = () => {
    setErrorMsg(null);
    if (!canContinueStep(step)) {
      if (step === 2 && form.flightBooked === 'Yes' && dateRangeInvalid) {
        setErrorMsg('Your return flight date must be on or after your landing date.');
      } else {
        setErrorMsg('Please complete the required selection before continuing.');
      }
      return;
    }
    playSoftClick(soundEnabled);
    onStepChange(Math.min(4, step + 1));
  };

  const handleBack = () => {
    setErrorMsg(null);
    playSoftClick(soundEnabled);
    onStepChange(Math.max(1, step - 1));
  };

  const handleSelectFlight = (choice: YesNo) => {
    setErrorMsg(null);
    playSoftClick(soundEnabled);
    onChangeForm((prev) => ({
      ...prev,
      flightBooked: choice,
    }));
  };

  const handleSpinGlobe = () => {
    if (spinning) return;
    setErrorMsg(null);
    playSoftClick(soundEnabled);
    setSpinning(true);

    const currentDest = form.destination.trim().toLowerCase();
    const landingCandidates = DESTINATION_IDEAS.filter(
      (idea) => idea.city.toLowerCase() !== currentDest
    );
    const pool = landingCandidates.length > 0 ? landingCandidates : DESTINATION_IDEAS;
    const finalPick = pool[Math.floor(Math.random() * pool.length)];

    let ticks = 0;
    const maxTicks = 9;
    spinTimerRef.current = window.setInterval(() => {
      ticks++;
      if (ticks >= maxTicks) {
        onChangeForm((prev) => ({ ...prev, destination: finalPick.city }));
        if (spinTimerRef.current !== null) {
          window.clearInterval(spinTimerRef.current);
          spinTimerRef.current = null;
        }
        setSpinning(false);
        playSoftClick(soundEnabled);
        return;
      }
      const randomIdea =
        DESTINATION_IDEAS[Math.floor(Math.random() * DESTINATION_IDEAS.length)];
      onChangeForm((prev) => ({ ...prev, destination: randomIdea.city }));
    }, 55);
  };

  const handleAddExcitedSpark = (prompt: string) => {
    playSoftClick(soundEnabled);
    onChangeForm((prev) => {
      const next: [string, string, string] = [...prev.excitedFor] as [string, string, string];
      const existingIdx = next.findIndex((item) => item.trim() === prompt);
      if (existingIdx !== -1) {
        next[existingIdx] = '';
        return { ...prev, excitedFor: next };
      }
      const emptyIdx = next.findIndex((item) => item.trim() === '');
      if (emptyIdx !== -1) {
        next[emptyIdx] = prompt;
      } else {
        next[2] = prompt;
      }
      return { ...prev, excitedFor: next };
    });
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (!form.budget) {
      setErrorMsg('Please choose a nightly hotel budget before submitting.');
      return;
    }
    if (!form.travelerName?.trim()) {
      setErrorMsg('Please enter your name before submitting.');
      return;
    }
    if (!form.travelerContact?.trim()) {
      setErrorMsg('Please enter your best contact (email or phone) before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const payload =
        form.flightBooked === 'No'
          ? {
              flightBooked: 'No' as const,
              destination: form.destination.trim(),
              travelerName: (form.travelerName || '').trim(),
              travelerContact: (form.travelerContact || '').trim(),
              travelMonth: form.travelMonth,
              duration: form.duration,
              budget: form.budget,
              additionalInfo: (form.additionalInfo || '').trim(),
              selectedPlan: (form.selectedPlan || '').trim(),
            }
          : {
              flightBooked: 'Yes' as const,
              destination: form.destination.trim(),
              flightNumber: form.flightNumber.trim().toUpperCase(),
              travelerName: (form.travelerName || '').trim(),
              travelerContact: (form.travelerContact || '').trim(),
              landDate: form.landDate,
              returnDate: form.returnDate,
              firstTime: form.firstTime,
              budget: form.budget,
              highlights: form.firstTime === 'No' ? joinTripleNotes(form.highlights) : '',
              missed: form.firstTime === 'No' ? form.missed.trim() : '',
              excitedFor: form.firstTime === 'Yes' ? joinTripleNotes(form.excitedFor) : '',
              additionalInfo: (form.additionalInfo || '').trim(),
              selectedPlan: (form.selectedPlan || '').trim(),
            };

      const data = await submitTravelInquiry(payload);
      playPassportStamp(soundEnabled);
      onSubmitted(data.referenceCode);
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to submit your inquiry right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedRef) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="bg-white border border-[#E4DFD5] rounded-2xl p-8 sm:p-10 shadow-sm"
      >
        <div className="flex items-center gap-3 text-xs font-medium text-[#1E3A8A]">
          <Check className="w-4 h-4" />
          <span>Inquiry Dispatched</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{submittedRef}</span>
        </div>

        <h2 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#18181B] mt-3 text-balance">
          Your travel dossier is stamped and on its way.
        </h2>

        <p className="text-base text-stone-600 leading-relaxed mt-3 max-w-xl">
          Thank you for choosing HKK Concierge Travel. Your responses for{' '}
          <span className="font-semibold text-[#18181B]">{form.destination}</span> have been
          recorded directly in our concierge intake queue.
        </p>

        <div className="mt-6 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] px-5 py-4 space-y-2">
          {tierJustSelected && form.selectedPlan && (
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1E3A8A] pb-2 border-b border-[#BFDBFE]">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                Updated on your confirmation: <strong className="text-[#18181B]">{form.selectedPlan}</strong> — no payment required at this time.
              </span>
            </div>
          )}
          <p className="text-sm font-semibold text-[#1E3A8A]">
            We&apos;ll be in contact with you within 1 business day.
          </p>
          <p className="text-sm text-[#18181B] leading-relaxed">
            {form.selectedPlan
              ? 'Feel free to review or change your pricing tier anytime—regardless of whether you decide to use us for a consultation, we’ll still give you a call to discuss your trip.'
              : 'You’re welcome to explore and select a pricing tier below—and regardless of whether you decide to use us for a consultation, we’ll still give you a call to discuss your trip.'}
          </p>
          {onOpenPricing && (
            <button
              type="button"
              onClick={() => {
                playSoftClick(soundEnabled);
                onOpenPricing();
              }}
              className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#1E3A8A] hover:text-[#172554] underline underline-offset-4 transition-colors"
            >
              {form.selectedPlan ? 'Review or Change Pricing Tier' : 'Select a Pricing Tier'}
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        <div
          className={`mt-8 pt-6 border-t border-[#EFECE4] grid grid-cols-1 gap-6 text-sm ${
            form.selectedPlan ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
          }`}
        >
          {form.selectedPlan && (
            <div>
              <div className="text-xs text-stone-500">Selected Tier</div>
              <div className="font-semibold text-[#1E3A8A] mt-1">{form.selectedPlan}</div>
            </div>
          )}
          <div>
            <div className="text-xs text-stone-500">Branch Selected</div>
            <div className="font-medium text-[#18181B] mt-1">
              {form.flightBooked === 'Yes' ? 'Flight Booked' : 'No, Exploratory Itinerary'}
            </div>
          </div>
          <div>
            <div className="text-xs text-stone-500">Destination</div>
            <div className="font-medium text-[#18181B] mt-1">{form.destination}</div>
          </div>
          <div>
            <div className="text-xs text-stone-500">Hotel Budget</div>
            <div className="font-mono-tabular font-medium text-[#18181B] mt-1">
              {formatRawBudgetValue(form.budget, currency, exchangeRates)} / night
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              playSoftClick(soundEnabled);
              onReset();
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Plan Another Trip
          </button>
          {onViewRequests && (
            <button
              type="button"
              onClick={() => {
                playSoftClick(soundEnabled);
                onViewRequests();
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#D6CFC2] rounded-lg transition-colors whitespace-nowrap"
            >
              View in My Trips
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </motion.div>
    );
  }

  return (
    <div className="bg-white border border-[#E4DFD5] rounded-2xl shadow-sm">
      {/* Stepper Header */}
      <div className="px-6 sm:px-8 py-4 border-b border-[#EFECE4] flex flex-wrap items-center justify-between gap-4">
        <nav aria-label="Form progress" className="flex items-center gap-2 sm:gap-3 overflow-x-auto">
          {stepLabels.map((label, idx) => {
            const stepNum = idx + 1;
            const isActive = step === stepNum;
            const isDone = step > stepNum;
            return (
              <button
                key={label}
                type="button"
                disabled={stepNum > step}
                onClick={() => {
                  if (stepNum < step) {
                    setErrorMsg(null);
                    playSoftClick(soundEnabled);
                    onStepChange(stepNum);
                  }
                }}
                className={`inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'text-[#1E3A8A]'
                    : isDone
                      ? 'text-[#18181B] hover:text-[#1E3A8A] cursor-pointer'
                      : 'text-stone-400 cursor-default'
                }`}
              >
                <span
                  className={`font-mono-tabular w-5 h-5 rounded-full inline-flex items-center justify-center text-[11px] border ${
                    isActive
                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                      : isDone
                        ? 'bg-[#EFF6FF] text-[#1E3A8A] border-[#BFDBFE]'
                        : 'bg-stone-50 text-stone-400 border-stone-200'
                  }`}
                >
                  {isDone ? <Check className="w-3 h-3" /> : stepNum}
                </span>
                <span>{label}</span>
                {idx < stepLabels.length - 1 && (
                  <span aria-hidden="true" className="text-stone-300 ml-1">
                    /
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            playSoftClick(soundEnabled);
            onReset();
          }}
          className="text-xs font-medium text-stone-500 hover:text-[#18181B] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset
        </button>
      </div>

      {/* Main Step Viewport */}
      <div className="p-6 sm:p-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={step === 1 ? 'step-1' : `${step}-${form.flightBooked}-${form.firstTime}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* STEP 1: FLIGHT BOOKED? */}
            {step === 1 && (
              <div>
                <div className="text-xs font-medium text-stone-500">
                  01 · Starting Point · Required
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#18181B] mt-1.5 text-balance">
                  Do you have a flight booked?
                </h2>
                <p className="text-sm text-stone-600 mt-2 max-w-xl leading-relaxed">
                  Pick your current stage so we tailor your questions—whether your tickets are in
                  hand or you are starting from a blank map.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6 items-stretch">
                  <button
                    type="button"
                    aria-pressed={form.flightBooked === 'Yes'}
                    onClick={() => handleSelectFlight('Yes')}
                    className={`group w-full flex flex-col text-left rounded-xl border-2 overflow-hidden transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] ${
                      form.flightBooked === 'Yes'
                        ? 'border-[#1E3A8A] ring-4 ring-[#1E3A8A]/15 bg-[#EFF6FF] shadow-md -translate-y-0.5'
                        : form.flightBooked === 'No'
                          ? 'border-[#E4DFD5] bg-white opacity-60 hover:opacity-100 hover:border-stone-400'
                          : 'border-[#E4DFD5] hover:border-stone-400 bg-white'
                    }`}
                  >
                    <div
                      className={`w-full p-4 sm:p-5 border-b transition-colors duration-200 ${
                        form.flightBooked === 'Yes'
                          ? 'bg-[#DBEAFE]/70 border-[#93C5FD]'
                          : 'bg-[#F7F5F0] border-[#E4DFD5]'
                      }`}
                      aria-hidden="true"
                    >
                      <div
                        className={`w-full rounded-xl bg-white border px-5 py-5 transition-all duration-200 ${
                          form.flightBooked === 'Yes'
                            ? 'border-[#1E3A8A]/45 shadow-sm'
                            : 'border-[#E4DFD5] shadow-[0_1px_2px_rgba(24,24,27,0.04)] group-hover:-translate-y-0.5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 w-full">
                          <span className="font-mono-tabular text-xl sm:text-2xl font-semibold text-[#18181B] tracking-tight shrink-0">
                            HOME
                          </span>

                          <div className="flex-1 min-w-[44px] relative flex items-center justify-center h-9">
                            <div
                              className={`absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 transition-colors duration-200 ${
                                form.flightBooked === 'Yes'
                                  ? 'border-[#1E3A8A]'
                                  : 'border-[#1E3A8A]/30'
                              }`}
                            />
                            <div
                              className={`relative z-10 w-9 h-9 rounded-full border flex items-center justify-center transition-colors duration-200 ${
                                form.flightBooked === 'Yes'
                                  ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-sm'
                                  : 'bg-[#EFF6FF] border-[#1E3A8A]/60 text-[#1E3A8A]'
                              }`}
                            >
                              <Plane className="w-4 h-4" />
                            </div>
                          </div>

                          <span
                            className={`font-mono-tabular text-xl sm:text-2xl font-semibold tracking-tight shrink-0 transition-colors duration-200 ${
                              form.flightBooked === 'Yes' ? 'text-[#1E3A8A]' : 'text-stone-600'
                            }`}
                          >
                            DEST
                          </span>
                        </div>

                        <div className="mt-4 pt-3.5 border-t border-dashed border-[#D6CFC2] flex items-center justify-center">
                          <span
                            className={`inline-block px-3 py-1 rounded border-2 font-mono-tabular text-xs font-semibold tracking-wider uppercase -rotate-1 transition-colors duration-200 ${
                              form.flightBooked === 'Yes'
                                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                                : 'border-dashed border-[#1E3A8A]/60 bg-[#EFF6FF]/70 text-[#1E3A8A]'
                            }`}
                          >
                            {form.flightBooked === 'Yes' ? 'Selected · Flight Logged' : 'Flight Logged'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="w-full p-5 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-lg font-semibold transition-colors duration-200 ${
                            form.flightBooked === 'Yes' ? 'text-[#1E3A8A]' : 'text-[#18181B]'
                          }`}
                        >
                          Yes, flight is booked
                        </span>
                        <span
                          className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors duration-200 ${
                            form.flightBooked === 'Yes'
                              ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-sm'
                              : 'border-stone-300 bg-white'
                          }`}
                        >
                          {form.flightBooked === 'Yes' && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                        </span>
                      </div>
                      <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">
                        Share your landing dates and whether this is your first visit or a return
                        trip.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-pressed={form.flightBooked === 'No'}
                    onClick={() => handleSelectFlight('No')}
                    className={`group w-full flex flex-col text-left rounded-xl border-2 overflow-hidden transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] ${
                      form.flightBooked === 'No'
                        ? 'border-[#1E3A8A] ring-4 ring-[#1E3A8A]/15 bg-[#EFF6FF] shadow-md -translate-y-0.5'
                        : form.flightBooked === 'Yes'
                          ? 'border-[#E4DFD5] bg-white opacity-60 hover:opacity-100 hover:border-stone-400'
                          : 'border-[#E4DFD5] hover:border-stone-400 bg-white'
                    }`}
                  >
                    <div
                      className={`w-full p-4 sm:p-5 border-b transition-colors duration-200 ${
                        form.flightBooked === 'No'
                          ? 'bg-[#DBEAFE]/70 border-[#93C5FD]'
                          : 'bg-[#F7F5F0] border-[#E4DFD5]'
                      }`}
                      aria-hidden="true"
                    >
                      <div
                        className={`w-full rounded-xl bg-white border px-5 py-5 transition-all duration-200 ${
                          form.flightBooked === 'No'
                            ? 'border-[#1E3A8A]/45 shadow-sm'
                            : 'border-[#E4DFD5] shadow-[0_1px_2px_rgba(24,24,27,0.04)] group-hover:-translate-y-0.5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 w-full">
                          <span
                            className={`font-mono-tabular text-xl sm:text-2xl font-semibold tracking-tight shrink-0 transition-colors duration-200 ${
                              form.flightBooked === 'No' ? 'text-[#18181B]' : 'text-stone-500'
                            }`}
                          >
                            PLAN
                          </span>

                          <div className="flex-1 min-w-[44px] relative flex items-center justify-center h-9">
                            <div
                              className={`absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 transition-colors duration-200 ${
                                form.flightBooked === 'No'
                                  ? 'border-[#1E3A8A]'
                                  : 'border-dashed border-[#D6CFC2]'
                              }`}
                            />
                            <div
                              className={`relative z-10 w-9 h-9 rounded-full border flex items-center justify-center transition-colors duration-200 ${
                                form.flightBooked === 'No'
                                  ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-sm'
                                  : 'bg-[#F7F5F0] border-stone-400 text-stone-600'
                              }`}
                            >
                              <Compass className="w-4 h-4" />
                            </div>
                          </div>

                          <span
                            className={`font-mono-tabular text-xl sm:text-2xl font-semibold tracking-tight shrink-0 transition-colors duration-200 ${
                              form.flightBooked === 'No' ? 'text-[#1E3A8A]' : 'text-stone-400'
                            }`}
                          >
                            TBD
                          </span>
                        </div>

                        <div className="mt-4 pt-3.5 border-t border-dashed border-[#D6CFC2] flex items-center justify-center">
                          <span
                            className={`inline-block px-3 py-1 rounded border-2 font-mono-tabular text-xs font-semibold tracking-wider uppercase rotate-1 transition-colors duration-200 ${
                              form.flightBooked === 'No'
                                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                                : 'border-dashed border-stone-400/80 bg-[#F7F5F0] text-stone-700'
                            }`}
                          >
                            {form.flightBooked === 'No' ? 'Selected · Open Horizon' : 'Open Horizon'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="w-full p-5 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-lg font-semibold transition-colors duration-200 ${
                            form.flightBooked === 'No' ? 'text-[#1E3A8A]' : 'text-[#18181B]'
                          }`}
                        >
                          No, Exploratory Itinerary
                        </span>
                        <span
                          className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors duration-200 ${
                            form.flightBooked === 'No'
                              ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-sm'
                              : 'border-stone-300 bg-white'
                          }`}
                        >
                          {form.flightBooked === 'No' && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                        </span>
                      </div>
                      <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">
                        Tell us where you want to go, your ideal month, trip length, and hotel tier.
                      </p>
                    </div>
                  </button>
                </div>

                {form.flightBooked && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16 }}
                    className="mt-4 px-4 py-2.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center gap-2 text-xs font-medium text-[#1E3A8A]"
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span>
                      {form.flightBooked === 'Yes'
                        ? 'Flight booked path selected — click Continue to enter your destination and flight dates.'
                        : 'No, Exploratory Itinerary selected — click Continue to share your destination, travel month, and trip length.'}
                    </span>
                  </motion.div>
                )}
              </div>
            )}

            {/* BRANCH NO · STEP 2: WHERE DO YOU WANT TO GO? */}
            {step === 2 && form.flightBooked === 'No' && (
              <div>
                <div className="text-xs font-medium text-stone-500">
                  02 · No, Exploratory Itinerary · Required
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#18181B] mt-1.5 text-balance">
                  Where do you want to go?
                </h2>
                <p className="text-sm text-stone-600 mt-2 max-w-xl leading-relaxed">
                  Enter a city, country, or region—or spin the globe below for curated inspiration.
                </p>

                <div className="mt-6 flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Globe2 className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={form.destination}
                      onChange={(e) => {
                        setErrorMsg(null);
                        onChangeForm((prev) => ({ ...prev, destination: e.target.value }));
                      }}
                      placeholder="e.g., Kyoto, Amalfi Coast, Oaxaca..."
                      aria-label="Where do you want to go?"
                      className="w-full pl-10 pr-4 py-3 text-base text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSpinGlobe}
                    disabled={spinning}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`} />
                    {spinning ? 'Spinning...' : 'Spin the Globe'}
                  </button>
                </div>

                <div className="mt-6">
                  <div className="text-xs font-medium text-stone-500 mb-3">
                    Or pick a starting point
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {DESTINATION_IDEAS.slice(0, 6).map((idea) => {
                      const active = form.destination.trim().toLowerCase() === idea.city.toLowerCase();
                      return (
                        <button
                          key={idea.code}
                          type="button"
                          onClick={() => {
                            setErrorMsg(null);
                            playSoftClick(soundEnabled);
                            onChangeForm((prev) => ({ ...prev, destination: idea.city }));
                          }}
                          className={`text-left p-3 rounded-xl border transition-colors ${
                            active
                              ? 'border-[#1E3A8A] bg-[#EFF6FF]/60 text-[#18181B]'
                              : 'border-[#E4DFD5] hover:border-stone-400 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-[#18181B] truncate">
                              {idea.city}
                            </span>
                            <span className="font-mono-tabular text-[11px] font-semibold text-[#1E3A8A]">
                              {idea.code}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-500 mt-1">
                            {idea.region} · {idea.bestMonths}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* BRANCH NO · STEP 3: MONTH & DAYS */}
            {step === 3 && form.flightBooked === 'No' && (
              <div className="space-y-8">
                <div>
                  <div className="text-xs font-medium text-stone-500">
                    03 · Timing & Duration · Required
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#18181B] mt-1.5 text-balance">
                    What month are you looking to travel?
                  </h2>

                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 mt-5">
                    {MONTHS.map((m) => {
                      const selected = form.travelMonth === m.name;
                      return (
                        <button
                          key={m.name}
                          type="button"
                          onClick={() => {
                            setErrorMsg(null);
                            playSoftClick(soundEnabled);
                            onChangeForm((prev) => ({ ...prev, travelMonth: m.name }));
                          }}
                          className={`p-3 rounded-xl border text-left transition-colors ${
                            selected
                              ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                              : 'border-[#E4DFD5] bg-white hover:border-stone-400 text-[#18181B]'
                          }`}
                        >
                          <div className="font-mono-tabular text-xs font-semibold tracking-wider">
                            {m.short}
                          </div>
                          <div
                            className={`text-xs mt-0.5 ${
                              selected ? 'text-blue-100' : 'text-stone-500'
                            }`}
                          >
                            {m.season}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-6 border-t border-[#EFECE4]">
                  <h3 className="font-display text-xl sm:text-2xl font-medium text-[#18181B]">
                    How many days are you looking to spend on vacation?
                  </h3>
                  <p className="text-xs text-stone-500 mt-1">Approximately</p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 mt-4">
                    {DURATIONS.map((d) => {
                      const selected = form.duration === d.value;
                      return (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() => {
                            setErrorMsg(null);
                            playSoftClick(soundEnabled);
                            onChangeForm((prev) => ({ ...prev, duration: d.value }));
                          }}
                          className={`p-3.5 rounded-xl border text-left transition-colors ${
                            selected
                              ? 'border-[#1E3A8A] bg-[#EFF6FF]/70 ring-1 ring-[#1E3A8A]'
                              : 'border-[#E4DFD5] bg-white hover:border-stone-400'
                          }`}
                        >
                          <div className="font-mono-tabular text-sm font-semibold text-[#18181B]">
                            {d.label}
                          </div>
                          <div className="text-xs text-stone-600 mt-0.5">{d.vibe}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* BRANCH YES · STEP 2: DESTINATION, FLIGHT DETAILS & DATES */}
            {step === 2 && form.flightBooked === 'Yes' && (
              <div className="space-y-6">
                <div>
                  <div className="text-xs font-medium text-stone-500">
                    02 · Flight Booked · Required
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#18181B] mt-1.5 text-balance">
                    Where are you flying to?
                  </h2>
                  <p className="text-sm text-stone-600 mt-1.5">
                    Search by city, country, or 3-letter airport code—or enter any destination.
                  </p>

                  {/* Searchable Airport / Destination Combobox */}
                  <div ref={comboboxRef} className="mt-4 relative">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      role="combobox"
                      aria-expanded={airportDropdownOpen}
                      aria-autocomplete="list"
                      aria-label="Search destination city or airport code"
                      value={form.destination}
                      onFocus={() => setAirportDropdownOpen(true)}
                      onChange={(e) => {
                        setErrorMsg(null);
                        setHighlightedIdx(0);
                        setAirportDropdownOpen(true);
                        onChangeForm((prev) => ({ ...prev, destination: e.target.value }));
                      }}
                      onKeyDown={(e) => {
                        if (!airportDropdownOpen || filteredAirports.length === 0) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setHighlightedIdx((i) => (i + 1) % filteredAirports.length);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setHighlightedIdx(
                            (i) => (i - 1 + filteredAirports.length) % filteredAirports.length
                          );
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          const chosen: AirportEntry | undefined = filteredAirports[highlightedIdx];
                          if (chosen) {
                            playSoftClick(soundEnabled);
                            onChangeForm((prev) => ({
                              ...prev,
                              destination: `${chosen.city} (${chosen.code})`,
                            }));
                            setAirportDropdownOpen(false);
                          }
                        } else if (e.key === 'Escape') {
                          setAirportDropdownOpen(false);
                        }
                      }}
                      placeholder="Search airport or city (e.g., HKG, Tokyo, Haneda, Paris...)"
                      className="w-full pl-10 pr-10 py-3 text-base text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                    />
                    {form.destination && (
                      <button
                        type="button"
                        aria-label="Clear destination search"
                        onClick={() => {
                          onChangeForm((prev) => ({ ...prev, destination: '' }));
                          setAirportDropdownOpen(true);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-[#18181B] rounded-md"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}

                    {airportDropdownOpen && filteredAirports.length > 0 && (
                      <ul
                        role="listbox"
                        className="absolute z-20 left-0 right-0 mt-1.5 bg-white border border-[#D6CFC2] rounded-xl shadow-lg max-h-64 overflow-y-auto divide-y divide-[#EFECE4]"
                      >
                        {filteredAirports.map((entry, idx) => {
                          const isHighlighted = idx === highlightedIdx;
                          return (
                            <li key={entry.code} role="option" aria-selected={isHighlighted}>
                              <button
                                type="button"
                                onMouseEnter={() => setHighlightedIdx(idx)}
                                onClick={() => {
                                  setErrorMsg(null);
                                  playSoftClick(soundEnabled);
                                  onChangeForm((prev) => ({
                                    ...prev,
                                    destination: `${entry.city} (${entry.code})`,
                                  }));
                                  setAirportDropdownOpen(false);
                                }}
                                className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                                  isHighlighted ? 'bg-[#EFF6FF]' : 'hover:bg-[#F7F5F0]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-[#18181B] truncate">
                                    {entry.city}, {entry.country}
                                  </div>
                                  <div className="text-xs text-stone-500 truncate">
                                    {entry.airport}
                                  </div>
                                </div>
                                <span className="font-mono-tabular text-xs font-semibold text-[#1E3A8A] shrink-0">
                                  {entry.code}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Flight Number / Details Line */}
                <div>
                  <label
                    htmlFor="flight-number"
                    className="block text-sm font-medium text-[#18181B] mb-1.5"
                  >
                    Flight number / details
                  </label>
                  <div className="relative">
                    <Plane className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="flight-number"
                      type="text"
                      value={form.flightNumber}
                      onChange={(e) =>
                        onChangeForm((prev) => ({
                          ...prev,
                          flightNumber: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="e.g., CX826"
                      className="w-full font-mono-tabular pl-10 pr-4 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                    />
                  </div>
                  <p className="text-xs text-stone-500 mt-1.5">
                    {detectedAirline
                      ? `${detectedAirline} · Flight ${form.flightNumber.trim()}`
                      : 'Optional · Enter your airline & flight code (e.g., CX826, JL001, AF065)'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label
                      htmlFor="land-date"
                      className="block text-sm font-medium text-[#18181B] mb-1.5"
                    >
                      What day do you land?
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="land-date"
                        type="date"
                        value={form.landDate}
                        onChange={(e) => {
                          setErrorMsg(null);
                          onChangeForm((prev) => ({ ...prev, landDate: e.target.value }));
                        }}
                        className="w-full font-mono-tabular pl-10 pr-3 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="return-date"
                      className="block text-sm font-medium text-[#18181B] mb-1.5"
                    >
                      What day is your return flight?
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="return-date"
                        type="date"
                        min={form.landDate || undefined}
                        value={form.returnDate}
                        onChange={(e) => {
                          setErrorMsg(null);
                          onChangeForm((prev) => ({ ...prev, returnDate: e.target.value }));
                        }}
                        className="w-full font-mono-tabular pl-10 pr-3 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                      />
                    </div>
                  </div>
                </div>

                {dateRangeInvalid && (
                  <div className="flex items-center gap-2 text-xs font-medium text-[#B91C1C]">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Return flight date must be on or after your landing date.</span>
                  </div>
                )}

                {!dateRangeInvalid && nights !== null && (
                  <div className="px-4 py-3 rounded-xl bg-[#F7F5F0] border border-[#E4DFD5] flex items-center justify-between text-sm">
                    <span className="text-stone-600">Calculated ground stay</span>
                    <span className="font-mono-tabular font-semibold text-[#1E3A8A]">
                      {nights} {nights === 1 ? 'night' : 'nights'}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* BRANCH YES · STEP 3: FIRST TIME TRAVELING TO THIS AREA? */}
            {step === 3 && form.flightBooked === 'Yes' && (
              <div>
                <div className="text-xs font-medium text-stone-500">
                  03 · Area Familiarity · Required
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#18181B] mt-1.5 text-balance">
                  First time traveling to this area?
                </h2>
                <p className="text-sm text-stone-600 mt-2 max-w-xl leading-relaxed">
                  Tell us whether we are introducing you to a brand-new place or building on past
                  favorites.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      playSoftClick(soundEnabled);
                      onChangeForm((prev) => ({ ...prev, firstTime: 'Yes' }));
                    }}
                    className={`text-left p-5 rounded-xl border transition-all ${
                      form.firstTime === 'Yes'
                        ? 'border-[#1E3A8A] ring-2 ring-[#1E3A8A]/20 bg-[#EFF6FF]/40'
                        : 'border-[#E4DFD5] hover:border-stone-400 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-base font-semibold text-[#18181B]">
                        Yes, it is my first time
                      </span>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                          form.firstTime === 'Yes'
                            ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                            : 'border-stone-300'
                        }`}
                      >
                        {form.firstTime === 'Yes' && <Check className="w-3 h-3" />}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                      Exciting New Vacation Place — share 3 things you are excited to experience.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      playSoftClick(soundEnabled);
                      onChangeForm((prev) => ({ ...prev, firstTime: 'No' }));
                    }}
                    className={`text-left p-5 rounded-xl border transition-all ${
                      form.firstTime === 'No'
                        ? 'border-[#1E3A8A] ring-2 ring-[#1E3A8A]/20 bg-[#EFF6FF]/40'
                        : 'border-[#E4DFD5] hover:border-stone-400 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-base font-semibold text-[#18181B]">
                        No, I have been here before
                      </span>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                          form.firstTime === 'No'
                            ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                            : 'border-stone-300'
                        }`}
                      >
                        {form.firstTime === 'No' && <Check className="w-3 h-3" />}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                      Been Here Before — tell us your top 3 highlights and anything you missed last
                      time.
                    </p>
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4: EXCITING NEW VACATION PLACE (YES + FIRST TIME YES) */}
            {step === 4 && form.flightBooked === 'Yes' && form.firstTime === 'Yes' && (
              <div className="space-y-8">
                <div>
                  <div className="text-xs font-medium text-stone-500">
                    04 · Exciting New Vacation Place · Optional Notes
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#18181B] mt-1.5 text-balance">
                    List 3 things you&apos;re excited for on this trip
                  </h2>
                  <p className="text-sm text-stone-600 mt-1.5">
                    Fill in up to three postcard notes, or tap quick ideas below to spark your list.
                  </p>

                  <div className="space-y-2.5 mt-4">
                    {[0, 1, 2].map((idx) => (
                      <div key={idx} className="flex items-center gap-3">
                        <span className="font-mono-tabular text-xs font-semibold text-stone-400 w-6 shrink-0">
                          0{idx + 1}
                        </span>
                        <input
                          type="text"
                          value={form.excitedFor[idx]}
                          onChange={(e) => {
                            const val = e.target.value;
                            onChangeForm((prev) => {
                              const next: [string, string, string] = [...prev.excitedFor] as [
                                string,
                                string,
                                string,
                              ];
                              next[idx] = val;
                              return { ...prev, excitedFor: next };
                            });
                          }}
                          placeholder={`Trip highlight #${idx + 1} (optional)`}
                          className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {EXCITED_PROMPTS.map((prompt) => {
                      const active = form.excitedFor.some((item) => item.trim() === prompt);
                      return (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => handleAddExcitedSpark(prompt)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            active
                              ? 'border-[#1E3A8A] bg-[#EFF6FF] text-[#1E3A8A]'
                              : 'border-[#E4DFD5] bg-[#F7F5F0] text-stone-700 hover:border-stone-400'
                          }`}
                        >
                          {active ? `✓ ${prompt}` : `+ ${prompt}`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <BudgetSelector
                  value={form.budget}
                  currency={currency}
                  exchangeRates={exchangeRates}
                  onSelect={(val) => {
                    setErrorMsg(null);
                    playSoftClick(soundEnabled);
                    onChangeForm((prev) => ({ ...prev, budget: val }));
                  }}
                />
              </div>
            )}

            {/* STEP 4: BEEN HERE BEFORE (YES + FIRST TIME NO) */}
            {step === 4 && form.flightBooked === 'Yes' && form.firstTime === 'No' && (
              <div className="space-y-8">
                <div>
                  <div className="text-xs font-medium text-stone-500">
                    04 · Been Here Before · Optional Reflections
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#18181B] mt-1.5 text-balance">
                    What were your top 3 highlights from last time?
                  </h2>

                  <div className="space-y-2.5 mt-4">
                    {[0, 1, 2].map((idx) => (
                      <div key={idx} className="flex items-center gap-3">
                        <span className="font-mono-tabular text-xs font-semibold text-stone-400 w-6 shrink-0">
                          0{idx + 1}
                        </span>
                        <input
                          type="text"
                          value={form.highlights[idx]}
                          onChange={(e) => {
                            const val = e.target.value;
                            onChangeForm((prev) => {
                              const next: [string, string, string] = [...prev.highlights] as [
                                string,
                                string,
                                string,
                              ];
                              next[idx] = val;
                              return { ...prev, highlights: next };
                            });
                          }}
                          placeholder={`Favorite spot or moment #${idx + 1} (optional)`}
                          className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-6 border-t border-[#EFECE4]">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <label
                      htmlFor="missed-last-time"
                      className="text-base font-medium text-[#18181B]"
                    >
                      Anything you feel like you missed last time that you want to see this time?
                    </label>
                    <span className="text-xs text-stone-500">Optional — feel free to skip</span>
                  </div>
                  <textarea
                    id="missed-last-time"
                    rows={3}
                    value={form.missed}
                    onChange={(e) =>
                      onChangeForm((prev) => ({ ...prev, missed: e.target.value }))
                    }
                    placeholder="Neighborhoods, day trips, museums, or restaurants on your wishlist..."
                    className="mt-3 w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                  />
                </div>

                <BudgetSelector
                  value={form.budget}
                  currency={currency}
                  exchangeRates={exchangeRates}
                  onSelect={(val) => {
                    setErrorMsg(null);
                    playSoftClick(soundEnabled);
                    onChangeForm((prev) => ({ ...prev, budget: val }));
                  }}
                />
              </div>
            )}

            {/* STEP 4: BUDGET ONLY (NO FLIGHT BOOKED) */}
            {step === 4 && form.flightBooked === 'No' && (
              <div>
                <div className="text-xs font-medium text-stone-500">
                  04 · Stay Tier · Required
                </div>
                <BudgetSelector
                  value={form.budget}
                  currency={currency}
                  exchangeRates={exchangeRates}
                  onSelect={(val) => {
                    setErrorMsg(null);
                    playSoftClick(soundEnabled);
                    onChangeForm((prev) => ({ ...prev, budget: val }));
                  }}
                  isStandaloneHeading
                />
              </div>
            )}

            {/* MANDATORY TRAVELER NAME & CONTACT + OPTIONAL ADDITIONAL INFO ON STEP 4 */}
            {step === 4 && (
              <div className="mt-8 pt-6 border-t border-[#EFECE4] space-y-6">
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-[#18181B]">
                      Your name &amp; best contact <span className="text-[#B91C1C]">*</span>
                    </span>
                    <span className="text-xs text-stone-500">
                      Required · So we can follow up with your itinerary
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={form.travelerName || ''}
                      onChange={(e) => {
                        setErrorMsg(null);
                        onChangeForm((prev) => ({ ...prev, travelerName: e.target.value }));
                      }}
                      placeholder="Your full name (required)"
                      aria-label="Your full name (required)"
                      className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                    />
                    <input
                      type="text"
                      required
                      maxLength={160}
                      value={form.travelerContact || ''}
                      onChange={(e) => {
                        setErrorMsg(null);
                        onChangeForm((prev) => ({ ...prev, travelerContact: e.target.value }));
                      }}
                      placeholder="Email or phone number (required)"
                      aria-label="Email or phone number (required)"
                      className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <label
                      htmlFor="additional-info"
                      className="text-sm font-medium text-[#18181B]"
                    >
                      Additional info or concerns
                    </label>
                    <span className="text-xs text-stone-500">
                      Optional — feel free to skip
                    </span>
                  </div>
                  <textarea
                    id="additional-info"
                    rows={3}
                    maxLength={1500}
                    value={form.additionalInfo || ''}
                    onChange={(e) =>
                      onChangeForm((prev) => ({ ...prev, additionalInfo: e.target.value }))
                    }
                    placeholder="Dietary preferences, mobility or accessibility notes, celebration details, pace preferences, or any questions..."
                    className="mt-2.5 w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                  />
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {/* Inline Validation / Error Banner */}
        {errorMsg && (
          <div
            role="alert"
            className="mt-6 px-4 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C] flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="mt-8 pt-6 border-t border-[#EFECE4] flex items-center justify-between gap-4">
          {step > 1 ? (
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-stone-700 hover:text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] rounded-lg transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
          ) : (
            <div className="text-xs text-stone-500">
              Takes about 90 seconds · Syncs directly to HKK Concierge
            </div>
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
            >
              Continue
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sending Inquiry...
                </>
              ) : (
                <>
                  {editingRequestId ? 'Save & Resubmit Inquiry' : 'Stamp & Submit Inquiry'}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function BudgetSelector({
  value,
  currency,
  exchangeRates,
  onSelect,
  isStandaloneHeading = false,
}: {
  value: string;
  currency: CurrencyCode;
  exchangeRates: Record<CurrencyCode, number>;
  onSelect: (val: string) => void;
  isStandaloneHeading?: boolean;
}) {
  return (
    <div className={isStandaloneHeading ? '' : 'pt-6 border-t border-[#EFECE4]'}>
      <div className="flex items-center gap-2">
        <Hotel className="w-4 h-4 text-[#1E3A8A]" />
        {isStandaloneHeading ? (
          <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#18181B]">
            Budget (Hotel / per night)
          </h2>
        ) : (
          <h3 className="font-display text-xl sm:text-2xl font-medium text-[#18181B]">
            Budget (Hotel / per night)
          </h3>
        )}
      </div>
      <p className="text-sm text-stone-600 mt-1">
        Select your target nightly hotel range in {currency} · Required
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4">
        {BUDGET_TIERS.map((tier) => {
          const selected = value === tier.value;
          return (
            <button
              key={tier.value}
              type="button"
              onClick={() => onSelect(tier.value)}
              className={`p-3.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-3 ${
                selected
                  ? 'border-[#1E3A8A] bg-[#EFF6FF]/70 ring-1 ring-[#1E3A8A]'
                  : 'border-[#E4DFD5] bg-white hover:border-stone-400'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono-tabular text-sm font-semibold text-[#18181B]">
                    {formatTierDisplay(tier.value, currency, exchangeRates)}
                  </span>
                  <span className="text-xs font-medium text-[#1E3A8A]">{tier.tierName}</span>
                </div>
                <div className="text-xs text-stone-600 mt-0.5">{tier.note}</div>
              </div>
              <span
                className={`mt-0.5 w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
                  selected ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white' : 'border-stone-300'
                }`}
              >
                {selected && <Check className="w-2.5 h-2.5" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
