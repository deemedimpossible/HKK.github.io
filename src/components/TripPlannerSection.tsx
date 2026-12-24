import { doc, onSnapshot, Timestamp } from 'firebase/firestore';
import {
  ArrowRight,
  Bookmark,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  Hotel,
  Loader2,
  MessageSquare,
  Minimize2,
  NotebookPen,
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
  loadStandaloneWorkspace,
  normalizeWorkspace,
  saveStandaloneWorkspace,
  type DayPlanEntry,
  type HotelBooking,
  type HotelBookingStatus,
  type SubmittedRequest,
  type TripWorkspace,
  type WorkbookCategory,
  type WorkbookCustomItem,
} from '../data/requestHistory';
import { BUDGET_TIERS, MONTHS } from '../data/travelForm';
import { db } from '../firebase';
import {
  DEFAULT_CAD_RATES,
  formatCurrencyValue,
  formatRawBudgetValue,
  formatTierDisplay,
  roundNiceCurrencyAmount,
  type CurrencyCode,
} from '../utils/currency';
import { playSoftClick } from '../utils/sound';
import { syncTripWorkspaceToFirestore } from '../utils/submitForm';

interface TripPlannerSectionProps {
  requests: SubmittedRequest[];
  selectedTripId: string;
  soundEnabled: boolean;
  currency?: CurrencyCode;
  exchangeRates?: Record<CurrencyCode, number>;
  onSelectTripId: (id: string) => void;
  onUpdateRequest: (updated: SubmittedRequest) => void;
  onProceedWithDates?: (startYmd: string, endYmd: string, trip?: SubmittedRequest) => void;
  onClose?: () => void;
}

type PlannerTab = 'calendar' | 'hotels' | 'workbook';
type CalendarClickMode = 'inspect' | 'select';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WORKBOOK_CATEGORIES: WorkbookCategory[] = [
  'Flight & Transit',
  'Dining',
  'Activities',
  'Logistics',
  'Other',
];
const HOTEL_STATUSES: HotelBookingStatus[] = ['Shortlisted', 'Reserved', 'Confirmed'];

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

