import type { TravelFormState } from './travelForm';

export type RequestTrackingStatus =
  | 'Submitted'
  | 'Updated Locally'
  | 'Dates Confirmed'
  | 'Re-submitted';

export type HotelBookingStatus = 'Shortlisted' | 'Reserved' | 'Confirmed';

export interface HotelBooking {
  id: string;
  hotelName: string;
  neighborhood: string;
  checkIn: string;
  checkOut: string;
  confirmationCode: string;
  nightlyRate: string;
  status: HotelBookingStatus;
  notes: string;
}

export interface DayPlanEntry {
  date: string;
  title: string;
  morning: string;
  afternoon: string;
  evening: string;
  notes: string;
  conciergeComment?: string;
}

export type WorkbookCategory =
  | 'Flight & Transit'
  | 'Dining'
  | 'Activities'
  | 'Logistics'
  | 'Other';

export interface WorkbookCustomItem {
  id: string;
  category: WorkbookCategory;
  title: string;
  date: string;
  details: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface TripWorkspace {
  selectedDates: string[];
  hotelBookings: HotelBooking[];
  dayPlans: Record<string, DayPlanEntry>;
  generalNotes: string;
  conciergeQuestions: string;
  conciergeCalendarNote?: string;
  conciergeUpdatedAt?: string;
  workbookItems: WorkbookCustomItem[];
  checklist: ChecklistItem[];
}

export interface SubmittedRequest {
  id: string;
  referenceCode: string;
  submittedAt: string;
  updatedAt: string;
  customerStatus: RequestTrackingStatus;
  personalNote: string;
  form: TravelFormState;
  workspace?: TripWorkspace;
}

const STORAGE_KEY = 'hkk_concierge_requests_v1';
const STANDALONE_WORKSPACE_KEY = 'hkk_concierge_standalone_workspace_v1';

export function createDefaultWorkspace(): TripWorkspace {
  return {
    selectedDates: [],
    hotelBookings: [],
    dayPlans: {},
    generalNotes: '',
    conciergeQuestions: '',
    conciergeCalendarNote: '',
    conciergeUpdatedAt: '',
    workbookItems: [],
    checklist: [
      { id: 'chk_passport', label: 'Confirm passport validity (6+ months)', done: false },
      { id: 'chk_transfers', label: 'Arrange airport arrival transfer or rail pass', done: false },
      { id: 'chk_reservations', label: 'Save hotel confirmation numbers offline', done: false },
    ],
  };
}

export function normalizeWorkspace(raw?: Partial<TripWorkspace> | null): TripWorkspace {
  const defaults = createDefaultWorkspace();
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    selectedDates: Array.isArray(raw.selectedDates)
      ? raw.selectedDates.filter((d): d is string => typeof d === 'string')
      : [],
    hotelBookings: Array.isArray(raw.hotelBookings) ? raw.hotelBookings : [],
    dayPlans:
      raw.dayPlans && typeof raw.dayPlans === 'object' && !Array.isArray(raw.dayPlans)
        ? raw.dayPlans
        : {},
    generalNotes: typeof raw.generalNotes === 'string' ? raw.generalNotes : '',
    conciergeQuestions: typeof raw.conciergeQuestions === 'string' ? raw.conciergeQuestions : '',
    conciergeCalendarNote:
      typeof raw.conciergeCalendarNote === 'string' ? raw.conciergeCalendarNote : '',
    conciergeUpdatedAt:
      typeof raw.conciergeUpdatedAt === 'string' ? raw.conciergeUpdatedAt : '',
    workbookItems: Array.isArray(raw.workbookItems) ? raw.workbookItems : [],
    checklist: Array.isArray(raw.checklist) ? raw.checklist : defaults.checklist,
  };
}

export function loadSubmittedRequests(): SubmittedRequest[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SubmittedRequest =>
        Boolean(item && typeof item.id === 'string' && item.form && typeof item.referenceCode === 'string')
    );
  } catch {
    return [];
  }
}

export function saveSubmittedRequests(requests: SubmittedRequest[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(requests));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStandaloneWorkspace(): TripWorkspace {
  if (typeof window === 'undefined') return createDefaultWorkspace();
  try {
    const raw = window.localStorage.getItem(STANDALONE_WORKSPACE_KEY);
    if (!raw) return createDefaultWorkspace();
    return normalizeWorkspace(JSON.parse(raw) as Partial<TripWorkspace>);
  } catch {
    return createDefaultWorkspace();
  }
}

export function saveStandaloneWorkspace(workspace: TripWorkspace): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STANDALONE_WORKSPACE_KEY, JSON.stringify(workspace));
  } catch {
    // Ignore storage quota errors
  }
}

export function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
