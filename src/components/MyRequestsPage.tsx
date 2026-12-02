import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Loader2,
  Pencil,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import type { SubmittedRequest } from '../data/requestHistory';
import {
  BUDGET_TIERS,
  calculateNightCount,
  deriveAirportCode,
  DURATIONS,
  formatShortDate,
  joinTripleNotes,
  MONTHS,
  type TravelFormState,
} from '../data/travelForm';
import { playPassportStamp, playSoftClick } from '../utils/sound';
import { submitTravelInquiry } from '../utils/submitForm';
import { TripCostCalculator } from './TripCostCalculator';

interface MyRequestsPageProps {
  requests: SubmittedRequest[];
  soundEnabled: boolean;
  onUpdateRequest: (updated: SubmittedRequest) => void;
  onDeleteRequest: (id: string) => void;
  onLoadInWizard: (req: SubmittedRequest) => void;
  onStartNewInquiry: () => void;
  onBackHome: () => void;
}

type FlightFilter = 'all' | 'Yes' | 'No';

export function MyRequestsPage({
  requests,
  soundEnabled,
  onUpdateRequest,
  onDeleteRequest,
  onLoadInWizard,
  onStartNewInquiry,
  onBackHome,
}: MyRequestsPageProps) {
  const [filter, setFilter] = useState<FlightFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftForm, setDraftForm] = useState<TravelFormState | null>(null);
  const [draftNote, setDraftNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [resubmitting, setResubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((req) => {
      if (filter !== 'all' && req.form.flightBooked !== filter) return false;
      if (!q) return true;
      return (
        req.form.destination.toLowerCase().includes(q) ||
        req.referenceCode.toLowerCase().includes(q) ||
        req.form.flightNumber.toLowerCase().includes(q) ||
        req.personalNote.toLowerCase().includes(q)
      );
    });
  }, [requests, filter, searchQuery]);

  const startEditing = (req: SubmittedRequest) => {
    playSoftClick(soundEnabled);
    setConfirmDeleteId(null);
    setEditError(null);
    setFeedbackBanner(null);
    setEditingId(req.id);
    setDraftForm({
      ...req.form,
      highlights: [...req.form.highlights] as [string, string, string],
      excitedFor: [...req.form.excitedFor] as [string, string, string],
    });
    setDraftNote(req.personalNote);
  };

  const cancelEditing = () => {
    playSoftClick(soundEnabled);
    setEditingId(null);
    setDraftForm(null);
    setDraftNote('');
    setEditError(null);
  };

  const validateDraft = (form: TravelFormState): string | null => {
    if (!form.destination.trim()) {
      return 'Please enter a destination.';
    }
    if (!form.budget) {
      return 'Please select a nightly hotel budget.';
    }
    if (form.flightBooked === 'Yes') {
      if (!form.landDate || !form.returnDate) {
        return 'Please provide both landing and return flight dates.';
      }
      if (new Date(`${form.returnDate}T00:00:00`) < new Date(`${form.landDate}T00:00:00`)) {
        return 'Return flight date must be on or after your landing date.';
      }
      if (form.firstTime !== 'Yes' && form.firstTime !== 'No') {
        return 'Please indicate whether this is your first time in the area.';
      }
    } else {
      if (!form.travelMonth) {
        return 'Please choose a travel month.';
      }
      if (!form.duration) {
        return 'Please choose an approximate trip duration.';
      }
    }
    return null;
  };

  const handleSaveEdit = async (original: SubmittedRequest, resubmitToGoogle: boolean) => {
    if (!draftForm) return;
    setEditError(null);
    const err = validateDraft(draftForm);
    if (err) {
      setEditError(err);
      return;
    }

    if (!resubmitToGoogle) {
      playSoftClick(soundEnabled);
      onUpdateRequest({
        ...original,
        updatedAt: new Date().toISOString(),
        customerStatus: 'Updated Locally',
        personalNote: draftNote.trim(),
        form: {
          ...draftForm,
          destination: draftForm.destination.trim(),
          flightNumber: draftForm.flightNumber.trim().toUpperCase(),
        },
      });
      setEditingId(null);
      setDraftForm(null);
      setFeedbackBanner(`Saved changes to ${original.referenceCode}.`);
      return;
    }

    setResubmitting(true);
    try {
      const payload =
        draftForm.flightBooked === 'No'
          ? {
              flightBooked: 'No' as const,
              destination: draftForm.destination.trim(),
              travelerName: (draftForm.travelerName || '').trim(),
              travelerContact: (draftForm.travelerContact || '').trim(),
              travelMonth: draftForm.travelMonth,
              duration: draftForm.duration,
              budget: draftForm.budget,
            }
          : {
              flightBooked: 'Yes' as const,
              destination: draftForm.destination.trim(),
              flightNumber: draftForm.flightNumber.trim().toUpperCase(),
              travelerName: (draftForm.travelerName || '').trim(),
              travelerContact: (draftForm.travelerContact || '').trim(),
              landDate: draftForm.landDate,
              returnDate: draftForm.returnDate,
              firstTime: draftForm.firstTime,
              budget: draftForm.budget,
              highlights:
                draftForm.firstTime === 'No' ? joinTripleNotes(draftForm.highlights) : '',
              missed: draftForm.firstTime === 'No' ? draftForm.missed.trim() : '',
              excitedFor:
                draftForm.firstTime === 'Yes' ? joinTripleNotes(draftForm.excitedFor) : '',
            };

      const data = await submitTravelInquiry(payload);
      playPassportStamp(soundEnabled);
      onUpdateRequest({
        ...original,
        referenceCode: data.referenceCode || original.referenceCode,
        updatedAt: new Date().toISOString(),
        customerStatus: 'Re-submitted',
        personalNote: draftNote.trim(),
        form: {
          ...draftForm,
          destination: draftForm.destination.trim(),
          flightNumber: draftForm.flightNumber.trim().toUpperCase(),
        },
      });
      setEditingId(null);
      setDraftForm(null);
      setFeedbackBanner(
        `Updated and sent to HKK Concierge (${data.referenceCode || original.referenceCode}).`
      );
    } catch (err) {
      setEditError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not resubmit to HKK Concierge right now.'
      );
    } finally {
      setResubmitting(false);
    }
  };

  const handleCopyBrief = async (req: SubmittedRequest) => {
    const f = req.form;
    const budgetObj = BUDGET_TIERS.find((b) => b.value === f.budget);
    const nights = calculateNightCount(f.landDate, f.returnDate);
    const windowStr =
      f.flightBooked === 'Yes'
        ? `${formatShortDate(f.landDate)} – ${formatShortDate(f.returnDate)}${
            nights !== null ? ` (${nights}n)` : ''
          }`
        : `${f.travelMonth} · ${f.duration}`;

    const lines = [
      'HKK CONCIERGE TRAVEL — MY TRIPS BRIEF',
      `Reference: ${req.referenceCode}`,
      `Status: ${req.customerStatus}`,
      `Flight Booked: ${f.flightBooked}`,
      f.flightBooked === 'Yes' && f.flightNumber ? `Flight Number: ${f.flightNumber}` : null,
      `Destination: ${f.destination} (${deriveAirportCode(f.destination)})`,
      `Timeline: ${windowStr}`,
      `Hotel Budget / Night: ${budgetObj ? `${budgetObj.display} (${budgetObj.tierName})` : f.budget}`,
      req.personalNote ? `Note: ${req.personalNote}` : null,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedId(req.id);
      setTimeout(() => setCopiedId((prev) => (prev === req.id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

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
          className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 hover:text-[#18181B] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Travel Form
        </button>
      </div>

      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#E4DFD5]">
        <div>
          <div className="text-xs font-medium text-stone-500">
            HKK Concierge Travel · My Trips · Saved on This Device
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-medium tracking-tight text-[#18181B] mt-2 text-balance">
            My Trips
          </h1>
          <p className="text-base text-stone-600 mt-2.5 max-w-2xl leading-relaxed">
            Review past trips, update your dates or hotel tier, send revised details back to HKK
            Concierge, or remove trips from your list.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartNewInquiry}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          New Travel Inquiry
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Trip Cost Estimator */}
      <TripCostCalculator requests={requests} soundEnabled={soundEnabled} />

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div className="mt-6 px-4 py-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-medium text-[#1E3A8A] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{feedbackBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Dismiss notification"
            className="text-[#1E3A8A] hover:text-[#172554]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter & Search Bar when requests exist */}
      {requests.length > 0 && (
        <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#EDE9E0] rounded-lg self-start">
            {(
              [
                { id: 'all', label: `All (${requests.length})` },
                { id: 'Yes', label: 'Flight Booked' },
                { id: 'No', label: 'Exploring' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  playSoftClick(soundEnabled);
                  setFilter(tab.id);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-white text-[#18181B] shadow-sm'
                    : 'text-stone-600 hover:text-[#18181B]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by destination, flight code, or reference..."
            aria-label="Filter saved trips"
            className="w-full sm:w-80 px-3.5 py-2 text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
          />
        </div>
      )}

      {/* Empty State */}
      {requests.length === 0 ? (
        <div className="mt-8 bg-white border border-[#E4DFD5] rounded-2xl p-8 sm:p-12 text-center shadow-sm">
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#18181B]">
            No trips saved yet
          </h2>
          <p className="text-sm sm:text-base text-stone-600 mt-2 max-w-lg mx-auto leading-relaxed">
            Once you complete and submit the Boarding Pass Travel Form, your trip will appear here
            automatically so you can track, edit, or remove it anytime.
          </p>
          <button
            type="button"
            onClick={onStartNewInquiry}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors"
          >
            Start Your First Inquiry
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="mt-8 bg-white border border-[#E4DFD5] rounded-2xl p-8 text-center shadow-sm">
          <p className="text-sm text-stone-600">
            No saved trips match your current filter or search.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {filteredRequests.map((req) => {
            const isEditing = editingId === req.id && draftForm !== null;
            const f = req.form;
            const code = deriveAirportCode(f.destination);
            const nights = calculateNightCount(f.landDate, f.returnDate);
            const budgetObj = BUDGET_TIERS.find((b) => b.value === f.budget);
            const submittedDisplay = new Date(req.submittedAt).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            });
            const updatedDisplay = new Date(req.updatedAt).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            });

            return (
              <article
                key={req.id}
                className="bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm"
              >
                {!isEditing ? (
                  <>
                    {/* Unboxed Metadata Row */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                        <span className="font-mono-tabular font-semibold text-[#1E3A8A]">
                          {req.referenceCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{req.customerStatus}</span>
                        <span aria-hidden="true">·</span>
                        <span>Submitted {submittedDisplay}</span>
                        {req.updatedAt !== req.submittedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Edited {updatedDisplay}</span>
                          </>
                        )}
                      </div>

                      <div className="font-mono-tabular text-xs font-medium text-stone-600">
                        {f.flightBooked === 'Yes'
                          ? f.flightNumber
                            ? `Flight ${f.flightNumber}`
                            : 'Flight Booked'
                          : 'No Flight Booked Yet'}
                      </div>
                    </div>

                    {/* Title & Route */}
                    <div className="mt-3 flex flex-wrap items-baseline gap-3">
                      <span className="font-mono-tabular text-2xl font-semibold text-[#1E3A8A]">
                        {code}
                      </span>
                      <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#18181B]">
                        {f.destination}
                      </h2>
                    </div>

                    {/* Summary Details */}
                    <dl className="mt-5 pt-5 border-t border-[#EFECE4] grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                      <div>
                        <dt className="text-xs text-stone-500">Travel Window</dt>
                        <dd className="font-mono-tabular font-medium text-[#18181B] mt-1">
                          {f.flightBooked === 'Yes'
                            ? `${formatShortDate(f.landDate)} – ${formatShortDate(f.returnDate)}${
                                nights !== null ? ` (${nights}n)` : ''
                              }`
                            : `${f.travelMonth} · ${f.duration}`}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-xs text-stone-500">Hotel Budget / Night</dt>
                        <dd className="font-mono-tabular font-medium text-[#18181B] mt-1">
                          {budgetObj ? `${budgetObj.display} · ${budgetObj.tierName}` : `$${f.budget}`}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-xs text-stone-500">Trip Context</dt>
                        <dd className="font-medium text-[#18181B] mt-1">
                          {f.flightBooked === 'No'
                            ? 'Planning Destination & Timing'
                            : f.firstTime === 'Yes'
                              ? 'First Time Visiting'
                              : 'Returning Visitor'}
                        </dd>
                      </div>
                    </dl>

                    {/* Notes Preview */}
                    {(joinTripleNotes(f.excitedFor) ||
                      joinTripleNotes(f.highlights) ||
                      f.missed.trim() ||
                      req.personalNote.trim()) && (
                      <div className="mt-4 pt-4 border-t border-[#EFECE4] space-y-2 text-xs text-stone-600">
                        {f.flightBooked === 'Yes' &&
                          f.firstTime === 'Yes' &&
                          joinTripleNotes(f.excitedFor) && (
                            <p className="whitespace-pre-line">
                              <span className="font-semibold text-[#18181B]">Excited for: </span>
                              {joinTripleNotes(f.excitedFor)}
                            </p>
                          )}
                        {f.flightBooked === 'Yes' &&
                          f.firstTime === 'No' &&
                          joinTripleNotes(f.highlights) && (
                            <p className="whitespace-pre-line">
                              <span className="font-semibold text-[#18181B]">Last highlights: </span>
                              {joinTripleNotes(f.highlights)}
                            </p>
                          )}
                        {f.flightBooked === 'Yes' && f.firstTime === 'No' && f.missed.trim() && (
                          <p>
                            <span className="font-semibold text-[#18181B]">Missed last time: </span>
                            {f.missed}
                          </p>
                        )}
                        {req.personalNote.trim() && (
                          <p>
                            <span className="font-semibold text-[#18181B]">Your note: </span>
                            {req.personalNote}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Action Bar */}
                    <div className="mt-6 pt-4 border-t border-[#EFECE4] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEditing(req)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#D6CFC2] rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit Details
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            playSoftClick(soundEnabled);
                            onLoadInWizard(req);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors whitespace-nowrap"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          Open in Form Wizard
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyBrief(req)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-700 bg-white hover:bg-[#F7F5F0] border border-[#E4DFD5] rounded-lg transition-colors whitespace-nowrap"
                        >
                          {copiedId === req.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === req.id ? 'Copied' : 'Copy Brief'}
                        </button>
                      </div>

                      {confirmDeleteId === req.id ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-[#B91C1C] font-medium">
                            Remove this trip?
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              playSoftClick(soundEnabled);
                              onDeleteRequest(req.id);
                              setConfirmDeleteId(null);
                              setFeedbackBanner(`Removed trip ${req.referenceCode}.`);
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors whitespace-nowrap"
                          >
                            Confirm Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-3 py-1.5 text-xs font-medium text-stone-600 hover:text-[#18181B] bg-[#F7F5F0] rounded-lg transition-colors whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            playSoftClick(soundEnabled);
                            setConfirmDeleteId(req.id);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  /* Inline Edit Form */
                  <div className="space-y-5">
                    <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#EFECE4]">
                      <div>
                        <div className="font-mono-tabular text-xs font-semibold text-[#1E3A8A]">
                          Editing {req.referenceCode}
                        </div>
                        <h3 className="font-display text-xl font-medium text-[#18181B] mt-0.5">
                          Update travel inquiry details
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={cancelEditing}
                        aria-label="Cancel editing"
                        className="p-2 text-stone-500 hover:text-[#18181B] rounded-lg"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">
                          Flight Booked
                        </label>
                        <div className="flex gap-2">
                          {(['Yes', 'No'] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setDraftForm((prev) =>
                                  prev ? { ...prev, flightBooked: opt } : prev
                                )
                              }
                              className={`flex-1 py-2 text-xs font-medium rounded-lg border transition-colors ${
                                draftForm.flightBooked === opt
                                  ? 'border-[#1E3A8A] bg-[#EFF6FF] text-[#1E3A8A]'
                                  : 'border-[#D6CFC2] bg-white text-stone-700'
                              }`}
                            >
                              {opt === 'Yes' ? 'Yes (Flight Booked)' : 'No (Exploring)'}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-dest-${req.id}`}
                          className="block text-xs font-medium text-stone-700 mb-1"
                        >
                          Destination
                        </label>
                        <input
                          id={`edit-dest-${req.id}`}
                          type="text"
                          value={draftForm.destination}
                          onChange={(e) =>
                            setDraftForm((prev) =>
                              prev ? { ...prev, destination: e.target.value } : prev
                            )
                          }
                          className="w-full px-3 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                        />
                      </div>
                    </div>

                    {draftForm.flightBooked === 'Yes' ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div>
                            <label
                              htmlFor={`edit-flight-${req.id}`}
                              className="block text-xs font-medium text-stone-700 mb-1"
                            >
                              Flight Number (e.g. CX826)
                            </label>
                            <input
                              id={`edit-flight-${req.id}`}
                              type="text"
                              value={draftForm.flightNumber}
                              onChange={(e) =>
                                setDraftForm((prev) =>
                                  prev
                                    ? { ...prev, flightNumber: e.target.value.toUpperCase() }
                                    : prev
                                )
                              }
                              placeholder="e.g., CX826"
                              className="w-full font-mono-tabular px-3 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-land-${req.id}`}
                              className="block text-xs font-medium text-stone-700 mb-1"
                            >
                              Landing Date
                            </label>
                            <input
                              id={`edit-land-${req.id}`}
                              type="date"
                              value={draftForm.landDate}
                              onChange={(e) =>
                                setDraftForm((prev) =>
                                  prev ? { ...prev, landDate: e.target.value } : prev
                                )
                              }
                              className="w-full font-mono-tabular px-3 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-return-${req.id}`}
                              className="block text-xs font-medium text-stone-700 mb-1"
                            >
                              Return Date
                            </label>
                            <input
                              id={`edit-return-${req.id}`}
                              type="date"
                              value={draftForm.returnDate}
                              onChange={(e) =>
                                setDraftForm((prev) =>
                                  prev ? { ...prev, returnDate: e.target.value } : prev
                                )
                              }
                              className="w-full font-mono-tabular px-3 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-stone-700 mb-1">
                            First time visiting this area?
                          </label>
                          <div className="flex gap-2 max-w-sm">
                            {(['Yes', 'No'] as const).map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setDraftForm((prev) =>
                                    prev ? { ...prev, firstTime: opt } : prev
                                  )
                                }
                                className={`flex-1 py-2 text-xs font-medium rounded-lg border transition-colors ${
                                  draftForm.firstTime === opt
                                    ? 'border-[#1E3A8A] bg-[#EFF6FF] text-[#1E3A8A]'
                                    : 'border-[#D6CFC2] bg-white text-stone-700'
                                }`}
                              >
                                {opt === 'Yes' ? 'Yes, First Time' : 'No, Been Before'}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor={`edit-month-${req.id}`}
                            className="block text-xs font-medium text-stone-700 mb-1"
                          >
                            Travel Month
                          </label>
                          <select
                            id={`edit-month-${req.id}`}
                            value={draftForm.travelMonth}
                            onChange={(e) =>
                              setDraftForm((prev) =>
                                prev ? { ...prev, travelMonth: e.target.value } : prev
                              )
                            }
                            className="w-full px-3 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                          >
                            <option value="">Select month...</option>
                            {MONTHS.map((m) => (
                              <option key={m.name} value={m.name}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor={`edit-duration-${req.id}`}
                            className="block text-xs font-medium text-stone-700 mb-1"
                          >
                            Trip Duration
                          </label>
                          <select
                            id={`edit-duration-${req.id}`}
                            value={draftForm.duration}
                            onChange={(e) =>
                              setDraftForm((prev) =>
                                prev ? { ...prev, duration: e.target.value } : prev
                              )
                            }
                            className="w-full px-3 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                          >
                            <option value="">Select length...</option>
                            {DURATIONS.map((d) => (
                              <option key={d.value} value={d.value}>
                                {d.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor={`edit-budget-${req.id}`}
                          className="block text-xs font-medium text-stone-700 mb-1"
                        >
                          Hotel Budget / Night
                        </label>
                        <select
                          id={`edit-budget-${req.id}`}
                          value={draftForm.budget}
                          onChange={(e) =>
                            setDraftForm((prev) =>
                              prev ? { ...prev, budget: e.target.value } : prev
                            )
                          }
                          className="w-full px-3 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                        >
                          <option value="">Select nightly range...</option>
                          {BUDGET_TIERS.map((tier) => (
                            <option key={tier.value} value={tier.value}>
                              {tier.display} — {tier.tierName}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-note-${req.id}`}
                          className="block text-xs font-medium text-stone-700 mb-1"
                        >
                          Personal Tracking Note
                        </label>
                        <input
                          id={`edit-note-${req.id}`}
                          type="text"
                          value={draftNote}
                          onChange={(e) => setDraftNote(e.target.value)}
                          placeholder="e.g., Adjusted return date by 1 day"
                          className="w-full px-3 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                        />
                      </div>
                    </div>

                    {editError && (
                      <div
                        role="alert"
                        className="px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C] flex items-center gap-2"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{editError}</span>
                      </div>
                    )}

                    <div className="pt-4 border-t border-[#EFECE4] flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={cancelEditing}
                        className="px-4 py-2 text-xs font-medium text-stone-700 bg-[#F7F5F0] hover:bg-[#EDE9E0] rounded-lg transition-colors whitespace-nowrap"
                      >
                        Cancel
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={resubmitting}
                          onClick={() => handleSaveEdit(req, false)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#18181B] bg-white hover:bg-[#F7F5F0] border border-[#D6CFC2] rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Save Changes
                        </button>
                        <button
                          type="button"
                          disabled={resubmitting}
                          onClick={() => handleSaveEdit(req, true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                        >
                          {resubmitting ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Sending Update...
                            </>
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5" />
                              Save &amp; Resubmit to HKK
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