function todayIsoYmd(): string {
  const now = new Date();
  return toIsoYmd(now.getFullYear(), now.getMonth(), now.getDate());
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

function formatUtcZoomDate(ymd: string): string {
  const p = parseIsoYmd(ymd);
  if (!p) return ymd || '—';
  const dt = new Date(Date.UTC(p.year, p.month - 1, p.day));
  return dt.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function deriveDurationFromDayCount(days: number): string {
  if (days <= 6) return '0-6 days';
  if (days <= 14) return '7-14 days';
  if (days <= 21) return '15-21 days';
  if (days <= 28) return '22-28 days';
  return '29+ days';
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

interface CalendarCell {
  ymd: string;
  dayNum: number;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, month0: number): CalendarCell[] {
  const firstWeekday = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  const totalCells = firstWeekday + daysInMonth > 35 ? 42 : 35;
  const startMs = Date.UTC(year, month0, 1 - firstWeekday);

  const cells: CalendarCell[] = [];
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

function resolveAnchorYmd(trip: SubmittedRequest | null, workspace: TripWorkspace): string {
  if (trip?.form.flightBooked === 'Yes' && parseIsoYmd(trip.form.landDate)) {
    return trip.form.landDate;
  }
  const bookedCheckIn = workspace.hotelBookings.find((b) => parseIsoYmd(b.checkIn))?.checkIn;
  if (bookedCheckIn) return bookedCheckIn;
  const sortedManual = [...workspace.selectedDates].sort();
  if (sortedManual.length > 0 && parseIsoYmd(sortedManual[0])) {
    return sortedManual[0];
  }
  if (trip?.form.travelMonth) {
    const idx = MONTHS.findIndex(
      (m) => m.name.toLowerCase() === trip.form.travelMonth.trim().toLowerCase()
    );
    if (idx !== -1) {
      const now = new Date();
      const targetYear = idx < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear();
      return toIsoYmd(targetYear, idx, 1);
    }
  }
  return todayIsoYmd();
}

export function TripPlannerSection({
  requests,
  selectedTripId,
  soundEnabled,
  currency = 'CAD',
  exchangeRates = DEFAULT_CAD_RATES,
  onSelectTripId,
  onUpdateRequest,
  onProceedWithDates,
  onClose,
}: TripPlannerSectionProps) {
  const [standaloneWorkspace, setStandaloneWorkspace] = useState<TripWorkspace>(() =>
    loadStandaloneWorkspace()
  );
  const [activeTab, setActiveTab] = useState<PlannerTab>('calendar');
  const [clickMode, setClickMode] = useState<CalendarClickMode>('inspect');
  const [calendarZoomed, setCalendarZoomed] = useState(false);
  const [movedForwardRange, setMovedForwardRange] = useState<string | null>(null);
  const [copiedWorkbook, setCopiedWorkbook] = useState(false);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const syncTimerRef = useRef<number | null>(null);
  const pendingSyncRef = useRef<{ trip: SubmittedRequest; workspace: TripWorkspace } | null>(
    null
  );
  const lastSyncedSigRef = useRef<Record<string, string>>({});
  const lastAnchoredTripIdRef = useRef<string | null>(null);
  const activeTripRef = useRef<SubmittedRequest | null>(null);
  const onUpdateRequestRef = useRef(onUpdateRequest);
  onUpdateRequestRef.current = onUpdateRequest;

  const activeTrip = useMemo(() => {
    if (requests.length === 0) return null;
    return requests.find((r) => r.id === selectedTripId) ?? requests[0];
  }, [requests, selectedTripId]);
  activeTripRef.current = activeTrip;

  const noFlightBooked = !activeTrip || activeTrip.form.flightBooked === 'No';
  const effectiveClickMode: CalendarClickMode = noFlightBooked ? 'select' : clickMode;

  const workspace = useMemo(
    () => (activeTrip ? normalizeWorkspace(activeTrip.workspace) : standaloneWorkspace),
    [activeTrip, standaloneWorkspace]
  );

  const anchorYmd = useMemo(
    () => resolveAnchorYmd(activeTrip, workspace),
    [activeTrip, workspace]
  );

  const [viewMonth, setViewMonth] = useState<{ year: number; month0: number }>(() => {
    const p = parseIsoYmd(anchorYmd);
    if (p) return { year: p.year, month0: p.month - 1 };
    const now = new Date();
    return { year: now.getFullYear(), month0: now.getMonth() };
  });
  const [focusedDate, setFocusedDate] = useState<string>(anchorYmd);
  const [rangeAnchorDate, setRangeAnchorDate] = useState<string | null>(null);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  // Re-anchor calendar view only when switching to a different trip
  useEffect(() => {
    const tripKey = activeTrip?.id ?? '__standalone__';
    if (lastAnchoredTripIdRef.current === tripKey) return;
    lastAnchoredTripIdRef.current = tripKey;
    setRangeAnchorDate(null);
    setHoveredDate(null);
    const p = parseIsoYmd(anchorYmd);
    if (p) {
      setViewMonth({ year: p.year, month0: p.month - 1 });
      setFocusedDate(anchorYmd);
    }
  }, [activeTrip?.id, anchorYmd]);

  const computeWorkspaceSig = (trip: SubmittedRequest, ws: TripWorkspace): string =>
    JSON.stringify({
      ref: trip.referenceCode,
      dest: trip.form.destination,
      name: trip.form.travelerName || '',
      contact: trip.form.travelerContact || '',
      selectedDates: ws.selectedDates,
      hotelBookings: ws.hotelBookings,
      dayPlans: ws.dayPlans,
      generalNotes: ws.generalNotes,
      conciergeQuestions: ws.conciergeQuestions,
      conciergeCalendarNote: ws.conciergeCalendarNote || '',
      workbookItems: ws.workbookItems,
      checklist: ws.checklist,
    });

  const runSync = async (trip: SubmittedRequest, targetWorkspace: TripWorkspace) => {
    const sig = computeWorkspaceSig(trip, targetWorkspace);
    setSyncState('syncing');
    try {
      await syncTripWorkspaceToFirestore(trip, targetWorkspace, 'traveler');
      lastSyncedSigRef.current[trip.id] = sig;
      setSyncState('synced');
    } catch {
      setSyncState('error');
    }
  };

  const flushPendingSync = () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const pending = pendingSyncRef.current;
    if (pending) {
      pendingSyncRef.current = null;
      void runSync(pending.trip, pending.workspace);
    }
  };

  useEffect(() => {
    const onPageHide = () => flushPendingSync();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      flushPendingSync();
    };
  }, []);

  // Auto-sync on trip selection if workspace has local content not yet synced in this session
  useEffect(() => {
    flushPendingSync();
    if (!activeTrip) {
      setSyncState('idle');
      return;
    }
    const ws = normalizeWorkspace(activeTrip.workspace);
    const sig = computeWorkspaceSig(activeTrip, ws);
    if (lastSyncedSigRef.current[activeTrip.id] === sig) {
      setSyncState('synced');
      return;
    }
    const hasCustomContent =
      ws.selectedDates.length > 0 ||
      ws.hotelBookings.length > 0 ||
      Object.keys(ws.dayPlans).length > 0 ||
      ws.generalNotes.trim().length > 0 ||
      ws.conciergeQuestions.trim().length > 0 ||
      ws.workbookItems.length > 0;
    if (hasCustomContent) {
      void runSync(activeTrip, ws);
    } else {
      lastSyncedSigRef.current[activeTrip.id] = sig;
      setSyncState('idle');
    }
  }, [activeTrip?.id]);

  // Listen in real time for Concierge calendar edits & day comments on the active trip
  useEffect(() => {
    if (!activeTrip?.referenceCode) return;
    const safeRefBase = activeTrip.referenceCode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    const safeRef = safeRefBase.length >= 4 ? safeRefBase : `${safeRefBase}0000`.slice(0, 4);

    const unsub = onSnapshot(
      doc(db, 'concierge_calendar_updates', safeRef),
      (docSnap) => {
        if (!docSnap.exists()) return;
        if (syncTimerRef.current !== null || pendingSyncRef.current !== null) return;
        const latestTrip = activeTripRef.current;
        if (!latestTrip || latestTrip.referenceCode !== activeTrip.referenceCode) return;

        const data = docSnap.data();
        const tsVal = data.updatedAt;
        const remoteMs =
          tsVal instanceof Timestamp
            ? tsVal.toMillis()
            : tsVal && typeof tsVal === 'object' && 'toMillis' in tsVal && typeof tsVal.toMillis === 'function'
              ? (tsVal as { toMillis: () => number }).toMillis()
              : 0;
        if (!remoteMs) return;

        const remoteIso = new Date(remoteMs).toISOString();
        const currentWs = normalizeWorkspace(latestTrip.workspace);
        if (currentWs.conciergeUpdatedAt === remoteIso) return;

        const localUpdatedMs = Date.parse(latestTrip.updatedAt || '');
        const hasNewerConciergeUpdate =
          !Number.isFinite(localUpdatedMs) || remoteMs > localUpdatedMs;

        const remoteDayPlansList: DayPlanEntry[] = Array.isArray(data.dayPlans)
          ? data.dayPlans
              .filter((dp): dp is Record<string, unknown> => Boolean(dp && typeof dp === 'object'))
              .map((dp) => ({
                date: String(dp.date || ''),
                title: String(dp.title || ''),
                morning: String(dp.morning || ''),
                afternoon: String(dp.afternoon || ''),
                evening: String(dp.evening || ''),
                notes: String(dp.notes || ''),
                conciergeComment: String(dp.conciergeComment || ''),
              }))
              .filter((dp) => Boolean(dp.date))
          : [];

        const remoteDayPlansRecord: Record<string, DayPlanEntry> = {};
        remoteDayPlansList.forEach((dp) => {
          remoteDayPlansRecord[dp.date] = dp;
        });

        const remoteHotels: HotelBooking[] = Array.isArray(data.hotelBookings)
          ? data.hotelBookings
              .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
              .map((b, idx) => ({
                id: String(b.id || `hotel-${idx}`),
                hotelName: String(b.hotelName || ''),
                neighborhood: String(b.neighborhood || ''),
                checkIn: String(b.checkIn || ''),
                checkOut: String(b.checkOut || ''),
                confirmationCode: String(b.confirmationCode || ''),
                nightlyRate: String(b.nightlyRate || ''),
                status:
                  b.status === 'Confirmed' || b.status === 'Reserved' ? b.status : 'Shortlisted',
                notes: String(b.notes || ''),
              }))
          : currentWs.hotelBookings;

        const remoteWorkbookItems: WorkbookCustomItem[] = Array.isArray(data.workbookItems)
          ? data.workbookItems
              .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
              .map((it, idx) => ({
                id: String(it.id || `item-${idx}`),
                category:
                  it.category === 'Flight & Transit' ||
                  it.category === 'Dining' ||
                  it.category === 'Activities' ||
                  it.category === 'Logistics'
                    ? it.category
                    : 'Other',
                title: String(it.title || ''),
                date: String(it.date || ''),
                details: String(it.details || ''),
              }))
          : currentWs.workbookItems;

        const remoteChecklist = Array.isArray(data.checklist)
          ? data.checklist
              .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
              .map((c, idx) => ({
                id: String(c.id || `chk-${idx}`),
                label: String(c.label || ''),
                done: Boolean(c.done),
              }))
          : currentWs.checklist;

        const remoteSelectedDates = Array.isArray(data.selectedDates)
          ? data.selectedDates.filter((d): d is string => typeof d === 'string')
          : currentWs.selectedDates;

        const mergedDayPlans: Record<string, DayPlanEntry> = hasNewerConciergeUpdate
          ? remoteDayPlansRecord
          : { ...currentWs.dayPlans };

        if (!hasNewerConciergeUpdate) {
          for (const [dateKey, remoteDp] of Object.entries(remoteDayPlansRecord)) {
            if (remoteDp.conciergeComment) {
              mergedDayPlans[dateKey] = {
                ...(mergedDayPlans[dateKey] ?? remoteDp),
                conciergeComment: remoteDp.conciergeComment,
              };
            }
          }
        }

        const mergedWorkspace: TripWorkspace = hasNewerConciergeUpdate
          ? {
              selectedDates: remoteSelectedDates,
              hotelBookings: remoteHotels,
              dayPlans: mergedDayPlans,
              generalNotes: String(data.generalNotes ?? currentWs.generalNotes),
              conciergeQuestions: String(data.conciergeQuestions ?? currentWs.conciergeQuestions),
              conciergeCalendarNote: String(data.conciergeCalendarNote ?? ''),
              conciergeUpdatedAt: remoteIso,
              workbookItems: remoteWorkbookItems,
              checklist: remoteChecklist,
            }
          : {
              ...currentWs,
              dayPlans: mergedDayPlans,
              conciergeCalendarNote: String(
                data.conciergeCalendarNote ?? currentWs.conciergeCalendarNote ?? ''
              ),
              conciergeUpdatedAt: remoteIso,
            };

        const updatedForm = hasNewerConciergeUpdate
          ? {
              ...latestTrip.form,
              landDate:
                typeof data.landDate === 'string' && data.landDate
                  ? data.landDate
                  : latestTrip.form.landDate,
              returnDate:
                typeof data.returnDate === 'string' && data.returnDate
                  ? data.returnDate
                  : latestTrip.form.returnDate,
              travelMonth:
                typeof data.travelMonth === 'string' && data.travelMonth
                  ? data.travelMonth
                  : latestTrip.form.travelMonth,
              duration:
                typeof data.duration === 'string' && data.duration
                  ? data.duration
                  : latestTrip.form.duration,
            }
          : latestTrip.form;

        const nextTrip: SubmittedRequest = {
          ...latestTrip,
          updatedAt: hasNewerConciergeUpdate ? remoteIso : latestTrip.updatedAt,
          form: updatedForm,
          workspace: mergedWorkspace,
        };

        lastSyncedSigRef.current[nextTrip.id] = computeWorkspaceSig(nextTrip, mergedWorkspace);
        onUpdateRequestRef.current(nextTrip);
        setSyncState('synced');
      },
      () => {
        // Ignore non-fatal snapshot read issues for travelers
      }
    );

    return () => unsub();
  }, [activeTrip?.id, activeTrip?.referenceCode]);

  const commitWorkspace = (updater: (prev: TripWorkspace) => TripWorkspace) => {
    const next = updater(workspace);
    if (activeTrip) {
      const updatedTrip: SubmittedRequest = {
        ...activeTrip,
        updatedAt: new Date().toISOString(),
        workspace: next,
      };
      onUpdateRequest(updatedTrip);

      pendingSyncRef.current = { trip: updatedTrip, workspace: next };
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
      setSyncState('syncing');
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        const pending = pendingSyncRef.current;
        if (pending) {
          pendingSyncRef.current = null;
          void runSync(pending.trip, pending.workspace);
        }
      }, 650);
    } else {
      setStandaloneWorkspace(next);
      saveStandaloneWorkspace(next);
    }
  };

  // Hotel Booking Form State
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

  // Workbook Custom Entry Form State
  const [workbookDraft, setWorkbookDraft] = useState<Omit<WorkbookCustomItem, 'id'>>({
    category: 'Activities',
    title: '',
    date: '',
    details: '',
  });
  const [newChecklistLabel, setNewChecklistLabel] = useState('');

  // Derived Sets for Calendar Highlighting
  const flightRangeDates = useMemo(() => {
    if (
      activeTrip?.form.flightBooked === 'Yes' &&
      activeTrip.form.landDate &&
      activeTrip.form.returnDate
    ) {
      return new Set(enumerateIsoRange(activeTrip.form.landDate, activeTrip.form.returnDate));
    }
    return new Set<string>();
  }, [activeTrip]);

  const manualSelectedSet = useMemo(
    () => new Set(workspace.selectedDates),
    [workspace.selectedDates]
  );

  const previewRangeSet = useMemo(() => {
    if (effectiveClickMode !== 'select' || !rangeAnchorDate) {
      return new Set<string>();
    }
    const endTarget = hoveredDate ?? rangeAnchorDate;
    const start = rangeAnchorDate <= endTarget ? rangeAnchorDate : endTarget;
    const end = rangeAnchorDate <= endTarget ? endTarget : rangeAnchorDate;
    return new Set(enumerateIsoRange(start, end));
  }, [effectiveClickMode, rangeAnchorDate, hoveredDate]);

  const sortedSelectedDates = useMemo(() => {
    return Array.from(new Set<string>([...flightRangeDates, ...manualSelectedSet])).sort();
  }, [flightRangeDates, manualSelectedSet]);

  const allSelectedDaysCount = sortedSelectedDates.length;

  const selectedWindow = useMemo(() => {
    if (sortedSelectedDates.length === 0) return null;
    const start = sortedSelectedDates[0];
    const end = sortedSelectedDates[sortedSelectedDates.length - 1];
    const nights = calcUtcNights(start, end);
    return { start, end, nights, count: sortedSelectedDates.length };
  }, [sortedSelectedDates]);

  const selectedRangeKey = selectedWindow ? `${selectedWindow.start}..${selectedWindow.end}` : '';

  useEffect(() => {
    if (sortedSelectedDates.length === 0 && calendarZoomed) {
      setCalendarZoomed(false);
    }
  }, [sortedSelectedDates.length, calendarZoomed]);

  useEffect(() => {
    setMovedForwardRange(null);
  }, [activeTrip?.id, selectedRangeKey]);

  const hotelsByDate = useMemo(() => {
    const map = new Map<string, Array<{ booking: HotelBooking; role: 'check-in' | 'stay' | 'check-out' }>>();
    const pushEntry = (ymd: string, booking: HotelBooking, role: 'check-in' | 'stay' | 'check-out') => {
      const existing = map.get(ymd) ?? [];
      existing.push({ booking, role });
      map.set(ymd, existing);
    };

    for (const booking of workspace.hotelBookings) {
      if (!booking.checkIn && !booking.checkOut) continue;
      if (booking.checkIn && !booking.checkOut) {
        pushEntry(booking.checkIn, booking, 'check-in');
        continue;
      }
      if (!booking.checkIn && booking.checkOut) {
        pushEntry(booking.checkOut, booking, 'check-out');
        continue;
      }
      const range = enumerateIsoRange(booking.checkIn, booking.checkOut);
      range.forEach((ymd, idx) => {
        if (idx === 0) pushEntry(ymd, booking, 'check-in');
        else if (idx === range.length - 1) pushEntry(ymd, booking, 'check-out');
        else pushEntry(ymd, booking, 'stay');
      });
    }
    return map;
  }, [workspace.hotelBookings]);

  const workbookItemsByDate = useMemo(() => {
    const map = new Map<string, WorkbookCustomItem[]>();
    for (const item of workspace.workbookItems) {
      if (!item.date) continue;
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [workspace.workbookItems]);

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

  const focusedDayPlan: DayPlanEntry = workspace.dayPlans[focusedDate] ?? {
    date: focusedDate,
    title: '',
    morning: '',
    afternoon: '',
    evening: '',
    notes: '',
  };

  const focusedDayHotels = hotelsByDate.get(focusedDate) ?? [];
  const focusedDayItems = workbookItemsByDate.get(focusedDate) ?? [];
  const isFocusedInFlight = flightRangeDates.has(focusedDate);
  const isFocusedManual = manualSelectedSet.has(focusedDate);

  const toggleManualSelectedDay = (ymd: string) => {
    playSoftClick(soundEnabled);
    commitWorkspace((prev) => {
      const exists = prev.selectedDates.includes(ymd);
      const nextDates = exists
        ? prev.selectedDates.filter((d) => d !== ymd)
        : [...prev.selectedDates, ymd].sort();
      return { ...prev, selectedDates: nextDates };
    });
  };

  const handleCalendarDayClick = (cell: CalendarCell) => {
    playSoftClick(soundEnabled);
    setFocusedDate(cell.ymd);
    if (!cell.inCurrentMonth) {
      const p = parseIsoYmd(cell.ymd);
      if (p) setViewMonth({ year: p.year, month0: p.month - 1 });
    }
    if (effectiveClickMode === 'select') {
      if (!rangeAnchorDate) {
        // First click: set range start and begin live Google Flights-style span preview
        setRangeAnchorDate(cell.ymd);
        setHoveredDate(cell.ymd);
        const initialDates = flightRangeDates.has(cell.ymd) ? [] : [cell.ymd];
        commitWorkspace((prev) => ({ ...prev, selectedDates: initialDates }));
      } else {
        // Second click: select all days between start and end date
        const start = rangeAnchorDate <= cell.ymd ? rangeAnchorDate : cell.ymd;
        const end = rangeAnchorDate <= cell.ymd ? cell.ymd : rangeAnchorDate;
        const fullRange = enumerateIsoRange(start, end).filter(
          (d) => !flightRangeDates.has(d)
        );
        commitWorkspace((prev) => ({ ...prev, selectedDates: fullRange }));
        setRangeAnchorDate(null);
        setHoveredDate(null);
      }
    }
  };

  const jumpToDateOnCalendar = (ymd: string) => {
    const p = parseIsoYmd(ymd);
    if (!p) return;
    playSoftClick(soundEnabled);
    setViewMonth({ year: p.year, month0: p.month - 1 });
    setFocusedDate(ymd);
    setActiveTab('calendar');
  };

  const enterZoomedSelectedView = () => {
    if (sortedSelectedDates.length === 0) return;
    playSoftClick(soundEnabled);
    setRangeAnchorDate(null);
    setHoveredDate(null);
    if (!noFlightBooked) {
      setClickMode('inspect');
    }
    setCalendarZoomed(true);
    if (!sortedSelectedDates.includes(focusedDate)) {
      setFocusedDate(sortedSelectedDates[0]);
    }
  };

  const handleMoveForwardWithDates = () => {
    if (!selectedWindow) return;
    playSoftClick(soundEnabled);
    const { start, end, count } = selectedWindow;
    const rangeKey = `${start}..${end}`;

    if (activeTrip) {
      const startParts = parseIsoYmd(start);
      const derivedMonth = startParts ? (MONTHS[startParts.month - 1]?.name ?? '') : '';
      const derivedDuration = deriveDurationFromDayCount(count);
      const confirmationLine =
        start === end
          ? `Confirmed vacation date: ${formatUtcShortDate(start)}`
          : `Confirmed vacation dates: ${formatUtcShortDate(start)} – ${formatUtcShortDate(end)} (${count} days selected)`;

      const existingQuestions = workspace.conciergeQuestions.trim();
      const nextQuestions = existingQuestions.includes(confirmationLine)
        ? workspace.conciergeQuestions
        : existingQuestions
          ? `${existingQuestions}\n${confirmationLine}`
          : confirmationLine;

      const updatedWorkspace: TripWorkspace = {
        ...workspace,
        selectedDates: sortedSelectedDates,
        conciergeQuestions: nextQuestions,
      };

      const updatedTrip: SubmittedRequest = {
        ...activeTrip,
        updatedAt: new Date().toISOString(),
        customerStatus: 'Dates Confirmed',
        form: {
          ...activeTrip.form,
          landDate: start,
          returnDate: end,
          travelMonth: activeTrip.form.travelMonth || derivedMonth,
          duration: activeTrip.form.duration || derivedDuration,
        },
        workspace: updatedWorkspace,
      };

      onUpdateRequest(updatedTrip);
      setMovedForwardRange(rangeKey);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      pendingSyncRef.current = null;
      void runSync(updatedTrip, updatedWorkspace);
    } else if (onProceedWithDates) {
      onProceedWithDates(start, end);
    } else {
      setMovedForwardRange(rangeKey);
    }
  };

  const updateDayPlanForDate = (
    targetDate: string,
    patch: Partial<Omit<DayPlanEntry, 'date'>>
  ) => {
    commitWorkspace((prev) => {
      const current = prev.dayPlans[targetDate] ?? {
        date: targetDate,
        title: '',
        morning: '',
        afternoon: '',
        evening: '',
        notes: '',
        conciergeComment: '',
      };
      const updated: DayPlanEntry = { ...current, ...patch, date: targetDate };
      const isEmpty =
        !updated.title.trim() &&
        !updated.morning.trim() &&
        !updated.afternoon.trim() &&
        !updated.evening.trim() &&
        !updated.notes.trim() &&
        !(updated.conciergeComment || '').trim();
      const nextPlans = { ...prev.dayPlans };
      if (isEmpty) {
        delete nextPlans[targetDate];
      } else {
        nextPlans[targetDate] = updated;
      }
      return { ...prev, dayPlans: nextPlans };
    });
  };

  const updateFocusedDayPlan = (patch: Partial<Omit<DayPlanEntry, 'date'>>) => {
    updateDayPlanForDate(focusedDate, patch);
  };

  const openNewHotelForm = () => {
    playSoftClick(soundEnabled);
    setHotelError(null);
    setEditingHotelId(null);
    setHotelDraft({
      hotelName: '',
      neighborhood: activeTrip?.form.destination || '',
      checkIn:
        activeTrip?.form.flightBooked === 'Yes' && activeTrip.form.landDate
          ? activeTrip.form.landDate
          : focusedDate,
      checkOut:
        activeTrip?.form.flightBooked === 'Yes' && activeTrip.form.returnDate
          ? activeTrip.form.returnDate
          : '',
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

    commitWorkspace((prev) => {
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
    commitWorkspace((prev) => ({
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
    commitWorkspace((prev) => ({
      ...prev,
      workbookItems: [...prev.workbookItems, entry],
    }));
    setWorkbookDraft((prev) => ({ ...prev, title: '', date: '', details: '' }));
  };

  const handleDeleteWorkbookItem = (id: string) => {
    playSoftClick(soundEnabled);
    commitWorkspace((prev) => ({
      ...prev,
      workbookItems: prev.workbookItems.filter((item) => item.id !== id),
    }));
  };

  const handleToggleChecklist = (id: string) => {
    playSoftClick(soundEnabled);
    commitWorkspace((prev) => ({
      ...prev,
      checklist: prev.checklist.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      ),
    }));
  };

  const handleAddChecklistItem = () => {
    const label = newChecklistLabel.trim();
    if (!label) return;
    playSoftClick(soundEnabled);
    commitWorkspace((prev) => ({
      ...prev,
      checklist: [
        ...prev.checklist,
        { id: createRequestId(), label, done: false },
      ],
    }));
    setNewChecklistLabel('');
  };

  const handleDeleteChecklistItem = (id: string) => {
    playSoftClick(soundEnabled);
    commitWorkspace((prev) => ({
      ...prev,
      checklist: prev.checklist.filter((c) => c.id !== id),
    }));
  };

  const dayPlanCount = Object.keys(workspace.dayPlans).length;
  const totalWorkbookEntries =
    dayPlanCount +
    workspace.workbookItems.length +
    (workspace.generalNotes.trim() ? 1 : 0) +
    (workspace.conciergeQuestions.trim() ? 1 : 0);

  const confirmedHotelCount = workspace.hotelBookings.filter(
    (b) => b.status === 'Confirmed'
  ).length;

  const tripWindowLabel = useMemo(() => {
    if (activeTrip?.form.landDate && (activeTrip.form.flightBooked === 'Yes' || activeTrip.form.returnDate)) {
      const start = formatUtcShortDate(activeTrip.form.landDate);
      const end = activeTrip.form.returnDate
        ? formatUtcShortDate(activeTrip.form.returnDate)
        : 'TBD';
      return `${start} – ${end}`;
    }
    if (activeTrip?.form.travelMonth) {
      return `${activeTrip.form.travelMonth}${
        activeTrip.form.duration ? ` · ${activeTrip.form.duration}` : ''
      }`;
    }
    if (workspace.selectedDates.length > 0) {
      const sorted = [...workspace.selectedDates].sort();
      return sorted.length === 1
        ? formatUtcShortDate(sorted[0])
        : `${formatUtcShortDate(sorted[0])} – ${formatUtcShortDate(sorted[sorted.length - 1])}`;
    }
    return 'Select dates on calendar';
  }, [activeTrip, workspace.selectedDates]);

  const handleCopyFullWorkbook = async () => {
    const lines: string[] = [
      'HKK CONCIERGE TRAVEL — PLANNING WORKBOOK',
      activeTrip
        ? `Trip: ${activeTrip.form.destination} (${activeTrip.referenceCode})`
        : 'Trip: Personal Trip Scratchpad',
      `Window: ${tripWindowLabel}`,
      allSelectedDaysCount > 0 ? `Selected Calendar Days: ${allSelectedDaysCount}` : '',
    ].filter(Boolean);

    if (workspace.hotelBookings.length > 0) {
      lines.push('', '--- HOTEL BOOKINGS ---');
      workspace.hotelBookings.forEach((b) => {
        lines.push(
          `• ${b.hotelName} [${b.status}]${b.neighborhood ? ` · ${b.neighborhood}` : ''}`
        );
        if (b.checkIn || b.checkOut) {
          lines.push(`  Dates: ${b.checkIn || 'TBD'} → ${b.checkOut || 'TBD'}`);
        }
        if (b.confirmationCode) lines.push(`  Confirmation: ${b.confirmationCode}`);
        if (b.nightlyRate) lines.push(`  Rate: ${b.nightlyRate}`);
        if (b.notes) lines.push(`  Notes: ${b.notes}`);
      });
    }

    const sortedDayKeys = Object.keys(workspace.dayPlans).sort();
    if (sortedDayKeys.length > 0) {
      lines.push('', '--- DAY-BY-DAY PLAN ---');
      sortedDayKeys.forEach((dateKey) => {
        const dp = workspace.dayPlans[dateKey];
        lines.push(`• ${formatUtcShortDate(dateKey)}${dp.title ? ` — ${dp.title}` : ''}`);
        if (dp.morning) lines.push(`  Morning: ${dp.morning}`);
        if (dp.afternoon) lines.push(`  Afternoon: ${dp.afternoon}`);
        if (dp.evening) lines.push(`  Evening: ${dp.evening}`);
        if (dp.notes) lines.push(`  Notes: ${dp.notes}`);
      });
    }

    if (workspace.workbookItems.length > 0) {
      lines.push('', '--- WORKBOOK ENTRIES ---');
      workspace.workbookItems.forEach((item) => {
        lines.push(
          `• [${item.category}] ${item.title}${item.date ? ` (${formatUtcShortDate(item.date)})` : ''}`
        );
        if (item.details) lines.push(`  ${item.details}`);
      });
    }

    if (workspace.generalNotes.trim()) {
      lines.push('', '--- GENERAL NOTES ---', workspace.generalNotes.trim());
    }
    if (workspace.conciergeQuestions.trim()) {
      lines.push('', '--- QUESTIONS FOR CONCIERGE ---', workspace.conciergeQuestions.trim());
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      playSoftClick(soundEnabled);
      setCopiedWorkbook(true);
      window.setTimeout(() => setCopiedWorkbook(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const budgetTierMeta = activeTrip
    ? BUDGET_TIERS.find((b) => b.value === activeTrip.form.budget)
    : undefined;

  return (
    <section
      id="trip-workbook"
      aria-label="Trip Calendar, Bookings and Planning Workbook"
      className="mt-8 bg-white border border-[#E4DFD5] rounded-2xl shadow-sm overflow-hidden"
    >
      {/* Header + Trip Switcher */}
      <div className="p-6 sm:p-8 border-b border-[#EFECE4] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A8A]">
            <NotebookPen className="w-3.5 h-3.5" />
            <span>Trip Hub · Calendar, Bookings &amp; Workbook</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#18181B] mt-1">
            {activeTrip ? `${activeTrip.form.destination} Planner` : 'Trip Planning Workbook'}
          </h2>
          <p className="text-xs sm:text-sm text-stone-600 mt-1">
            View dates on your trip calendar, select planning days, log hotel bookings, and organize
            notes or reservations in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {requests.length > 0 && (
            <div className="min-w-[230px]">
              <label htmlFor="workbook-trip-select" className="sr-only">
                Select trip for planner
              </label>
              <select
                id="workbook-trip-select"
                value={activeTrip?.id || ''}
                onChange={(e) => {
                  playSoftClick(soundEnabled);
                  onSelectTripId(e.target.value);
                }}
                className="w-full px-3 py-2 text-xs font-medium text-[#18181B] bg-[#F7F5F0] border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              >
                {requests.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.form.destination} ({r.referenceCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopyFullWorkbook}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#D6CFC2] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {copiedWorkbook ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedWorkbook ? 'Workbook Copied' : 'Copy Workbook'}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={() => {
                playSoftClick(soundEnabled);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-600 hover:text-[#18181B] bg-white hover:bg-[#F7F5F0] border border-[#E4DFD5] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              Close Hub
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Summary Strip (tabular figures, clean hairline separators) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EFECE4] border-b border-[#EFECE4] bg-[#F7F5F0]/50">
        <div className="px-6 py-4">
          <div className="text-[11px] font-medium text-stone-500">Trip Dates / Window</div>
          <div className="font-mono-tabular text-sm font-semibold text-[#18181B] mt-1 truncate">
            {tripWindowLabel}
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-[11px] font-medium text-stone-500">Selected Calendar Days</div>
          <div className="font-mono-tabular text-sm font-semibold text-[#1E3A8A] mt-1">
            {allSelectedDaysCount} {allSelectedDaysCount === 1 ? 'day' : 'days'}
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-[11px] font-medium text-stone-500">Hotel Bookings</div>
          <div className="font-mono-tabular text-sm font-semibold text-[#18181B] mt-1">
            {workspace.hotelBookings.length}{' '}
            {workspace.hotelBookings.length === 1 ? 'stay' : 'stays'}
            {confirmedHotelCount > 0 ? ` · ${confirmedHotelCount} confirmed` : ''}
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-[11px] font-medium text-stone-500">Workbook Notes &amp; Plans</div>
          <div className="font-mono-tabular text-sm font-semibold text-[#18181B] mt-1">
            {totalWorkbookEntries} {totalWorkbookEntries === 1 ? 'entry' : 'entries'}
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="px-6 sm:px-8 pt-5 pb-4 border-b border-[#EFECE4] flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[#EDE9E0] rounded-lg overflow-x-auto max-w-full">
          {(
            [
              { id: 'calendar', label: 'Calendar & Selected Days', icon: CalendarDays },
              {
                id: 'hotels',
                label: `Hotel Bookings (${workspace.hotelBookings.length})`,
                icon: Hotel,
              },
              { id: 'workbook', label: 'Planning Workbook & Notes', icon: FileText },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  playSoftClick(soundEnabled);
                  setActiveTab(tab.id);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white text-[#18181B] shadow-sm'
                    : 'text-stone-600 hover:text-[#18181B]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {activeTrip ? (
            syncState === 'error' ? (
              <button
                type="button"
                onClick={() => void runSync(activeTrip, workspace)}
                className="inline-flex items-center gap-1.5 font-medium text-[#B91C1C] hover:underline underline-offset-4"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Auto-sync paused — Retry now
              </button>
            ) : syncState === 'syncing' ? (
              <span className="inline-flex items-center gap-1.5 text-[#1E3A8A] font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Auto-syncing with Concierge...
              </span>
            ) : syncState === 'synced' ? (
              <span className="inline-flex items-center gap-1.5 text-[#0F766E] font-medium">
                <Check className="w-3.5 h-3.5" />
                Auto-synced with Concierge
              </span>
            ) : (
              <span className="text-stone-500">All changes auto-sync with Concierge</span>
            )
          ) : (
            <span className="text-stone-500">
              Saved on this device · Submit an inquiry to auto-sync with Concierge
            </span>
          )}
        </div>
      </div>

      {workspace.conciergeCalendarNote?.trim() && (
        <div className="px-6 sm:px-8 py-4 border-b border-[#EFECE4] bg-[#EFF6FF]/60 flex items-start gap-3">
          <MessageSquare className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm min-w-0">
            <div className="font-semibold text-[#1E3A8A]">Concierge Calendar Update</div>
            <p className="text-[#18181B] whitespace-pre-line mt-0.5 leading-relaxed">
              {workspace.conciergeCalendarNote}
            </p>
          </div>
        </div>
      )}

      {/* TAB 1: CALENDAR & SELECTED DAYS */}
      {activeTab === 'calendar' && (
        <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Interactive Monthly Calendar OR Zoomed Selected Days View */}
          <div className="lg:col-span-7">
            {calendarZoomed && sortedSelectedDates.length > 0 ? (
              <div className="space-y-4">
                {/* Zoomed Selected Days Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EFECE4]">
                  <div>
                    <div className="text-[11px] font-medium text-[#1E3A8A]">
                      Focused Vacation Days
                    </div>
                    <h3 className="font-display text-xl font-medium text-[#18181B] mt-0.5">
                      {selectedWindow && (
                        <span className="font-mono-tabular">
                          {selectedWindow.start === selectedWindow.end
                            ? formatUtcShortDate(selectedWindow.start)
                            : `${formatUtcShortDate(selectedWindow.start)} – ${formatUtcShortDate(selectedWindow.end)}`}
                        </span>
                      )}
                    </h3>
                    <div className="font-mono-tabular text-xs text-stone-600 mt-0.5">
                      {sortedSelectedDates.length}{' '}
                      {sortedSelectedDates.length === 1 ? 'day' : 'days'} selected
                      {selectedWindow?.nights !== null && selectedWindow && selectedWindow.nights > 0
                        ? ` · ${selectedWindow.nights} ${selectedWindow.nights === 1 ? 'night' : 'nights'}`
                        : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        playSoftClick(soundEnabled);
                        setCalendarZoomed(false);
                        setClickMode('select');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adjust Days
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playSoftClick(soundEnabled);
                        setCalendarZoomed(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#D6CFC2] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Minimize2 className="w-3.5 h-3.5" />
                      Full Month
                    </button>
                  </div>
                </div>

                {/* Focused Day Cards with Visible & Inline-Editable Itinerary & Notes (No "SEL" identifier) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {sortedSelectedDates.map((ymd, idx) => {
                    const isFocused = focusedDate === ymd;
                    const inFlight = flightRangeDates.has(ymd);
                    const dp = workspace.dayPlans[ymd];
                    const dayHotels = hotelsByDate.get(ymd) ?? [];
                    const dayItems = workbookItemsByDate.get(ymd) ?? [];
                    const hasAnyDetails = Boolean(
                      dp?.title.trim() ||
                        dp?.morning.trim() ||
                        dp?.afternoon.trim() ||
                        dp?.evening.trim() ||
                        dp?.notes.trim() ||
                        dp?.conciergeComment?.trim() ||
                        dayHotels.length > 0 ||
                        dayItems.length > 0
                    );

                    if (isFocused) {
                      return (
                        <div
                          key={ymd}
                          className="p-4 rounded-xl border border-[#1E3A8A] ring-1 ring-[#1E3A8A] bg-[#EFF6FF]/60 text-left flex flex-col gap-2.5 sm:col-span-2"
                        >
                          <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#BFDBFE]">
                            <div className="min-w-0">
                              <div className="font-mono-tabular text-[11px] font-semibold text-[#1E3A8A]">
                                Day {idx + 1} · {formatUtcZoomDate(ymd)}
                              </div>
                              <div className="text-xs text-stone-600 mt-0.5">
                                Editing focused vacation day (auto-synced)
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[11px] font-medium text-[#1E3A8A]">
                                Editing
                              </span>
                              {!inFlight && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${formatUtcShortDate(ymd)}`}
                                  onClick={() => toggleManualSelectedDay(ymd)}
                                  className="p-1 text-stone-400 hover:text-[#B91C1C] rounded transition-colors"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {dayHotels.length > 0 && (
                            <div className="text-xs font-medium text-[#0F766E]">
                              {dayHotels[0].role === 'check-in'
                                ? 'Check-in'
                                : dayHotels[0].role === 'check-out'
                                  ? 'Check-out'
                                  : 'Stay'}{' '}
                              · {dayHotels[0].booking.hotelName}
                            </div>
                          )}

                          {dp?.conciergeComment?.trim() && (
                            <p className="text-xs text-[#1E3A8A] bg-white/80 border border-[#BFDBFE] rounded-lg px-2.5 py-1.5 whitespace-pre-line">
                              <span className="font-semibold">Concierge: </span>
                              {dp.conciergeComment.trim()}
                            </p>
                          )}

                          <div
                            className="space-y-2"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <div>
                              <label
                                htmlFor={`zoom-day-title-${ymd}`}
                                className="block text-[11px] font-medium text-stone-700 mb-1"
                              >
                                Day Theme or Neighborhood
                              </label>
                              <input
                                id={`zoom-day-title-${ymd}`}
                                type="text"
                                value={dp?.title ?? ''}
                                onChange={(e) =>
                                  updateDayPlanForDate(ymd, { title: e.target.value })
                                }
                                placeholder="e.g., Arrival & Gion Evening Walk"
                                className="w-full px-2.5 py-1.5 text-xs sm:text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                              />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label
                                  htmlFor={`zoom-day-am-${ymd}`}
                                  className="block text-[11px] font-medium text-stone-600 mb-1"
                                >
                                  Morning
                                </label>
                                <input
                                  id={`zoom-day-am-${ymd}`}
                                  type="text"
                                  value={dp?.morning ?? ''}
                                  onChange={(e) =>
                                    updateDayPlanForDate(ymd, { morning: e.target.value })
                                  }
                                  placeholder="Morning plans..."
                                  className="w-full px-2.5 py-1.5 text-xs text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                                />
                              </div>
                              <div>
                                <label
                                  htmlFor={`zoom-day-pm-${ymd}`}
                                  className="block text-[11px] font-medium text-stone-600 mb-1"
                                >
                                  Afternoon
                                </label>
                                <input
                                  id={`zoom-day-pm-${ymd}`}
                                  type="text"
                                  value={dp?.afternoon ?? ''}
                                  onChange={(e) =>
                                    updateDayPlanForDate(ymd, { afternoon: e.target.value })
                                  }
                                  placeholder="Afternoon plans..."
                                  className="w-full px-2.5 py-1.5 text-xs text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                                />
                              </div>
                              <div>
                                <label
                                  htmlFor={`zoom-day-eve-${ymd}`}
                                  className="block text-[11px] font-medium text-stone-600 mb-1"
                                >
                                  Evening &amp; Dining
                                </label>
                                <input
                                  id={`zoom-day-eve-${ymd}`}
                                  type="text"
                                  value={dp?.evening ?? ''}
                                  onChange={(e) =>
                                    updateDayPlanForDate(ymd, { evening: e.target.value })
                                  }
                                  placeholder="Evening plans..."
                                  className="w-full px-2.5 py-1.5 text-xs text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                                />
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor={`zoom-day-notes-${ymd}`}
                                className="block text-[11px] font-medium text-stone-600 mb-1"
                              >
                                Day Notes &amp; Reminders
                              </label>
                              <textarea
                                id={`zoom-day-notes-${ymd}`}
                                rows={2}
                                value={dp?.notes ?? ''}
                                onChange={(e) =>
                                  updateDayPlanForDate(ymd, { notes: e.target.value })
                                }
                                placeholder="Ticket times, luggage storage, dress codes..."
                                className="w-full px-2.5 py-1.5 text-xs text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                              />
                            </div>
                          </div>

                          {dayItems.length > 0 && (
                            <div className="pt-1 border-t border-[#BFDBFE]/60 space-y-0.5 text-xs text-stone-700">
                              {dayItems.map((item) => (
                                <p key={item.id} className="truncate">
                                  <span className="font-medium text-[#18181B]">
                                    {item.category}:{' '}
                                  </span>
                                  {item.title}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={ymd}
                        className="p-4 rounded-xl border bg-white border-[#E4DFD5] hover:border-[#93C5FD] text-left transition-colors flex flex-col justify-between gap-2.5"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                playSoftClick(soundEnabled);
                                setFocusedDate(ymd);
                              }}
                              className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] rounded"
                            >
                              <div className="font-mono-tabular text-[11px] font-medium text-[#1E3A8A]">
                                Day {idx + 1} · {formatUtcZoomDate(ymd)}
                              </div>
                              <div className="text-sm font-semibold text-[#18181B] mt-0.5 truncate">
                                {dp?.title.trim() ? dp.title.trim() : 'Open Day Plan'}
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  playSoftClick(soundEnabled);
                                  setFocusedDate(ymd);
                                }}
                                className="px-2 py-1 text-[11px] font-medium text-[#1E3A8A] hover:bg-[#EFF6FF] rounded transition-colors"
                              >
                                Edit
                              </button>
                              {!inFlight && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${formatUtcShortDate(ymd)}`}
                                  onClick={() => toggleManualSelectedDay(ymd)}
                                  className="p-1 text-stone-400 hover:text-[#B91C1C] rounded transition-colors"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              playSoftClick(soundEnabled);
                              setFocusedDate(ymd);
                            }}
                            className="w-full text-left space-y-2 focus-visible:outline-none"
                          >
                            {dayHotels.length > 0 && (
                              <div className="text-xs font-medium text-[#0F766E] truncate">
                                {dayHotels[0].role === 'check-in'
                                  ? 'Check-in'
                                  : dayHotels[0].role === 'check-out'
                                    ? 'Check-out'
                                    : 'Stay'}{' '}
                                · {dayHotels[0].booking.hotelName}
                              </div>
                            )}

                            {hasAnyDetails ? (
                              <div className="space-y-1 text-xs text-stone-700 pt-1 border-t border-[#EFECE4]">
                                {dp?.morning.trim() && (
                                  <p className="line-clamp-1">
                                    <span className="font-medium text-[#18181B]">AM: </span>
                                    {dp.morning.trim()}
                                  </p>
                                )}
                                {dp?.afternoon.trim() && (
                                  <p className="line-clamp-1">
                                    <span className="font-medium text-[#18181B]">PM: </span>
                                    {dp.afternoon.trim()}
                                  </p>
                                )}
                                {dp?.evening.trim() && (
                                  <p className="line-clamp-1">
                                    <span className="font-medium text-[#18181B]">Eve: </span>
                                    {dp.evening.trim()}
                                  </p>
                                )}
                                {dp?.notes.trim() && (
                                  <p className="line-clamp-2 text-stone-600">
                                    <span className="font-medium text-[#18181B]">Notes: </span>
                                    {dp.notes.trim()}
                                  </p>
                                )}
                                {dp?.conciergeComment?.trim() && (
                                  <p className="line-clamp-2 text-[#1E3A8A]">
                                    <span className="font-semibold">Concierge: </span>
                                    {dp.conciergeComment.trim()}
                                  </p>
                                )}
                                {dayItems.slice(0, 2).map((item) => (
                                  <p key={item.id} className="line-clamp-1 text-stone-600">
                                    <span className="font-medium text-[#18181B]">
                                      {item.category}:{' '}
                                    </span>
                                    {item.title}
                                  </p>
                                ))}
                                {dayItems.length > 2 && (
                                  <p className="text-[11px] text-stone-500">
                                    +{dayItems.length - 2} more scheduled{' '}
                                    {dayItems.length - 2 === 1 ? 'item' : 'items'}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <p className="text-xs text-stone-400 pt-1 border-t border-[#EFECE4]">
                                Click to add itinerary or notes for this day.
                              </p>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Visible Trip Notes Preview when zoomed */}
                {(workspace.generalNotes.trim() || workspace.conciergeQuestions.trim()) && (
                  <div className="p-4 rounded-xl border border-[#E4DFD5] bg-[#F7F5F0]/50 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#18181B]">
                        Trip Notes &amp; Concierge Questions
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          playSoftClick(soundEnabled);
                          setActiveTab('workbook');
                        }}
                        className="text-[#1E3A8A] font-medium hover:underline underline-offset-4 whitespace-nowrap"
                      >
                        Edit in Workbook
                      </button>
                    </div>
                    {workspace.generalNotes.trim() && (
                      <p className="text-stone-700 line-clamp-2 whitespace-pre-line">
                        <span className="font-medium text-[#18181B]">General Notes: </span>
                        {workspace.generalNotes.trim()}
                      </p>
                    )}
                    {workspace.conciergeQuestions.trim() && (
                      <p className="text-stone-700 line-clamp-2 whitespace-pre-line">
                        <span className="font-medium text-[#18181B]">Concierge Notes: </span>
                        {workspace.conciergeQuestions.trim()}
                      </p>
                    )}
                  </div>
                )}

                {/* Move Forward With Selected Vacation Days */}
                {selectedWindow && (
                  <div className="p-4 sm:p-5 rounded-xl border border-[#D6CFC2] bg-[#F7F5F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      {movedForwardRange === selectedRangeKey ? (
                        <>
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E]">
                            <Check className="w-4 h-4 shrink-0" />
                            <span>Vacation dates confirmed &amp; synced with Concierge</span>
                          </div>
                          <p className="text-xs text-stone-600 mt-1 font-mono-tabular">
                            Moving forward with{' '}
                            {selectedWindow.start === selectedWindow.end
                              ? formatUtcShortDate(selectedWindow.start)
                              : `${formatUtcShortDate(selectedWindow.start)} – ${formatUtcShortDate(selectedWindow.end)}`}
                            .
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="text-sm font-semibold text-[#18181B]">
                            Move forward with these vacation days?
                          </div>
                          <p className="text-xs text-stone-600 mt-0.5 font-mono-tabular">
                            {selectedWindow.start === selectedWindow.end
                              ? formatUtcShortDate(selectedWindow.start)
                              : `${formatUtcShortDate(selectedWindow.start)} – ${formatUtcShortDate(selectedWindow.end)}`}
                            {` · ${selectedWindow.count} ${selectedWindow.count === 1 ? 'day' : 'days'}`}
                          </p>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {movedForwardRange === selectedRangeKey && onProceedWithDates ? (
                        <button
                          type="button"
                          onClick={() =>
                            onProceedWithDates(
                              selectedWindow.start,
                              selectedWindow.end,
                              activeTrip ?? undefined
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          Update Travel Form Dates
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleMoveForwardWithDates}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          Move Forward With These Days
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2">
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
                      className="p-2 text-stone-600 hover:text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <h3 className="font-display text-lg sm:text-xl font-medium text-[#18181B] min-w-[160px] text-center">
                      {monthHeading}
                    </h3>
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
                      className="p-2 text-stone-600 hover:text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToDateOnCalendar(anchorYmd)}
                      className="ml-1 px-3 py-1.5 text-xs font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Jump to Trip Dates
                    </button>
                  </div>

                  {/* Click Mode Toggle (shown only when flight is booked) */}
                  {!noFlightBooked && (
                    <div className="inline-flex items-center gap-1 p-1 bg-[#F7F5F0] border border-[#E4DFD5] rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          playSoftClick(soundEnabled);
                          setRangeAnchorDate(null);
                          setHoveredDate(null);
                          setClickMode('inspect');
                        }}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                          clickMode === 'inspect'
                            ? 'bg-white text-[#18181B] shadow-sm'
                            : 'text-stone-600 hover:text-[#18181B]'
                        }`}
                      >
                        Inspect Day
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
                        Select Days
                      </button>
                    </div>
                  )}
                </div>

                {effectiveClickMode === 'select' && (
                  <div className="mb-3 px-3.5 py-2 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs text-[#1E3A8A] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {rangeAnchorDate ? (
                        <>
                          Start date{' '}
                          <span className="font-mono-tabular font-semibold">
                            {formatUtcShortDate(rangeAnchorDate)}
                          </span>{' '}
                          chosen — hover and click your end date to highlight all days in between.
                        </>
                      ) : (
                        'Click your first date, then click an end date to highlight all days in between. Click the checkmark below when ready.'
                      )}
                    </span>
                    {rangeAnchorDate && (
                      <button
                        type="button"
                        onClick={() => {
                          playSoftClick(soundEnabled);
                          setRangeAnchorDate(null);
                          setHoveredDate(null);
                        }}
                        className="text-[11px] font-medium underline underline-offset-4 hover:text-[#172554] whitespace-nowrap shrink-0"
                      >
                        Reset start
                      </button>
                    )}
                  </div>
                )}

                {/* Weekday Header */}
                <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-stone-500 pb-2">
                  {WEEKDAYS.map((wd) => (
                    <div key={wd} className="py-1">
                      {wd}
                    </div>
                  ))}
                </div>

                {/* Day Grid */}
                <div
                  className="grid grid-cols-7 gap-1.5"
                  onMouseLeave={() => {
                    if (rangeAnchorDate) setHoveredDate(null);
                  }}
                >
                  {monthCells.map((cell) => {
                    const isFocused = focusedDate === cell.ymd;
                    const inFlight = flightRangeDates.has(cell.ymd);
                    const inManual = manualSelectedSet.has(cell.ymd);
                    const inPreview = previewRangeSet.has(cell.ymd);
                    const isSelected = inFlight || inManual;
                    const isRangeEndpoint = rangeAnchorDate
                      ? cell.ymd === rangeAnchorDate ||
                        (hoveredDate !== null && cell.ymd === hoveredDate)
                      : sortedSelectedDates.length > 0 &&
                        (cell.ymd === sortedSelectedDates[0] ||
                          cell.ymd === sortedSelectedDates[sortedSelectedDates.length - 1]);
                    const isEndpointHighlight =
                      effectiveClickMode === 'select' ? isRangeEndpoint : isFocused;
                    const isSpanHighlight = inPreview || isSelected;
                    const dayHotels = hotelsByDate.get(cell.ymd) ?? [];
                    const hasPlan = Boolean(workspace.dayPlans[cell.ymd]);
                    const hasConciergeComment = Boolean(
                      workspace.dayPlans[cell.ymd]?.conciergeComment?.trim()
                    );
                    const hasItems = (workbookItemsByDate.get(cell.ymd)?.length ?? 0) > 0;
                    const isToday = cell.ymd === todayIsoYmd();

                    return (
                      <button
                        key={cell.ymd}
                        type="button"
                        onClick={() => handleCalendarDayClick(cell)}
                        onMouseEnter={() => {
                          if (effectiveClickMode === 'select' && rangeAnchorDate) {
                            setHoveredDate(cell.ymd);
                          }
                        }}
                        className={`min-h-[64px] sm:min-h-[72px] p-1.5 rounded-xl border text-left flex flex-col justify-between transition-colors ${
                          isEndpointHighlight
                            ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                            : inPreview
                              ? 'bg-[#DBEAFE] border-[#60A5FA] text-[#1E3A8A]'
                              : isSelected
                                ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1E3A8A] hover:border-[#1E3A8A]'
                                : hasConciergeComment
                                  ? 'bg-[#F8FAFC] border-[#BFDBFE] text-[#18181B] hover:border-[#1E3A8A]'
                                  : cell.inCurrentMonth
                                    ? 'bg-white border-[#E4DFD5] text-[#18181B] hover:border-stone-400'
                                    : 'bg-[#F7F5F0]/50 border-[#EFECE4] text-stone-400 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span
                            className={`font-mono-tabular text-xs font-semibold ${
                              isToday && !isEndpointHighlight ? 'underline underline-offset-2' : ''
                            }`}
                          >
                            {cell.dayNum}
                          </span>
                          {(isSelected || inPreview) && (
                            <span
                              className={`text-[9px] font-mono-tabular font-semibold ${
                                isEndpointHighlight ? 'text-blue-100' : 'text-[#1E3A8A]'
                              }`}
                            >
                              {inFlight ? 'TRIP' : isSpanHighlight ? 'SEL' : ''}
                            </span>
                          )}
                        </div>

                        <div className="space-y-0.5 w-full overflow-hidden">
                          {hasConciergeComment && (
                            <div
                              className={`text-[9px] font-mono-tabular font-semibold truncate ${
                                isEndpointHighlight ? 'text-blue-100' : 'text-[#1E3A8A]'
                              }`}
                            >
                              Concierge
                            </div>
                          )}
                          {dayHotels.length > 0 && (
                            <div
                              className={`text-[9px] font-mono-tabular truncate ${
                                isEndpointHighlight ? 'text-blue-100' : 'text-[#0F766E]'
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
                                isEndpointHighlight ? 'text-white/90' : 'text-stone-600'
                              }`}
                            >
                              {hasPlan && hasItems ? 'Plan + Items' : hasPlan ? 'Day plan' : 'Item'}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Calendar Legend & Bottom-Right Checkmark Action */}
                <div className="mt-4 pt-3 border-t border-[#EFECE4] flex flex-wrap items-center justify-between gap-3 text-xs text-stone-500">
                  <div className="flex flex-wrap items-center gap-3">
                    {!noFlightBooked && (
                      <>
                        <span>TRIP = Flight Window</span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span>SEL = Selected Day</span>
                    <span aria-hidden="true">·</span>
                    <span>Hotel / Plan = Saved Info</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {workspace.selectedDates.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          playSoftClick(soundEnabled);
                          setRangeAnchorDate(null);
                          setHoveredDate(null);
                          commitWorkspace((prev) => ({ ...prev, selectedDates: [] }));
                        }}
                        className="text-xs font-medium text-stone-600 hover:text-[#B91C1C] underline underline-offset-4 whitespace-nowrap"
                      >
                        Clear ({workspace.selectedDates.length})
                      </button>
                    )}
                    {sortedSelectedDates.length > 0 && (
                      <button
                        type="button"
                        onClick={enterZoomedSelectedView}
                        aria-label={`Move forward with ${sortedSelectedDates.length} selected ${sortedSelectedDates.length === 1 ? 'day' : 'days'}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Move Forward ({sortedSelectedDates.length})
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Focused Day Inspector & Day Plan Workbook */}
          <div className="lg:col-span-5 lg:border-l lg:border-[#EFECE4] lg:pl-8 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#EFECE4]">
              <div>
                <div className="text-[11px] font-medium text-stone-500">Focused Calendar Day</div>
                <h3 className="font-display text-xl font-medium text-[#18181B] mt-0.5">
                  {formatUtcFullDate(focusedDate)}
                </h3>
                <div className="text-xs text-stone-600 mt-1">
                  {isFocusedInFlight
                    ? focusedDate === activeTrip?.form.landDate
                      ? 'Flight arrival day (from your travel inquiry)'
                      : focusedDate === activeTrip?.form.returnDate
                        ? 'Return flight day (from your travel inquiry)'
                        : 'Included in your booked flight dates'
                    : isFocusedManual
                      ? 'Selected planning day'
                      : 'Not selected on calendar yet'}
                </div>
              </div>

              {!isFocusedInFlight && (
                <button
                  type="button"
                  onClick={() => toggleManualSelectedDay(focusedDate)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    isFocusedManual
                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                      : 'bg-[#F7F5F0] text-[#18181B] border-[#D6CFC2] hover:bg-[#EDE9E0]'
                  }`}
                >
                  {isFocusedManual ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Selected Day
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      Select Day
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Active Hotels on Focused Date */}
            {focusedDayHotels.length > 0 && (
              <div className="pb-4 border-b border-[#EFECE4] space-y-2">
                <div className="text-xs font-medium text-stone-500">Hotels on This Date</div>
                {focusedDayHotels.map(({ booking, role }) => (
                  <div
                    key={`${booking.id}-${role}`}
                    className="flex items-center justify-between gap-3 text-xs bg-[#F7F5F0] border border-[#E4DFD5] rounded-lg px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#18181B] truncate">{booking.hotelName}</div>
                      <div className="text-stone-600">
                        {role === 'check-in'
                          ? 'Check-in'
                          : role === 'check-out'
                            ? 'Check-out'
                            : 'Staying overnight'}
                        {booking.confirmationCode ? ` · Ref ${booking.confirmationCode}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('hotels')}
                      className="text-[#1E3A8A] font-medium underline underline-offset-4 whitespace-nowrap shrink-0"
                    >
                      Details
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Workbook Items Scheduled on Focused Date */}
            {focusedDayItems.length > 0 && (
              <div className="pb-4 border-b border-[#EFECE4] space-y-2">
                <div className="text-xs font-medium text-stone-500">Scheduled Workbook Items</div>
                {focusedDayItems.map((item) => (
                  <div
                    key={item.id}
                    className="text-xs bg-[#F7F5F0] border border-[#E4DFD5] rounded-lg px-3 py-2"
                  >
                    <div className="font-medium text-[#18181B]">
                      {item.category} · {item.title}
                    </div>
                    {item.details && <div className="text-stone-600 mt-0.5">{item.details}</div>}
                  </div>
                ))}
              </div>
            )}

            {/* Concierge Comment for Focused Date */}
            {focusedDayPlan.conciergeComment?.trim() && (
              <div className="pb-4 border-b border-[#EFECE4]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E3A8A] mb-1.5">
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Concierge Comment for This Day</span>
                </div>
                <p className="text-xs sm:text-sm text-[#18181B] bg-[#EFF6FF]/70 border border-[#BFDBFE] rounded-lg px-3 py-2.5 whitespace-pre-line leading-relaxed">
                  {focusedDayPlan.conciergeComment}
                </p>
              </div>
            )}

            {/* Day Plan Editor */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#18181B]">
                  Day Itinerary &amp; Notes
                </span>
                <span className="text-[11px] text-stone-500">Auto-synced</span>
              </div>

              <div>
                <label htmlFor="day-plan-title" className="block text-[11px] text-stone-600 mb-1">
                  Day Theme or Neighborhood
                </label>
                <input
                  id="day-plan-title"
                  type="text"
                  value={focusedDayPlan.title}
                  onChange={(e) => updateFocusedDayPlan({ title: e.target.value })}
                  placeholder="e.g., Arrival & Gion Evening Walk"
                  className="w-full px-3 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <div>
                  <label
                    htmlFor="day-plan-morning"
                    className="block text-[11px] text-stone-600 mb-1"
                  >
                    Morning
                  </label>
                  <input
                    id="day-plan-morning"
                    type="text"
                    value={focusedDayPlan.morning}
                    onChange={(e) => updateFocusedDayPlan({ morning: e.target.value })}
                    placeholder="Transit, coffee, early museum entry..."
                    className="w-full px-3 py-1.5 text-xs sm:text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="day-plan-afternoon"
                    className="block text-[11px] text-stone-600 mb-1"
                  >
                    Afternoon
                  </label>
                  <input
                    id="day-plan-afternoon"
                    type="text"
                    value={focusedDayPlan.afternoon}
                    onChange={(e) => updateFocusedDayPlan({ afternoon: e.target.value })}
                    placeholder="Neighborhood stroll, check-in, lunch..."
                    className="w-full px-3 py-1.5 text-xs sm:text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="day-plan-evening"
                    className="block text-[11px] text-stone-600 mb-1"
                  >
                    Evening &amp; Dining
                  </label>
                  <input
                    id="day-plan-evening"
                    type="text"
                    value={focusedDayPlan.evening}
                    onChange={(e) => updateFocusedDayPlan({ evening: e.target.value })}
                    placeholder="Dinner reservation, night views..."
                    className="w-full px-3 py-1.5 text-xs sm:text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="day-plan-notes" className="block text-[11px] text-stone-600 mb-1">
                    Day Notes / Booking Reminders
                  </label>
                  <textarea
                    id="day-plan-notes"
                    rows={2}
                    value={focusedDayPlan.notes}
                    onChange={(e) => updateFocusedDayPlan({ notes: e.target.value })}
                    placeholder="Ticket times, luggage storage, dress codes..."
                    className="w-full px-3 py-2 text-xs sm:text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HOTEL BOOKINGS */}
      {activeTab === 'hotels' && (
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-xl font-medium text-[#18181B]">
                Hotel Bookings &amp; Stay Shortlist
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 mt-0.5">
                Track confirmed stays, check-in/check-out dates, confirmation codes, and nightly
                rates. Dates automatically show on your trip calendar.
              </p>
            </div>
            {!hotelFormOpen && (
              <button
                type="button"
                onClick={openNewHotelForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Hotel Booking
              </button>
            )}
          </div>

          {hotelFormOpen && (
            <div className="bg-[#F7F5F0] border border-[#D6CFC2] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E4DFD5]">
                <span className="text-sm font-semibold text-[#18181B]">
                  {editingHotelId ? 'Edit Hotel Booking' : 'New Hotel Booking'}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="hotel-name"
                    className="block text-xs font-medium text-stone-700 mb-1"
                  >
                    Hotel / Property Name <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    id="hotel-name"
                    type="text"
                    value={hotelDraft.hotelName}
                    onChange={(e) =>
                      setHotelDraft((prev) => ({ ...prev, hotelName: e.target.value }))
                    }
                    placeholder="e.g., Ace Hotel Kyoto"
                    className="w-full px-3 py-2 text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hotel-area"
                    className="block text-xs font-medium text-stone-700 mb-1"
                  >
                    Area / Neighborhood
                  </label>
                  <input
                    id="hotel-area"
                    type="text"
                    value={hotelDraft.neighborhood}
                    onChange={(e) =>
                      setHotelDraft((prev) => ({ ...prev, neighborhood: e.target.value }))
                    }
                    placeholder="e.g., Nakagyo Ward"
                    className="w-full px-3 py-2 text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hotel-status"
                    className="block text-xs font-medium text-stone-700 mb-1"
                  >
                    Booking Status
                  </label>
                  <select
                    id="hotel-status"
                    value={hotelDraft.status}
                    onChange={(e) =>
                      setHotelDraft((prev) => ({
                        ...prev,
                        status: e.target.value as HotelBookingStatus,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  >
                    {HOTEL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="hotel-checkin"
                    className="block text-xs font-medium text-stone-700 mb-1"
                  >
                    Check-in Date
                  </label>
                  <input
                    id="hotel-checkin"
                    type="date"
                    value={hotelDraft.checkIn}
                    onChange={(e) =>
                      setHotelDraft((prev) => ({ ...prev, checkIn: e.target.value }))
                    }
                    className="w-full font-mono-tabular px-3 py-2 text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hotel-checkout"
                    className="block text-xs font-medium text-stone-700 mb-1"
                  >
                    Check-out Date
                  </label>
                  <input
                    id="hotel-checkout"
                    type="date"
                    min={hotelDraft.checkIn || undefined}
                    value={hotelDraft.checkOut}
                    onChange={(e) =>
                      setHotelDraft((prev) => ({ ...prev, checkOut: e.target.value }))
                    }
                    className="w-full font-mono-tabular px-3 py-2 text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hotel-rate"
                    className="block text-xs font-medium text-stone-700 mb-1"
                  >
                    Rate / Total Estimate
                  </label>
                  <input
                    id="hotel-rate"
                    type="text"
                    value={hotelDraft.nightlyRate}
                    onChange={(e) =>
                      setHotelDraft((prev) => ({ ...prev, nightlyRate: e.target.value }))
                    }
                    placeholder={`e.g., ${formatCurrencyValue(
                      roundNiceCurrencyAmount(280, currency, exchangeRates),
                      currency
                    )}/night`}
                    className="w-full font-mono-tabular px-3 py-2 text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hotel-conf"
                    className="block text-xs font-medium text-stone-700 mb-1"
                  >
                    Confirmation / Booking #
                  </label>
                  <input
                    id="hotel-conf"
                    type="text"
                    value={hotelDraft.confirmationCode}
                    onChange={(e) =>
                      setHotelDraft((prev) => ({ ...prev, confirmationCode: e.target.value }))
                    }
                    placeholder="e.g., HKK-99214"
                    className="w-full font-mono-tabular px-3 py-2 text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="hotel-notes"
                    className="block text-xs font-medium text-stone-700 mb-1"
                  >
                    Room Type &amp; Stay Notes
                  </label>
                  <input
                    id="hotel-notes"
                    type="text"
                    value={hotelDraft.notes}
                    onChange={(e) =>
                      setHotelDraft((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    placeholder="e.g., Twin courtyard room, free cancellation until May 1, breakfast included"
                    className="w-full px-3 py-2 text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
              </div>

              {hotelError && <p className="text-xs font-medium text-[#B91C1C]">{hotelError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setHotelFormOpen(false);
                    setEditingHotelId(null);
                  }}
                  className="px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-[#D6CFC2] rounded-lg hover:bg-[#EDE9E0]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveHotel}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg"
                >
                  {editingHotelId ? 'Update Hotel' : 'Save Hotel'}
                </button>
              </div>
            </div>
          )}

          {workspace.hotelBookings.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-[#D6CFC2] rounded-xl bg-[#F7F5F0]/40">
              <p className="text-sm text-stone-600 max-w-md mx-auto">
                No hotels added yet. Add shortlisted properties or confirmed hotel reservations to
                keep dates, confirmation codes, and nightly rates in sync with your calendar.
              </p>
              {!hotelFormOpen && (
                <button
                  type="button"
                  onClick={openNewHotelForm}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add First Hotel Booking
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE4] border border-[#E4DFD5] rounded-xl overflow-hidden">
              {workspace.hotelBookings.map((booking) => {
                const stayNights = calcUtcNights(booking.checkIn, booking.checkOut);
                const StatusIcon =
                  booking.status === 'Confirmed'
                    ? Check
                    : booking.status === 'Reserved'
                      ? Clock
                      : Bookmark;

                return (
                  <div
                    key={booking.id}
                    className="p-4 sm:p-5 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            booking.status === 'Confirmed'
                              ? 'text-[#0F766E]'
                              : booking.status === 'Reserved'
                                ? 'text-[#1E3A8A]'
                                : 'text-stone-600'
                          }`}
                        >
                          <StatusIcon className="w-3.5 h-3.5" />
                          {booking.status}
                        </span>
                        {booking.neighborhood && (
                          <>
                            <span className="text-stone-300">·</span>
                            <span className="text-stone-600">{booking.neighborhood}</span>
                          </>
                        )}
                        {booking.confirmationCode && (
                          <>
                            <span className="text-stone-300">·</span>
                            <span className="font-mono-tabular text-stone-700">
                              Ref {booking.confirmationCode}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="text-base font-semibold text-[#18181B]">
                        {booking.hotelName}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600 font-mono-tabular">
                        <span>
                          {booking.checkIn ? formatUtcShortDate(booking.checkIn) : 'Check-in TBD'} →{' '}
                          {booking.checkOut
                            ? formatUtcShortDate(booking.checkOut)
                            : 'Check-out TBD'}
                        </span>
                        {stayNights !== null && stayNights > 0 && (
                          <span>
                            ({stayNights} {stayNights === 1 ? 'night' : 'nights'})
                          </span>
                        )}
                        {booking.nightlyRate && <span>· {booking.nightlyRate}</span>}
                      </div>

                      {booking.notes && (
                        <p className="text-xs text-stone-600 pt-1">{booking.notes}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {booking.checkIn && (
                        <button
                          type="button"
                          onClick={() => jumpToDateOnCalendar(booking.checkIn)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors whitespace-nowrap"
                        >
                          <CalendarDays className="w-3.5 h-3.5" />
                          View Date
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditHotelForm(booking)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#D6CFC2] rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteHotel(booking.id)}
                        aria-label={`Remove ${booking.hotelName}`}
                        className="p-1.5 text-stone-500 hover:text-[#B91C1C] bg-white border border-[#E4DFD5] rounded-lg transition-colors"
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
      )}

      {/* TAB 3: PLANNING WORKBOOK & NOTES */}
      {activeTab === 'workbook' && (
        <div className="p-6 sm:p-8 space-y-8">
          {/* Submitted Brief Snapshot */}
          {activeTrip && (
            <div className="pb-6 border-b border-[#EFECE4]">
              <div className="text-xs font-medium text-stone-500 mb-3">
                Submitted Inquiry Summary ({activeTrip.referenceCode})
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs sm:text-sm">
                <div>
                  <dt className="text-[11px] text-stone-500">Flight &amp; Number</dt>
                  <dd className="font-medium text-[#18181B] mt-0.5">
                    {activeTrip.form.flightBooked === 'Yes'
                      ? activeTrip.form.flightNumber || 'Flight booked'
                      : 'No, Exploratory Itinerary'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-stone-500">Dates / Timing</dt>
                  <dd className="font-mono-tabular font-medium text-[#18181B] mt-0.5">
                    {tripWindowLabel}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-stone-500">Hotel Budget Tier ({currency})</dt>
                  <dd className="font-mono-tabular font-medium text-[#18181B] mt-0.5">
                    {budgetTierMeta
                      ? `${formatTierDisplay(
                          budgetTierMeta.value,
                          currency,
                          exchangeRates
                        )} (${budgetTierMeta.tierName})`
                      : formatRawBudgetValue(activeTrip.form.budget, currency, exchangeRates)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-stone-500">Traveler Contact</dt>
                  <dd className="font-medium text-[#18181B] mt-0.5 truncate">
                    {[activeTrip.form.travelerName, activeTrip.form.travelerContact]
                      .filter(Boolean)
                      .join(' · ') || 'Not specified'}
                  </dd>
                </div>
              </dl>
              {activeTrip.form.additionalInfo?.trim() && (
                <p className="mt-3 text-xs text-stone-600">
                  <span className="font-semibold text-[#18181B]">
                    Submitted additional info / concerns:{' '}
                  </span>
                  {activeTrip.form.additionalInfo}
                </p>
              )}
            </div>
          )}

          {/* Notes & Concierge Questions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-6 border-b border-[#EFECE4]">
            <div>
              <label
                htmlFor="workbook-general-notes"
                className="block text-sm font-medium text-[#18181B] mb-1.5"
              >
                General Trip Notes &amp; Ideas
              </label>
              <textarea
                id="workbook-general-notes"
                rows={4}
                value={workspace.generalNotes}
                onChange={(e) =>
                  commitWorkspace((prev) => ({ ...prev, generalNotes: e.target.value }))
                }
                placeholder="Neighborhoods to stay in, rail passes, packing thoughts, restaurant wishlists, luggage delivery reminders..."
                className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="workbook-concierge-questions"
                className="block text-sm font-medium text-[#18181B] mb-1.5"
              >
                Additional Concerns or Concierge Follow-Ups
              </label>
              <textarea
                id="workbook-concierge-questions"
                rows={4}
                value={workspace.conciergeQuestions}
                onChange={(e) =>
                  commitWorkspace((prev) => ({ ...prev, conciergeQuestions: e.target.value }))
                }
                placeholder="Jot down questions, room preferences, timing changes, or special requests you want to share..."
                className="w-full px-3.5 py-2.5 text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-xl focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
              />
            </div>
          </div>

          {/* Custom Workbook Ledger */}
          <div className="space-y-4 pb-6 border-b border-[#EFECE4]">
            <div>
              <h3 className="font-display text-xl font-medium text-[#18181B]">
                Planning Workbook Entries
              </h3>
              <p className="text-xs text-stone-600 mt-0.5">
                Add flights, dining bookings, museum tickets, train times, or logistics. Entries
                with a date automatically show up on that day in your Calendar tab.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-[#F7F5F0]/70 border border-[#E4DFD5] rounded-xl p-4">
              <div className="sm:col-span-3">
                <label
                  htmlFor="wb-category"
                  className="block text-[11px] font-medium text-stone-700 mb-1"
                >
                  Category
                </label>
                <select
                  id="wb-category"
                  value={workbookDraft.category}
                  onChange={(e) =>
                    setWorkbookDraft((prev) => ({
                      ...prev,
                      category: e.target.value as WorkbookCategory,
                    }))
                  }
                  className="w-full px-3 py-2 text-xs sm:text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                >
                  {WORKBOOK_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="wb-date" className="block text-[11px] font-medium text-stone-700 mb-1">
                  Date (Optional)
                </label>
                <input
                  id="wb-date"
                  type="date"
                  value={workbookDraft.date}
                  onChange={(e) =>
                    setWorkbookDraft((prev) => ({ ...prev, date: e.target.value }))
                  }
                  className="w-full font-mono-tabular px-2.5 py-2 text-xs sm:text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="wb-title" className="block text-[11px] font-medium text-stone-700 mb-1">
                  Title / Item
                </label>
                <input
                  id="wb-title"
                  type="text"
                  value={workbookDraft.title}
                  onChange={(e) =>
                    setWorkbookDraft((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="e.g., Shinkansen Tokyo → Kyoto"
                  className="w-full px-3 py-2 text-xs sm:text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="wb-details"
                  className="block text-[11px] font-medium text-stone-700 mb-1"
                >
                  Details / Notes
                </label>
                <input
                  id="wb-details"
                  type="text"
                  value={workbookDraft.details}
                  onChange={(e) =>
                    setWorkbookDraft((prev) => ({ ...prev, details: e.target.value }))
                  }
                  placeholder="Time, confirmation #, address..."
                  className="w-full px-3 py-2 text-xs sm:text-sm text-[#18181B] bg-white border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="sm:col-span-1 flex justify-end">
                <button
                  type="button"
                  disabled={!workbookDraft.title.trim()}
                  onClick={handleAddWorkbookItem}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </div>

            {workspace.workbookItems.length === 0 ? (
              <p className="text-xs text-stone-500 py-2">
                No custom workbook entries added yet—use the row above to log reservations, train
                tickets, or must-try spots.
              </p>
            ) : (
              <div className="divide-y divide-[#EFECE4] border border-[#E4DFD5] rounded-xl overflow-hidden">
                {workspace.workbookItems.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                        <span className="font-medium text-[#1E3A8A]">{item.category}</span>
                        {item.date && (
                          <>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              onClick={() => jumpToDateOnCalendar(item.date)}
                              className="font-mono-tabular text-stone-700 hover:text-[#1E3A8A] underline underline-offset-4"
                            >
                              {formatUtcShortDate(item.date)}
                            </button>
                          </>
                        )}
                      </div>
                      <div className="font-medium text-[#18181B] mt-0.5">{item.title}</div>
                      {item.details && <div className="text-xs text-stone-600 mt-0.5">{item.details}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteWorkbookItem(item.id)}
                      aria-label={`Remove ${item.title}`}
                      className="self-start sm:self-center p-1.5 text-stone-400 hover:text-[#B91C1C] rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pre-Trip Checklist */}
          <div className="space-y-3">
            <h3 className="font-display text-lg font-medium text-[#18181B]">
              Pre-Trip Checklist
            </h3>
            <div className="space-y-2">
              {workspace.checklist.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-1.5 border-b border-[#EFECE4] last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleChecklist(item.id)}
                    className="flex items-center gap-2.5 text-left text-xs sm:text-sm text-[#18181B] hover:text-[#1E3A8A] transition-colors"
                  >
                    {item.done ? (
                      <CheckSquare className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-stone-400 shrink-0" />
                    )}
                    <span className={item.done ? 'line-through text-stone-400' : ''}>
                      {item.label}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteChecklistItem(item.id)}
                    aria-label={`Delete checklist item ${item.label}`}
                    className="p-1 text-stone-400 hover:text-[#B91C1C]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-2 max-w-md">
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
                placeholder="Add checklist task (e.g., eSIM, travel insurance)..."
                aria-label="Add checklist task"
                className="flex-1 px-3 py-2 text-xs sm:text-sm text-[#18181B] bg-[#F7F5F0]/60 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
              />
              <button
                type="button"
                disabled={!newChecklistLabel.trim()}
                onClick={handleAddChecklistItem}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
              >
                Add Task
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
