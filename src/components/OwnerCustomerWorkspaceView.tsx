import {
  Bookmark,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createRequestId,
  type ChecklistItem,
  type DayPlanEntry,
  type HotelBooking,
  type HotelBookingStatus,
  type TripWorkspace,
  type WorkbookCategory,
  type WorkbookCustomItem,
} from '../data/requestHistory';
import { DURATIONS, MONTHS } from '../data/travelForm';
import { playSoftClick } from '../utils/sound';

export interface SyncedWorkspaceRecord {
  id: string;
  referenceCode: string;
  destination: string;
  travelerName: string;
  travelerContact: string;
  selectedDates: string[];
  hotelBookings: HotelBooking[];
  dayPlans: DayPlanEntry[];
  generalNotes: string;
  conciergeQuestions: string;
  conciergeCalendarNote: string;
  workbookItems: WorkbookCustomItem[];
  checklist: ChecklistItem[];
  updatedBy?: 'traveler' | 'concierge';
  syncedAtMs: number;
}

export interface OwnerSchedulePatch {
  landDate: string;
  returnDate: string;
  travelMonth: string;
  duration: string;
}

interface OwnerCustomerWorkspaceViewProps {
  workspace: SyncedWorkspaceRecord;
  flightBooked: 'Yes' | 'No';
  landDate: string;
  returnDate: string;
  travelMonth: string;
  duration: string;
  soundEnabled: boolean;
  onAutoSaveWorkspace: (
    nextWorkspace: TripWorkspace,
    schedulePatch?: OwnerSchedulePatch
  ) => Promise<void>;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOTEL_STATUSES: HotelBookingStatus[] = ['Shortlisted', 'Reserved', 'Confirmed'];
const WORKBOOK_CATEGORIES: WorkbookCategory[] = [
  'Flight & Transit',
  'Dining',
  'Activities',
  'Logistics',
  'Other',
];

function parseIsoYmd(ymd: string): { year: number; month: number; day: number } | null {
  const m = ymd.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function toIsoYmd(year: number, month0: number, day: number): string {
  return `${year}-${String(month0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatUtcShortDate(ymd: string): string {
  const p = parseIsoYmd(ymd);
  if (!p) return ymd || '—';
  const dt = new Date(Date.UTC(p.year, p.month - 1, p.day));
  return dt.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatUtcFullDate(ymd: string): string {
  const p = parseIsoYmd(ymd);
  if (!p) return ymd || 'Select a date';
  const dt = new Date(Date.UTC(p.year, p.month - 1, p.day));
  return dt.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function enumerateIsoRange(startYmd: string, endYmd: string): string[] {
  const s = parseIsoYmd(startYmd);
  const e = parseIsoYmd(endYmd);
  if (!s || !e) return [];
  const startMs = Date.UTC(s.year, s.month - 1, s.day);
  const endMs = Date.UTC(e.year, e.month - 1, e.day);
  if (endMs < startMs) return [];
  const days = Math.min(90, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1);
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const dt = new Date(startMs + i * 24 * 60 * 60 * 1000);
    out.push(toIsoYmd(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()));
  }
  return out;
}

function calcUtcNights(startYmd: string, endYmd: string): number | null {
  const s = parseIsoYmd(startYmd);
  const e = parseIsoYmd(endYmd);
  if (!s || !e) return null;
  const startMs = Date.UTC(s.year, s.month - 1, s.day);
  const endMs = Date.UTC(e.year, e.month - 1, e.day);
  const diff = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));
  return diff >= 0 ? diff : null;
}

function buildMonthGrid(year: number, month0: number) {
  const firstWeekday = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  const totalCells = firstWeekday + daysInMonth > 35 ? 42 : 35;
  const startMs = Date.UTC(year, month0, 1 - firstWeekday);

  const cells: Array<{ ymd: string; dayNum: number; inCurrentMonth: boolean }> = [];
  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(startMs + i * 24 * 60 * 60 * 1000);
    const cellYear = dt.getUTCFullYear();
    const cellMonth0 = dt.getUTCMonth();
    const cellDay = dt.getUTCDate();
    cells.push({
      ymd: toIsoYmd(cellYear, cellMonth0, cellDay),
      dayNum: cellDay,
      inCurrentMonth: cellYear === year && cellMonth0 === month0,
    });
  }
  return cells;
}

function toTripWorkspace(record: SyncedWorkspaceRecord): TripWorkspace {
  const dayPlansRecord: Record<string, DayPlanEntry> = {};
  for (const dp of record.dayPlans) {
    if (dp.date) {
      dayPlansRecord[dp.date] = {
        date: dp.date,
        title: dp.title || '',
        morning: dp.morning || '',
        afternoon: dp.afternoon || '',
        evening: dp.evening || '',
        notes: dp.notes || '',
        conciergeComment: dp.conciergeComment || '',
      };
    }
  }
  return {
    selectedDates: [...record.selectedDates],
    hotelBookings: record.hotelBookings.map((b) => ({ ...b })),
    dayPlans: dayPlansRecord,
    generalNotes: record.generalNotes || '',
    conciergeQuestions: record.conciergeQuestions || '',
    conciergeCalendarNote: record.conciergeCalendarNote || '',
    workbookItems: record.workbookItems.map((w) => ({ ...w })),
    checklist: record.checklist.map((c) => ({ ...c })),
  };
}

export function OwnerCustomerWorkspaceView({
  workspace,
  flightBooked,
  landDate,
  returnDate,
  travelMonth,
  duration,
  soundEnabled,
  onAutoSaveWorkspace,
}: OwnerCustomerWorkspaceViewProps) {
  const [draftWorkspace, setDraftWorkspace] = useState<TripWorkspace>(() =>
    toTripWorkspace(workspace)
  );
  const [draftSchedule, setDraftSchedule] = useState<OwnerSchedulePatch>({
    landDate,
    returnDate,
    travelMonth,
    duration,
  });
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [clickMode, setClickMode] = useState<'inspect' | 'select'>('inspect');

  // Hotel form state for Owner edits
  const [hotelFormOpen, setHotelFormOpen] = useState(false);
  const [editingHotelId, setEditingHotelId] = useState<string | null>(null);
  const [hotelDraft, setHotelDraft] = useState<Omit<HotelBooking, 'id'>>({
    hotelName: '',
    neighborhood: '',
    checkIn: '',
    checkOut: '',
    confirmationCode: '',
    nightlyRate: '',
    status: 'Shortlisted',
    notes: '',
  });
  const [hotelError, setHotelError] = useState<string | null>(null);

  // Workbook item quick-add state
  const [workbookDraft, setWorkbookDraft] = useState<Omit<WorkbookCustomItem, 'id'>>({
    category: 'Activities',
    title: '',
    date: '',
    details: '',
  });
  const [newChecklistLabel, setNewChecklistLabel] = useState('');

  const saveTimerRef = useRef<number | null>(null);
  const lastLocalEditMsRef = useRef<number>(0);
  const pendingPayloadRef = useRef<{
    ws: TripWorkspace;
    schedule: OwnerSchedulePatch;
    scheduleDirty: boolean;
  } | null>(null);
  const onAutoSaveRef = useRef(onAutoSaveWorkspace);
  onAutoSaveRef.current = onAutoSaveWorkspace;

  // Adopt incoming Firestore snapshot only if there's no pending local edit and it's newer than our last edit
  useEffect(() => {
    if (saveTimerRef.current !== null || pendingPayloadRef.current !== null) return;
    if (workspace.syncedAtMs <= lastLocalEditMsRef.current) return;
    setDraftWorkspace(toTripWorkspace(workspace));
  }, [workspace]);

  useEffect(() => {
    if (saveTimerRef.current !== null || pendingPayloadRef.current !== null) return;
    setDraftSchedule({ landDate, returnDate, travelMonth, duration });
  }, [landDate, returnDate, travelMonth, duration]);

  const flushSave = async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingPayloadRef.current;
    if (!pending) return;
    pendingPayloadRef.current = null;
    setSaveState('saving');
    try {
      await onAutoSaveRef.current(
        pending.ws,
        pending.scheduleDirty ? pending.schedule : undefined
      );
      setSaveState('saved');
    } catch {
      setSaveState('error');
    }
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      if (pendingPayloadRef.current) {
        const pending = pendingPayloadRef.current;
        pendingPayloadRef.current = null;
        void onAutoSaveRef.current(
          pending.ws,
          pending.scheduleDirty ? pending.schedule : undefined
        );
      }
    };
  }, []);

  const scheduleAutoSave = (
    nextWs: TripWorkspace,
    nextSchedule: OwnerSchedulePatch,
    scheduleDirty: boolean
  ) => {
    lastLocalEditMsRef.current = Date.now();
    pendingPayloadRef.current = { ws: nextWs, schedule: nextSchedule, scheduleDirty };
    setSaveState('saving');
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void flushSave();
    }, 650);
  };

  const commitWorkspaceEdit = (updater: (prev: TripWorkspace) => TripWorkspace) => {
    setDraftWorkspace((prev) => {
      const next = updater(prev);
      scheduleAutoSave(next, draftSchedule, false);
      return next;
    });
  };

  const commitScheduleEdit = (patch: Partial<OwnerSchedulePatch>) => {
    setDraftSchedule((prev) => {
      const next = { ...prev, ...patch };
      scheduleAutoSave(draftWorkspace, next, true);
      return next;
    });
  };

  const anchorYmd = useMemo(() => {
    if (flightBooked === 'Yes' && parseIsoYmd(draftSchedule.landDate)) {
      return draftSchedule.landDate;
    }
    const hotelDate = draftWorkspace.hotelBookings.find((b) => parseIsoYmd(b.checkIn))?.checkIn;
    if (hotelDate) return hotelDate;
    const sortedManual = [...draftWorkspace.selectedDates].sort();
    if (sortedManual.length > 0 && parseIsoYmd(sortedManual[0])) return sortedManual[0];
    const planDates = Object.keys(draftWorkspace.dayPlans).sort();
    if (planDates.length > 0 && parseIsoYmd(planDates[0])) return planDates[0];
    if (draftSchedule.travelMonth) {
      const idx = MONTHS.findIndex(
        (m) => m.name.toLowerCase() === draftSchedule.travelMonth.trim().toLowerCase()
      );
      if (idx !== -1) {
        const now = new Date();
        const yr = idx < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear();
        return toIsoYmd(yr, idx, 1);
      }
    }
    const now = new Date();
    return toIsoYmd(now.getFullYear(), now.getMonth(), now.getDate());
  }, [flightBooked, draftSchedule, draftWorkspace]);

  const [viewMonth, setViewMonth] = useState<{ year: number; month0: number }>(() => {
    const p = parseIsoYmd(anchorYmd);
    if (p) return { year: p.year, month0: p.month - 1 };
    const now = new Date();
    return { year: now.getFullYear(), month0: now.getMonth() };
  });
  const [focusedDate, setFocusedDate] = useState<string>(anchorYmd);

  const flightRangeSet = useMemo(() => {
    if (flightBooked === 'Yes' && draftSchedule.landDate && draftSchedule.returnDate) {
      return new Set(enumerateIsoRange(draftSchedule.landDate, draftSchedule.returnDate));
    }
    return new Set<string>();
  }, [flightBooked, draftSchedule.landDate, draftSchedule.returnDate]);

  const manualSelectedSet = useMemo(
    () => new Set(draftWorkspace.selectedDates),
    [draftWorkspace.selectedDates]
  );

  const hotelsByDate = useMemo(() => {
    const map = new Map<
      string,
      Array<{ booking: HotelBooking; role: 'check-in' | 'stay' | 'check-out' }>
    >();
    const pushEntry = (
      ymd: string,
      booking: HotelBooking,
      role: 'check-in' | 'stay' | 'check-out'
    ) => {
      const list = map.get(ymd) ?? [];
      list.push({ booking, role });
      map.set(ymd, list);
    };

    for (const b of draftWorkspace.hotelBookings) {
      if (!b.checkIn && !b.checkOut) continue;
      if (b.checkIn && !b.checkOut) {
        pushEntry(b.checkIn, b, 'check-in');
        continue;
      }
      if (!b.checkIn && b.checkOut) {
        pushEntry(b.checkOut, b, 'check-out');
        continue;
      }
      const range = enumerateIsoRange(b.checkIn, b.checkOut);
      range.forEach((ymd, idx) => {
        if (idx === 0) pushEntry(ymd, b, 'check-in');
        else if (idx === range.length - 1) pushEntry(ymd, b, 'check-out');
        else pushEntry(ymd, b, 'stay');
      });
    }
    return map;
  }, [draftWorkspace.hotelBookings]);

  const workbookItemsByDate = useMemo(() => {
    const map = new Map<string, WorkbookCustomItem[]>();
    for (const item of draftWorkspace.workbookItems) {
      if (!item.date) continue;
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [draftWorkspace.workbookItems]);

  const monthCells = useMemo(
    () => buildMonthGrid(viewMonth.year, viewMonth.month0),
    [viewMonth]
  );

  const monthHeading = useMemo(() => {
    const dt = new Date(Date.UTC(viewMonth.year, viewMonth.month0, 1));
    return dt.toLocaleDateString('en-US', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    });
  }, [viewMonth]);

  const focusedPlan: DayPlanEntry = draftWorkspace.dayPlans[focusedDate] ?? {
    date: focusedDate,
    title: '',
    morning: '',
    afternoon: '',
    evening: '',
    notes: '',
    conciergeComment: '',
  };
  const focusedHotels = hotelsByDate.get(focusedDate) ?? [];
  const focusedItems = workbookItemsByDate.get(focusedDate) ?? [];
  const isFocusedInFlight = flightRangeSet.has(focusedDate);
  const isFocusedManual = manualSelectedSet.has(focusedDate);

  const jumpToDate = (ymd: string) => {
    const p = parseIsoYmd(ymd);
    if (!p) return;
    setViewMonth({ year: p.year, month0: p.month - 1 });
    setFocusedDate(ymd);
  };

  const toggleManualSelectedDay = (ymd: string) => {
    playSoftClick(soundEnabled);
    commitWorkspaceEdit((prev) => {
      const exists = prev.selectedDates.includes(ymd);
      const nextDates = exists
        ? prev.selectedDates.filter((d) => d !== ymd)
        : [...prev.selectedDates, ymd].sort();
      return { ...prev, selectedDates: nextDates };
    });
  };

  const updateFocusedDayPlan = (patch: Partial<Omit<DayPlanEntry, 'date'>>) => {
    commitWorkspaceEdit((prev) => {
      const current = prev.dayPlans[focusedDate] ?? {
        date: focusedDate,
        title: '',
        morning: '',
        afternoon: '',
        evening: '',
        notes: '',
        conciergeComment: '',
      };
      const updated: DayPlanEntry = { ...current, ...patch, date: focusedDate };
      const isEmpty =
        !updated.title.trim() &&
        !updated.morning.trim() &&
        !updated.afternoon.trim() &&
        !updated.evening.trim() &&
        !updated.notes.trim() &&
        !(updated.conciergeComment || '').trim();
      const nextPlans = { ...prev.dayPlans };
      if (isEmpty) {
        delete nextPlans[focusedDate];
      } else {
        nextPlans[focusedDate] = updated;
      }
      return { ...prev, dayPlans: nextPlans };
    });
  };

  const openNewHotelForm = () => {
    playSoftClick(soundEnabled);
    setHotelError(null);
    setEditingHotelId(null);
    setHotelDraft({
      hotelName: '',
      neighborhood: workspace.destination || '',
      checkIn:
        flightBooked === 'Yes' && draftSchedule.landDate ? draftSchedule.landDate : focusedDate,
      checkOut:
        flightBooked === 'Yes' && draftSchedule.returnDate ? draftSchedule.returnDate : '',
      confirmationCode: '',
      nightlyRate: '',
      status: 'Shortlisted',
      notes: '',
    });
    setHotelFormOpen(true);
  };

  const openEditHotelForm = (booking: HotelBooking) => {
    playSoftClick(soundEnabled);
    setHotelError(null);
    setEditingHotelId(booking.id);
    setHotelDraft({
      hotelName: booking.hotelName,
      neighborhood: booking.neighborhood,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      confirmationCode: booking.confirmationCode,
      nightlyRate: booking.nightlyRate,
      status: booking.status,
      notes: booking.notes,
    });
    setHotelFormOpen(true);
  };

  const handleSaveHotel = () => {
    setHotelError(null);
    if (!hotelDraft.hotelName.trim()) {
      setHotelError('Please enter a hotel or property name.');
      return;
    }
    if (
      hotelDraft.checkIn &&
      hotelDraft.checkOut &&
      hotelDraft.checkOut < hotelDraft.checkIn
    ) {
      setHotelError('Check-out date must be on or after check-in date.');
      return;
    }

    playSoftClick(soundEnabled);
    const cleaned: HotelBooking = {
      id: editingHotelId || createRequestId(),
      hotelName: hotelDraft.hotelName.trim(),
      neighborhood: hotelDraft.neighborhood.trim(),
      checkIn: hotelDraft.checkIn,
      checkOut: hotelDraft.checkOut,
      confirmationCode: hotelDraft.confirmationCode.trim(),
      nightlyRate: hotelDraft.nightlyRate.trim(),
      status: hotelDraft.status,
      notes: hotelDraft.notes.trim(),
    };

    commitWorkspaceEdit((prev) => {
      const exists = prev.hotelBookings.some((b) => b.id === cleaned.id);
      const nextBookings = exists
        ? prev.hotelBookings.map((b) => (b.id === cleaned.id ? cleaned : b))
        : [...prev.hotelBookings, cleaned];
      return { ...prev, hotelBookings: nextBookings };
    });

    setHotelFormOpen(false);
    setEditingHotelId(null);
  };

  const handleDeleteHotel = (id: string) => {
    playSoftClick(soundEnabled);
    commitWorkspaceEdit((prev) => ({
      ...prev,
      hotelBookings: prev.hotelBookings.filter((b) => b.id !== id),
    }));
  };

  const handleAddWorkbookItem = () => {
    if (!workbookDraft.title.trim()) return;
    playSoftClick(soundEnabled);
    const entry: WorkbookCustomItem = {
      id: createRequestId(),
      category: workbookDraft.category,
      title: workbookDraft.title.trim(),
      date: workbookDraft.date,
      details: workbookDraft.details.trim(),
    };
    commitWorkspaceEdit((prev) => ({
      ...prev,
      workbookItems: [...prev.workbookItems, entry],
    }));
    setWorkbookDraft((prev) => ({ ...prev, title: '', date: '', details: '' }));
  };

  const handleDeleteWorkbookItem = (id: string) => {
    playSoftClick(soundEnabled);
    commitWorkspaceEdit((prev) => ({
      ...prev,
      workbookItems: prev.workbookItems.filter((it) => it.id !== id),
    }));
  };

  const handleToggleChecklist = (id: string) => {
    playSoftClick(soundEnabled);
    commitWorkspaceEdit((prev) => ({
      ...prev,
      checklist: prev.checklist.map((c) => (c.id === id ? { ...c, done: !c.done } : c)),
    }));
  };

  const handleAddChecklistItem = () => {
    const label = newChecklistLabel.trim();
    if (!label) return;
    playSoftClick(soundEnabled);
    commitWorkspaceEdit((prev) => ({
      ...prev,
      checklist: [...prev.checklist, { id: createRequestId(), label, done: false }],
    }));
    setNewChecklistLabel('');
  };

  const handleDeleteChecklistItem = (id: string) => {
    playSoftClick(soundEnabled);
    commitWorkspaceEdit((prev) => ({
      ...prev,
      checklist: prev.checklist.filter((c) => c.id !== id),
    }));
  };

  return (
    <div className="py-5 border-b border-[#EFECE4] space-y-6">
      {/* Top Bar: Sync status + Editable Schedule Dates */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#1E3A8A]">
            <CalendarDays className="w-3.5 h-3.5" />
            Interactive Calendar, Concierge Comments &amp; Workbook Editor
          </span>
          <span className="text-stone-300">·</span>
          {saveState === 'saving' ? (
            <span className="inline-flex items-center gap-1 text-[#1E3A8A] font-medium">
              <Loader2 className="w-3 h-3 animate-spin" />
              Auto-saving changes...
            </span>
          ) : saveState === 'saved' ? (
            <span className="inline-flex items-center gap-1 text-[#0F766E] font-medium">
              <Check className="w-3 h-3" />
              Auto-synced to traveler calendar
            </span>
          ) : saveState === 'error' ? (
            <button
              type="button"
              onClick={() => void flushSave()}
              className="inline-flex items-center gap-1 text-[#B91C1C] font-medium underline underline-offset-4"
            >
              <RefreshCw className="w-3 h-3" />
              Sync failed — Retry
            </button>
          ) : (
            <span className="text-stone-500">
              Edits &amp; comments auto-sync to traveler&apos;s My Trips view
            </span>
          )}
        </div>

        {/* Editable Trip Window / Schedule Dates */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {flightBooked === 'Yes' ? (
            <>
              <label className="text-stone-500 whitespace-nowrap" htmlFor={`owner-land-${workspace.id}`}>
                Arrival:
              </label>
              <input
                id={`owner-land-${workspace.id}`}
                type="date"
                value={draftSchedule.landDate}
                onChange={(e) => {
                  const val = e.target.value;
                  commitScheduleEdit({ landDate: val });
                  if (val) jumpToDate(val);
                }}
                className="font-mono-tabular px-2.5 py-1 text-xs text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
              <label
                className="text-stone-500 whitespace-nowrap"
                htmlFor={`owner-return-${workspace.id}`}
              >
                Return:
              </label>
              <input
                id={`owner-return-${workspace.id}`}
                type="date"
                min={draftSchedule.landDate || undefined}
                value={draftSchedule.returnDate}
                onChange={(e) => commitScheduleEdit({ returnDate: e.target.value })}
                className="font-mono-tabular px-2.5 py-1 text-xs text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
            </>
          ) : (
            <>
              <label
                className="text-stone-500 whitespace-nowrap"
                htmlFor={`owner-month-${workspace.id}`}
              >
                Target:
              </label>
              <select
                id={`owner-month-${workspace.id}`}
                value={draftSchedule.travelMonth}
                onChange={(e) => commitScheduleEdit({ travelMonth: e.target.value })}
                className="px-2.5 py-1 text-xs text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              >
                <option value="">Month TBD</option>
                {MONTHS.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Target trip duration"
                value={draftSchedule.duration}
                onChange={(e) => commitScheduleEdit({ duration: e.target.value })}
                className="px-2.5 py-1 text-xs text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              >
                <option value="">Duration TBD</option>
                {DURATIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>

      {/* Calendar + Focused Day Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => {
                  playSoftClick(soundEnabled);
                  setViewMonth((prev) =>
                    prev.month0 === 0
                      ? { year: prev.year - 1, month0: 11 }
                      : { year: prev.year, month0: prev.month0 - 1 }
                  );
                }}
                className="p-1.5 text-stone-600 hover:text-[#18181B] bg-[#F7F5F0] border border-[#E4DFD5] rounded-lg"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-display text-base font-medium text-[#18181B] min-w-[140px] text-center">
                {monthHeading}
              </span>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => {
                  playSoftClick(soundEnabled);
                  setViewMonth((prev) =>
                    prev.month0 === 11
                      ? { year: prev.year + 1, month0: 0 }
                      : { year: prev.year, month0: prev.month0 + 1 }
                  );
                }}
                className="p-1.5 text-stone-600 hover:text-[#18181B] bg-[#F7F5F0] border border-[#E4DFD5] rounded-lg"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => jumpToDate(anchorYmd)}
                className="px-2.5 py-1 text-[11px] font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg whitespace-nowrap"
              >
                Jump to Trip Dates
              </button>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-[#F7F5F0] border border-[#E4DFD5] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  playSoftClick(soundEnabled);
                  setClickMode('inspect');
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  clickMode === 'inspect'
                    ? 'bg-white text-[#18181B] shadow-sm'
                    : 'text-stone-600 hover:text-[#18181B]'
                }`}
              >
                Inspect &amp; Comment
              </button>
              <button
                type="button"
                onClick={() => {
                  playSoftClick(soundEnabled);
                  setClickMode('select');
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  clickMode === 'select'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-stone-600 hover:text-[#18181B]'
                }`}
              >
                Toggle Days
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-stone-500 pb-1.5">
            {WEEKDAYS.map((wd) => (
              <div key={wd}>{wd}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {monthCells.map((cell) => {
              const isFocused = focusedDate === cell.ymd;
              const inFlight = flightRangeSet.has(cell.ymd);
              const inManual = manualSelectedSet.has(cell.ymd);
              const isSelected = inFlight || inManual;
              const dayHotels = hotelsByDate.get(cell.ymd) ?? [];
              const planObj = draftWorkspace.dayPlans[cell.ymd];
              const hasConciergeComment = Boolean(planObj?.conciergeComment?.trim());
              const hasPlan = Boolean(
                planObj &&
                  (planObj.title.trim() ||
                    planObj.morning.trim() ||
                    planObj.afternoon.trim() ||
                    planObj.evening.trim() ||
                    planObj.notes.trim())
              );
              const hasItems = (workbookItemsByDate.get(cell.ymd)?.length ?? 0) > 0;

              return (
                <button
                  key={cell.ymd}
                  type="button"
                  onClick={() => {
                    playSoftClick(soundEnabled);
                    setFocusedDate(cell.ymd);
                    if (!cell.inCurrentMonth) {
                      const p = parseIsoYmd(cell.ymd);
                      if (p) setViewMonth({ year: p.year, month0: p.month - 1 });
                    }
                    if (clickMode === 'select' && !flightRangeSet.has(cell.ymd)) {
                      toggleManualSelectedDay(cell.ymd);
                    }
                  }}
                  className={`min-h-[58px] p-1 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                    isFocused
                      ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                      : isSelected
                        ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1E3A8A] hover:border-[#1E3A8A]'
                        : hasConciergeComment
                          ? 'bg-[#F8FAFC] border-[#BFDBFE] text-[#18181B] hover:border-[#1E3A8A]'
                          : cell.inCurrentMonth
                            ? 'bg-white border-[#E4DFD5] text-[#18181B] hover:border-stone-400'
                            : 'bg-[#F7F5F0]/50 border-[#EFECE4] text-stone-400'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="font-mono-tabular text-[11px] font-semibold">
                      {cell.dayNum}
                    </span>
                    {isSelected && (
                      <span
                        className={`text-[9px] font-mono-tabular font-semibold ${
                          isFocused ? 'text-blue-100' : 'text-[#1E3A8A]'
                        }`}
                      >
                        {inFlight ? 'TRIP' : 'SEL'}
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5 w-full overflow-hidden">
                    {hasConciergeComment && (
                      <div
                        className={`text-[9px] font-mono-tabular font-semibold truncate ${
                          isFocused ? 'text-blue-100' : 'text-[#1E3A8A]'
                        }`}
                      >
                        Concierge
                      </div>
                    )}
                    {dayHotels.length > 0 && (
                      <div
                        className={`text-[9px] font-mono-tabular truncate ${
                          isFocused ? 'text-blue-100' : 'text-[#0F766E]'
                        }`}
                      >
                        {dayHotels[0].role === 'check-in'
                          ? 'Check-in'
                          : dayHotels[0].role === 'check-out'
                            ? 'Check-out'
                            : 'Hotel'}
                      </div>
                    )}
                    {(hasPlan || hasItems) && (
                      <div
                        className={`text-[9px] font-mono-tabular truncate ${
                          isFocused ? 'text-white/90' : 'text-stone-600'
                        }`}
                      >
                        {hasPlan ? 'Plan' : 'Item'}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-500">
            <span>TRIP = Flight Window</span>
            <span aria-hidden="true">·</span>
            <span>SEL = Selected Planning Day</span>
            <span aria-hidden="true">·</span>
            <span>Concierge = Owner Comment Added</span>
          </div>
        </div>

        {/* Focused Day Editor & Concierge Comment Panel */}
        <div className="lg:col-span-5 bg-[#F7F5F0]/60 border border-[#E4DFD5] rounded-xl p-4 space-y-3.5 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#E4DFD5]">
            <div>
              <div className="text-[11px] text-stone-500">Editing Calendar Day</div>
              <div className="font-display text-lg font-medium text-[#18181B] mt-0.5">
                {formatUtcFullDate(focusedDate)}
              </div>
              <div className="text-stone-600 mt-0.5">
                {isFocusedInFlight
                  ? 'Inside booked flight window'
                  : isFocusedManual
                    ? 'Selected planning day'
                    : 'Not selected yet'}
              </div>
            </div>

            {!isFocusedInFlight && (
              <button
                type="button"
                onClick={() => toggleManualSelectedDay(focusedDate)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  isFocusedManual
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white text-[#18181B] border-[#D6CFC2] hover:bg-[#EDE9E0]'
                }`}
              >
                {isFocusedManual ? (
                  <>
                    <Check className="w-3 h-3" />
                    Selected
                  </>
                ) : (
                  <>
                    <Plus className="w-3 h-3" />
                    Select Day
                  </>
                )}
              </button>
            )}
          </div>

          {/* Concierge Comment / Update for This Specific Day */}
          <div className="bg-[#EFF6FF]/70 border border-[#BFDBFE] rounded-lg p-3 space-y-1.5">
            <label
              htmlFor={`concierge-day-comment-${workspace.id}`}
              className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1E3A8A]"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Concierge Update / Comment for This Day (Visible to traveler)
            </label>
            <textarea
              id={`concierge-day-comment-${workspace.id}`}
              rows={2}
              maxLength={800}
              value={focusedPlan.conciergeComment || ''}
              onChange={(e) => updateFocusedDayPlan({ conciergeComment: e.target.value })}
              placeholder="Add timing suggestions, transit tips, or reservations for this day..."
              className="w-full px-2.5 py-1.5 text-xs text-[#18181B] bg-white border border-[#BFDBFE] rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>

          {focusedHotels.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-stone-500">Hotels on This Date</div>
              {focusedHotels.map(({ booking, role }) => (
                <div
                  key={`${booking.id}-${role}`}
                  className="bg-white border border-[#E4DFD5] rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#18181B] truncate">{booking.hotelName}</div>
                    <div className="text-stone-600">
                      {role === 'check-in'
                        ? 'Check-in'
                        : role === 'check-out'
                          ? 'Check-out'
                          : 'Overnight stay'}
                      {booking.confirmationCode ? ` · Ref ${booking.confirmationCode}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditHotelForm(booking)}
                    className="text-[11px] font-medium text-[#1E3A8A] underline underline-offset-4 shrink-0"
                  >
                    Edit
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Day Itinerary Editor */}
          <div className="space-y-2 pt-1">
            <div className="text-[11px] font-medium text-stone-500">
              Shared Day Itinerary &amp; Notes
            </div>
            <input
              type="text"
              aria-label="Day theme or neighborhood"
              value={focusedPlan.title}
              onChange={(e) => updateFocusedDayPlan({ title: e.target.value })}
              placeholder="Day theme or neighborhood (e.g., Gion & Higashiyama)"
              className="w-full px-2.5 py-1.5 text-xs text-[#18181B] bg-white border border-[#D6CFC2] rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />
            <input
              type="text"
              aria-label="Morning itinerary"
              value={focusedPlan.morning}
              onChange={(e) => updateFocusedDayPlan({ morning: e.target.value })}
              placeholder="Morning plan..."
              className="w-full px-2.5 py-1.5 text-xs text-[#18181B] bg-white border border-[#D6CFC2] rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />
            <input
              type="text"
              aria-label="Afternoon itinerary"
              value={focusedPlan.afternoon}
              onChange={(e) => updateFocusedDayPlan({ afternoon: e.target.value })}
              placeholder="Afternoon plan..."
              className="w-full px-2.5 py-1.5 text-xs text-[#18181B] bg-white border border-[#D6CFC2] rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />
            <input
              type="text"
              aria-label="Evening itinerary"
              value={focusedPlan.evening}
              onChange={(e) => updateFocusedDayPlan({ evening: e.target.value })}
              placeholder="Evening & dining..."
              className="w-full px-2.5 py-1.5 text-xs text-[#18181B] bg-white border border-[#D6CFC2] rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />
            <textarea
              rows={2}
              aria-label="Day notes"
              value={focusedPlan.notes}
              onChange={(e) => updateFocusedDayPlan({ notes: e.target.value })}
              placeholder="Shared day notes or booking reminders..."
              className="w-full px-2.5 py-1.5 text-xs text-[#18181B] bg-white border border-[#D6CFC2] rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>

          {focusedItems.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[#E4DFD5]">
              <div className="text-[11px] font-medium text-stone-500">Scheduled Workbook Items</div>
              {focusedItems.map((item) => (
                <div key={item.id} className="bg-white border border-[#E4DFD5] rounded-lg px-3 py-2">
                  <div className="font-medium text-[#18181B]">
                    {item.category} · {item.title}
                  </div>
                  {item.details && <div className="text-stone-600 mt-0.5">{item.details}</div>}
                </div>
              ))}
            </div>
          )}

          {draftWorkspace.selectedDates.length > 0 && (
            <div className="pt-2 border-t border-[#E4DFD5]">
              <div className="text-[11px] font-medium text-stone-500 mb-1.5">
                Manually Selected Days ({draftWorkspace.selectedDates.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[...draftWorkspace.selectedDates].sort().map((ymd) => (
                  <button
                    key={ymd}
                    type="button"
                    onClick={() => jumpToDate(ymd)}
                    className="font-mono-tabular px-2 py-0.5 text-[11px] text-[#1E3A8A] bg-white hover:bg-[#EFF6FF] border border-[#BFDBFE] rounded"
                  >
                    {formatUtcShortDate(ymd)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Overall Concierge Calendar Update + Shared Traveler Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-3 border-t border-[#EFECE4] text-xs">
        <div>
          <label
            htmlFor={`concierge-cal-note-${workspace.id}`}
            className="block text-[11px] uppercase tracking-wider text-[#1E3A8A] font-medium mb-1"
          >
            Concierge Calendar Update (Visible to traveler)
          </label>
          <textarea
            id={`concierge-cal-note-${workspace.id}`}
            rows={3}
            maxLength={2000}
            value={draftWorkspace.conciergeCalendarNote || ''}
            onChange={(e) =>
              commitWorkspaceEdit((prev) => ({
                ...prev,
                conciergeCalendarNote: e.target.value,
              }))
            }
            placeholder="Overall calendar update, pacing guidance, or suggested hotel split..."
            className="w-full px-3 py-2 text-xs text-[#18181B] bg-[#EFF6FF]/50 border border-[#BFDBFE] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
          />
        </div>

        <div>
          <label
            htmlFor={`shared-notes-${workspace.id}`}
            className="block text-[11px] uppercase tracking-wider text-stone-500 mb-1"
          >
            Traveler&apos;s Trip Notes (Editable)
          </label>
          <textarea
            id={`shared-notes-${workspace.id}`}
            rows={3}
            maxLength={4000}
            value={draftWorkspace.generalNotes}
            onChange={(e) =>
              commitWorkspaceEdit((prev) => ({ ...prev, generalNotes: e.target.value }))
            }
            placeholder="Shared trip notes..."
            className="w-full px-3 py-2 text-xs text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
          />
        </div>

        <div>
          <label
            htmlFor={`shared-questions-${workspace.id}`}
            className="block text-[11px] uppercase tracking-wider text-stone-500 mb-1"
          >
            Traveler Questions / Follow-Ups
          </label>
          <textarea
            id={`shared-questions-${workspace.id}`}
            rows={3}
            maxLength={4000}
            value={draftWorkspace.conciergeQuestions}
            onChange={(e) =>
              commitWorkspaceEdit((prev) => ({ ...prev, conciergeQuestions: e.target.value }))
            }
            placeholder="Traveler questions or follow-ups..."
            className="w-full px-3 py-2 text-xs text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
          />
        </div>
      </div>

      {/* Hotel Bookings Editor */}
      <div className="pt-3 border-t border-[#EFECE4] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] uppercase tracking-wider text-stone-500">
            Hotel Bookings ({draftWorkspace.hotelBookings.length})
          </div>
          {!hotelFormOpen && (
            <button
              type="button"
              onClick={openNewHotelForm}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Hotel to Calendar
            </button>
          )}
        </div>

        {hotelFormOpen && (
          <div className="bg-[#F7F5F0] border border-[#D6CFC2] rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#18181B]">
                {editingHotelId ? 'Edit Hotel Booking' : 'Add Hotel Booking'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setHotelFormOpen(false);
                  setEditingHotelId(null);
                }}
                aria-label="Close hotel form"
                className="text-stone-500 hover:text-[#18181B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Hotel / Property Name *"
                value={hotelDraft.hotelName}
                onChange={(e) => setHotelDraft((p) => ({ ...p, hotelName: e.target.value }))}
                className="px-3 py-1.5 bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
              <input
                type="text"
                placeholder="Neighborhood / Area"
                value={hotelDraft.neighborhood}
                onChange={(e) => setHotelDraft((p) => ({ ...p, neighborhood: e.target.value }))}
                className="px-3 py-1.5 bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
              <select
                value={hotelDraft.status}
                onChange={(e) =>
                  setHotelDraft((p) => ({
                    ...p,
                    status: e.target.value as HotelBookingStatus,
                  }))
                }
                className="px-3 py-1.5 bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              >
                {HOTEL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Hotel check-in date"
                value={hotelDraft.checkIn}
                onChange={(e) => setHotelDraft((p) => ({ ...p, checkIn: e.target.value }))}
                className="font-mono-tabular px-3 py-1.5 bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
              <input
                type="date"
                aria-label="Hotel check-out date"
                min={hotelDraft.checkIn || undefined}
                value={hotelDraft.checkOut}
                onChange={(e) => setHotelDraft((p) => ({ ...p, checkOut: e.target.value }))}
                className="font-mono-tabular px-3 py-1.5 bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
              <input
                type="text"
                placeholder="Nightly rate / Conf #"
                value={hotelDraft.confirmationCode}
                onChange={(e) => setHotelDraft((p) => ({ ...p, confirmationCode: e.target.value }))}
                className="font-mono-tabular px-3 py-1.5 bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
              <input
                type="text"
                placeholder="Room notes / Concierge perks..."
                value={hotelDraft.notes}
                onChange={(e) => setHotelDraft((p) => ({ ...p, notes: e.target.value }))}
                className="sm:col-span-2 lg:col-span-3 px-3 py-1.5 bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>
            {hotelError && <p className="text-[#B91C1C] font-medium">{hotelError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setHotelFormOpen(false);
                  setEditingHotelId(null);
                }}
                className="px-3 py-1.5 bg-white border border-[#D6CFC2] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveHotel}
                className="px-3.5 py-1.5 text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg"
              >
                {editingHotelId ? 'Update Hotel' : 'Save Hotel'}
              </button>
            </div>
          </div>
        )}

        {draftWorkspace.hotelBookings.length > 0 && (
          <div className="divide-y divide-[#EFECE4] border border-[#E4DFD5] rounded-xl overflow-hidden">
            {draftWorkspace.hotelBookings.map((b) => {
              const stayNights = calcUtcNights(b.checkIn, b.checkOut);
              const StatusIcon =
                b.status === 'Confirmed' ? Check : b.status === 'Reserved' ? Clock : Bookmark;
              return (
                <div
                  key={b.id}
                  className="px-4 py-3 bg-[#F7F5F0]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#18181B]">{b.hotelName}</span>
                      <span className="text-stone-400">·</span>
                      <span className="inline-flex items-center gap-1 font-medium text-[#1E3A8A]">
                        <StatusIcon className="w-3 h-3" />
                        {b.status}
                      </span>
                      {b.neighborhood && (
                        <>
                          <span className="text-stone-400">·</span>
                          <span className="text-stone-600">{b.neighborhood}</span>
                        </>
                      )}
                    </div>
                    <div className="font-mono-tabular text-stone-600 mt-0.5">
                      {b.checkIn ? formatUtcShortDate(b.checkIn) : 'Check-in TBD'} →{' '}
                      {b.checkOut ? formatUtcShortDate(b.checkOut) : 'Check-out TBD'}
                      {stayNights !== null && stayNights > 0
                        ? ` (${stayNights} ${stayNights === 1 ? 'night' : 'nights'})`
                        : ''}
                      {b.confirmationCode ? ` · Ref ${b.confirmationCode}` : ''}
                      {b.nightlyRate ? ` · ${b.nightlyRate}` : ''}
                    </div>
                    {b.notes && <div className="text-stone-600 mt-0.5">{b.notes}</div>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {b.checkIn && (
                      <button
                        type="button"
                        onClick={() => jumpToDate(b.checkIn)}
                        className="text-xs font-medium text-[#1E3A8A] underline underline-offset-4 whitespace-nowrap"
                      >
                        Calendar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditHotelForm(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white border border-[#D6CFC2] rounded-lg hover:bg-[#F7F5F0]"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHotel(b.id)}
                      aria-label={`Remove ${b.hotelName}`}
                      className="p-1 text-stone-400 hover:text-[#B91C1C]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Workbook Entries & Checklist Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-3 border-t border-[#EFECE4] text-xs">
        <div className="space-y-2.5">
          <div className="text-[11px] uppercase tracking-wider text-stone-500">
            Workbook Entries ({draftWorkspace.workbookItems.length})
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-[#F7F5F0]/70 border border-[#E4DFD5] rounded-xl p-3">
            <select
              aria-label="Workbook item category"
              value={workbookDraft.category}
              onChange={(e) =>
                setWorkbookDraft((p) => ({ ...p, category: e.target.value as WorkbookCategory }))
              }
              className="sm:col-span-4 px-2.5 py-1.5 bg-white border border-[#D6CFC2] rounded-lg"
            >
              {WORKBOOK_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Workbook item date"
              value={workbookDraft.date}
              onChange={(e) => setWorkbookDraft((p) => ({ ...p, date: e.target.value }))}
              className="sm:col-span-4 font-mono-tabular px-2.5 py-1.5 bg-white border border-[#D6CFC2] rounded-lg"
            />
            <button
              type="button"
              disabled={!workbookDraft.title.trim()}
              onClick={handleAddWorkbookItem}
              className="sm:col-span-4 inline-flex items-center justify-center gap-1 px-3 py-1.5 font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-40 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Entry
            </button>
            <input
              type="text"
              placeholder="Title (e.g., Nozomi Shinkansen / Restaurant)"
              value={workbookDraft.title}
              onChange={(e) => setWorkbookDraft((p) => ({ ...p, title: e.target.value }))}
              className="sm:col-span-6 px-2.5 py-1.5 bg-white border border-[#D6CFC2] rounded-lg"
            />
            <input
              type="text"
              placeholder="Details / time / booking notes"
              value={workbookDraft.details}
              onChange={(e) => setWorkbookDraft((p) => ({ ...p, details: e.target.value }))}
              className="sm:col-span-6 px-2.5 py-1.5 bg-white border border-[#D6CFC2] rounded-lg"
            />
          </div>

          {draftWorkspace.workbookItems.length > 0 && (
            <div className="divide-y divide-[#EFECE4] border border-[#E4DFD5] rounded-xl overflow-hidden">
              {draftWorkspace.workbookItems.map((item) => (
                <div
                  key={item.id}
                  className="px-3.5 py-2.5 bg-white flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-stone-500">
                      <span className="font-medium text-[#1E3A8A]">{item.category}</span>
                      {item.date && (
                        <>
                          <span>·</span>
                          <button
                            type="button"
                            onClick={() => jumpToDate(item.date)}
                            className="font-mono-tabular hover:text-[#1E3A8A] underline underline-offset-4"
                          >
                            {formatUtcShortDate(item.date)}
                          </button>
                        </>
                      )}
                    </div>
                    <div className="font-medium text-[#18181B] mt-0.5">{item.title}</div>
                    {item.details && <div className="text-stone-600 mt-0.5">{item.details}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteWorkbookItem(item.id)}
                    aria-label={`Remove ${item.title}`}
                    className="p-1 text-stone-400 hover:text-[#B91C1C]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          <div className="text-[11px] uppercase tracking-wider text-stone-500">
            Traveler Checklist ({draftWorkspace.checklist.filter((c) => c.done).length}/
            {draftWorkspace.checklist.length} done)
          </div>
          <div className="border border-[#E4DFD5] rounded-xl divide-y divide-[#EFECE4] overflow-hidden bg-white">
            {draftWorkspace.checklist.map((c) => (
              <div key={c.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleChecklist(c.id)}
                  className="flex items-center gap-2 text-left text-stone-700 hover:text-[#1E3A8A]"
                >
                  {c.done ? (
                    <CheckSquare className="w-3.5 h-3.5 text-[#1E3A8A] shrink-0" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  )}
                  <span className={c.done ? 'line-through text-stone-400' : ''}>{c.label}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteChecklistItem(c.id)}
                  aria-label={`Delete ${c.label}`}
                  className="p-1 text-stone-400 hover:text-[#B91C1C]"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newChecklistLabel}
              onChange={(e) => setNewChecklistLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddChecklistItem();
                }
              }}
              placeholder="Add checklist item for traveler..."
              aria-label="Add checklist item for traveler"
              className="flex-1 px-3 py-1.5 bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
            <button
              type="button"
              disabled={!newChecklistLabel.trim()}
              onClick={handleAddChecklistItem}
              className="px-3 py-1.5 font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-40 rounded-lg whitespace-nowrap"
            >
              Add Task
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
