import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import type { SubmittedRequest, TripWorkspace } from '../data/requestHistory';
import { db, handleFirestoreError, OperationType } from '../firebase';

const GOOGLE_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSctchXmi4M5oOlYtXTt2WuR83dav5rMOFB9wvUyhsEBBZO-6w/formResponse';

const ALLOWED_BUDGETS = new Set([
  '100-150',
  '151-200',
  '201-250',
  '251-300',
  '300-400',
  '400-500',
  '500+',
]);

export interface TravelSubmitPayload {
  flightBooked: 'Yes' | 'No';
  destination: string;
  flightNumber?: string;
  travelerName?: string;
  travelerContact?: string;
  travelMonth?: string;
  duration?: string;
  landDate?: string;
  returnDate?: string;
  firstTime?: 'Yes' | 'No' | '';
  budget: string;
  highlights?: string;
  missed?: string;
  excitedFor?: string;
  additionalInfo?: string;
  selectedPlan?: string;
}

function makeReferenceCode(): string {
  return `HKK-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${new Date()
    .getFullYear()
    .toString()
    .slice(-2)}`;
}

function makeFirestoreDocId(referenceCode: string): string {
  const safeRef = referenceCode.replace(/[^a-zA-Z0-9_-]/g, '');
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return `${safeRef}-${suffix}`.slice(0, 128);
}

function parseDateParts(isoDate: string | undefined): { year: string; month: string; day: string } | null {
  if (!isoDate) return null;
  const match = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return {
    year: match[1],
    month: String(Number(match[2])),
    day: String(Number(match[3])),
  };
}

function buildGoogleFormParams(payload: TravelSubmitPayload): URLSearchParams {
  const params = new URLSearchParams();
  params.append('fvv', '1');
  params.append('entry.1771481148', payload.flightBooked);

  if (payload.flightBooked === 'No') {
    params.append('entry.1191555289', payload.destination);
    params.append('entry.1416516919', payload.travelMonth || '');
    params.append('entry.1885677700', payload.duration || '');
    params.append('entry.1409604849', payload.budget);
    params.append('pageHistory', '0,1');
  } else {
    const flightNumber = payload.flightNumber?.trim().toUpperCase() || '';
    const destinationWithFlight = flightNumber
      ? `${payload.destination} (Flight ${flightNumber})`
      : payload.destination;
    const landParts = parseDateParts(payload.landDate);
    const returnParts = parseDateParts(payload.returnDate);

    params.append('entry.377897825', destinationWithFlight);
    if (landParts) {
      params.append('entry.248496181_year', landParts.year);
      params.append('entry.248496181_month', landParts.month);
      params.append('entry.248496181_day', landParts.day);
    }
    if (returnParts) {
      params.append('entry.648486898_year', returnParts.year);
      params.append('entry.648486898_month', returnParts.month);
      params.append('entry.648486898_day', returnParts.day);
    }
    params.append('entry.47569292', payload.firstTime || 'Yes');

    if (payload.firstTime === 'No') {
      if (payload.highlights) params.append('entry.1876331934', payload.highlights);
      params.append('entry.165263924', payload.budget);
      if (payload.missed) params.append('entry.1778697346', payload.missed);
      params.append('pageHistory', '0,2,3');
    } else {
      if (payload.excitedFor) params.append('entry.1449749494', payload.excitedFor);
      params.append('entry.188064101', payload.budget);
      params.append('pageHistory', '0,2,4');
    }
  }

  return params;
}

export async function submitTravelInquiry(
  payload: TravelSubmitPayload
): Promise<{ referenceCode: string; googleFormStatus: 'synced' | 'unverified' | 'unavailable' }> {
  const cleanTravelerName = (payload.travelerName || '').trim().slice(0, 100);
  const cleanTravelerContact = (payload.travelerContact || '').trim().slice(0, 160);
  if (!cleanTravelerName || !cleanTravelerContact) {
    throw new Error('Please enter both your name and best contact before submitting.');
  }

  let referenceCode = makeReferenceCode();
  let googleFormStatus: 'synced' | 'unverified' | 'unavailable' = 'unavailable';

  // 1. Best-effort Google Form submission (server proxy when available, no-cors fallback on static hosts)
  let triedStaticFallback = false;
  try {
    const res = await fetch('/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (res.ok) {
        if (typeof data.referenceCode === 'string' && data.referenceCode.trim()) {
          referenceCode = data.referenceCode.trim();
        }
        googleFormStatus = data.googleFormSynced ? 'synced' : 'unverified';
      } else if (res.status >= 400 && res.status < 500) {
        throw new Error(data.error || 'Please verify your travel inquiry fields.');
      }
    } else if (res.status === 404 || res.status === 405) {
      triedStaticFallback = true;
    }
  } catch (err) {
    if (
      err instanceof Error &&
      err.message &&
      !err.message.includes('Failed to fetch') &&
      !err.message.includes('NetworkError')
    ) {
      throw err;
    }
    triedStaticFallback = true;
  }

  if (triedStaticFallback || googleFormStatus === 'unavailable') {
    try {
      const params = buildGoogleFormParams(payload);
      await fetch(GOOGLE_FORM_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      if (googleFormStatus === 'unavailable') {
        googleFormStatus = 'unverified';
      }
    } catch {
      googleFormStatus = 'unavailable';
    }
  }

  // 2. Always persist the inquiry directly in Firestore so every request appears in the Owner Dashboard
  const safeRef = referenceCode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || makeReferenceCode();
  const docId = makeFirestoreDocId(safeRef);
  const path = `inquiries/${docId}`;
  const cleanDestination = payload.destination.trim().slice(0, 200) || 'Destination TBD';
  const cleanBudget = ALLOWED_BUDGETS.has(payload.budget) ? payload.budget : '201-250';
  const cleanFirstTime =
    payload.flightBooked === 'Yes' &&
    (payload.firstTime === 'Yes' || payload.firstTime === 'No')
      ? payload.firstTime
      : '';
  const sourceHost =
    typeof window !== 'undefined' && window.location?.host
      ? window.location.host.slice(0, 80)
      : 'web';

  const inquiryRecord = {
    referenceCode: safeRef,
    travelerName: cleanTravelerName,
    travelerContact: cleanTravelerContact,
    flightBooked: payload.flightBooked,
    destination: cleanDestination,
    flightNumber: (payload.flightNumber || '').trim().toUpperCase().slice(0, 40),
    travelMonth: (payload.travelMonth || '').trim().slice(0, 24),
    duration: (payload.duration || '').trim().slice(0, 24),
    landDate: (payload.landDate || '').trim().slice(0, 20),
    returnDate: (payload.returnDate || '').trim().slice(0, 20),
    firstTime: cleanFirstTime,
    budget: cleanBudget,
    highlights: (payload.highlights || '').trim().slice(0, 1200),
    missed: (payload.missed || '').trim().slice(0, 1200),
    excitedFor: (payload.excitedFor || '').trim().slice(0, 1200),
    additionalInfo: (payload.additionalInfo || '').trim().slice(0, 1500),
    selectedPlan: (payload.selectedPlan || '').trim().slice(0, 60),
    googleFormStatus,
    ownerStatus: 'New' as const,
    ownerNotes: '',
    source: sourceHost,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'inquiries', docId), inquiryRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return { referenceCode: safeRef, googleFormStatus };
}

export interface PublicSiteStats {
  milesFlown: number | null;
  hotelNightsBooked: number | null;
  customersAssisted: number | null;
}

function parseNonNegativeInt(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.floor(raw);
  }
  return null;
}

export async function fetchPublicSiteStats(): Promise<PublicSiteStats | null> {
  const path = 'site_stats/public';
  try {
    const snap = await getDoc(doc(db, 'site_stats', 'public'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      milesFlown: parseNonNegativeInt(data?.milesFlown),
      hotelNightsBooked:
        parseNonNegativeInt(data?.hotelNightsBooked) ??
        parseNonNegativeInt(data?.hotelHoursBooked),
      customersAssisted: parseNonNegativeInt(data?.customersAssisted),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveOwnerSiteStats(input: {
  milesFlown: number;
  hotelNightsBooked: number;
  customersAssisted: number;
}): Promise<PublicSiteStats> {
  const path = 'site_stats/public';
  const cleanMiles = Math.min(100000000, Math.max(0, Math.round(input.milesFlown)));
  const cleanNights = Math.min(100000000, Math.max(0, Math.round(input.hotelNightsBooked)));
  const cleanCustomers = Math.min(1000000, Math.max(0, Math.round(input.customersAssisted)));
  try {
    await setDoc(doc(db, 'site_stats', 'public'), {
      milesFlown: cleanMiles,
      hotelNightsBooked: cleanNights,
      customersAssisted: cleanCustomers,
      lastInquiryId: 'owner_sync',
      updatedAt: serverTimestamp(),
    });
    return {
      milesFlown: cleanMiles,
      hotelNightsBooked: cleanNights,
      customersAssisted: cleanCustomers,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function sanitizeSafeRef(rawRef: string): string {
  const safeRefBase = rawRef.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return safeRefBase.length >= 4 ? safeRefBase : `${safeRefBase}0000`.slice(0, 4);
}

function serializeWorkspacePayload(workspace: TripWorkspace) {
  const cleanSelectedDates = workspace.selectedDates
    .filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
    .slice(0, 90);

  const cleanHotels = workspace.hotelBookings.slice(0, 30).map((b) => ({
    id: String(b.id || '').slice(0, 64),
    hotelName: String(b.hotelName || '').trim().slice(0, 140),
    neighborhood: String(b.neighborhood || '').trim().slice(0, 120),
    checkIn: String(b.checkIn || '').trim().slice(0, 20),
    checkOut: String(b.checkOut || '').trim().slice(0, 20),
    confirmationCode: String(b.confirmationCode || '').trim().slice(0, 60),
    nightlyRate: String(b.nightlyRate || '').trim().slice(0, 40),
    status: String(b.status || 'Shortlisted').slice(0, 24),
    notes: String(b.notes || '').trim().slice(0, 500),
  }));

  const cleanDayPlans = Object.values(workspace.dayPlans)
    .filter((dp) => dp && typeof dp.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dp.date))
    .slice(0, 90)
    .map((dp) => ({
      date: String(dp.date).trim().slice(0, 20),
      title: String(dp.title || '').trim().slice(0, 160),
      morning: String(dp.morning || '').trim().slice(0, 400),
      afternoon: String(dp.afternoon || '').trim().slice(0, 400),
      evening: String(dp.evening || '').trim().slice(0, 400),
      notes: String(dp.notes || '').trim().slice(0, 600),
      conciergeComment: String(dp.conciergeComment || '').trim().slice(0, 800),
    }));

  const cleanWorkbookItems = workspace.workbookItems.slice(0, 100).map((item) => ({
    id: String(item.id || '').slice(0, 64),
    category: String(item.category || 'Other').slice(0, 32),
    title: String(item.title || '').trim().slice(0, 160),
    date: String(item.date || '').trim().slice(0, 20),
    details: String(item.details || '').trim().slice(0, 500),
  }));

  const cleanChecklist = workspace.checklist.slice(0, 60).map((c) => ({
    id: String(c.id || '').slice(0, 64),
    label: String(c.label || '').trim().slice(0, 200),
    done: Boolean(c.done),
  }));

  return {
    selectedDates: cleanSelectedDates,
    hotelBookings: cleanHotels,
    dayPlans: cleanDayPlans,
    generalNotes: workspace.generalNotes.trim().slice(0, 4000),
    conciergeQuestions: workspace.conciergeQuestions.trim().slice(0, 4000),
    conciergeCalendarNote: (workspace.conciergeCalendarNote || '').trim().slice(0, 2000),
    workbookItems: cleanWorkbookItems,
    checklist: cleanChecklist,
  };
}

export async function syncTripWorkspaceToFirestore(
  trip: SubmittedRequest,
  workspace: TripWorkspace,
  updatedBy: 'traveler' | 'concierge' = 'traveler'
): Promise<void> {
  const safeRef = sanitizeSafeRef(trip.referenceCode);
  const snapshotId = makeFirestoreDocId(safeRef);
  const path = `trip_workspaces/${snapshotId}`;

  const cleanDestination = trip.form.destination.trim().slice(0, 200) || 'Trip Plan';
  const cleanTravelerName = (trip.form.travelerName || '').trim().slice(0, 100);
  const cleanTravelerContact = (trip.form.travelerContact || '').trim().slice(0, 160);
  const sourceHost =
    typeof window !== 'undefined' && window.location?.host
      ? window.location.host.slice(0, 80)
      : 'web';

  const serialized = serializeWorkspacePayload(workspace);

  try {
    await setDoc(doc(db, 'trip_workspaces', snapshotId), {
      referenceCode: safeRef,
      destination: cleanDestination,
      travelerName: cleanTravelerName,
      travelerContact: cleanTravelerContact,
      ...serialized,
      updatedBy,
      source: sourceHost,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface OwnerCalendarPublishInput {
  referenceCode: string;
  destination: string;
  travelerName: string;
  travelerContact: string;
  landDate: string;
  returnDate: string;
  travelMonth: string;
  duration: string;
  workspace: TripWorkspace;
}

export async function publishOwnerWorkspaceUpdate(
  input: OwnerCalendarPublishInput
): Promise<void> {
  const safeRef = sanitizeSafeRef(input.referenceCode);
  const snapshotId = makeFirestoreDocId(safeRef);
  const snapshotPath = `trip_workspaces/${snapshotId}`;
  const liveUpdatePath = `concierge_calendar_updates/${safeRef}`;

  const cleanDestination = input.destination.trim().slice(0, 200) || 'Trip Plan';
  const cleanTravelerName = input.travelerName.trim().slice(0, 100);
  const cleanTravelerContact = input.travelerContact.trim().slice(0, 160);
  const sourceHost =
    typeof window !== 'undefined' && window.location?.host
      ? window.location.host.slice(0, 80)
      : 'web';

  const serialized = serializeWorkspacePayload(input.workspace);

  try {
    await setDoc(doc(db, 'trip_workspaces', snapshotId), {
      referenceCode: safeRef,
      destination: cleanDestination,
      travelerName: cleanTravelerName,
      travelerContact: cleanTravelerContact,
      ...serialized,
      updatedBy: 'concierge',
      source: sourceHost,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, snapshotPath);
  }

  try {
    await setDoc(doc(db, 'concierge_calendar_updates', safeRef), {
      referenceCode: safeRef,
      landDate: input.landDate.trim().slice(0, 20),
      returnDate: input.returnDate.trim().slice(0, 20),
      travelMonth: input.travelMonth.trim().slice(0, 24),
      duration: input.duration.trim().slice(0, 24),
      ...serialized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, liveUpdatePath);
  }
}

export interface RetainerSubmitPayload {
  tierId: 'standby' | 'active' | 'office';
  tierName: string;
  billingCadence: 'monthly' | 'annual';
  currency: 'CAD' | 'USD' | 'EUR' | 'GBP' | 'JPY' | 'HKD' | 'AUD';
  priceCad: number;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  preferredContact: 'Phone / Text' | 'WhatsApp' | 'Email';
  travelGoals?: string;
}

const ALLOWED_RETAINER_TIERS = new Set(['standby', 'active', 'office']);
const ALLOWED_CURRENCIES = new Set(['CAD', 'USD', 'EUR', 'GBP', 'JPY', 'HKD', 'AUD']);
const ALLOWED_CONTACTS = new Set(['Phone / Text', 'WhatsApp', 'Email']);

export async function submitRetainerEnrollment(
  payload: RetainerSubmitPayload
): Promise<{ referenceCode: string; enrollmentId: string }> {
  const cleanName = payload.customerName.trim().slice(0, 100);
  const cleanEmail = (payload.customerEmail || '').trim().slice(0, 160);
  const cleanPhone = (payload.customerPhone || '').trim().slice(0, 60);
  const preferredContact = ALLOWED_CONTACTS.has(payload.preferredContact)
    ? payload.preferredContact
    : 'Phone / Text';

  if (!cleanName) {
    throw new Error('Please enter your full name to continue.');
  }
  if (preferredContact === 'Email') {
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
  } else {
    if (!cleanPhone) {
      throw new Error(
        preferredContact === 'WhatsApp'
          ? 'Please enter your WhatsApp number.'
          : 'Please enter your phone number.'
      );
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address or leave it blank.');
    }
  }

  const safeRef = `HKK-RET-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const enrollmentId = makeFirestoreDocId(safeRef);
  const path = `retainer_enrollments/${enrollmentId}`;

  const tierId = ALLOWED_RETAINER_TIERS.has(payload.tierId) ? payload.tierId : 'active';
  const billingCadence = payload.billingCadence === 'monthly' ? 'monthly' : 'annual';
  const currency = ALLOWED_CURRENCIES.has(payload.currency) ? payload.currency : 'CAD';
  const priceCad = Math.min(50000, Math.max(0, Math.round(payload.priceCad)));
  const sourceHost =
    typeof window !== 'undefined' && window.location?.host
      ? window.location.host.slice(0, 80)
      : 'web';

  try {
    await setDoc(doc(db, 'retainer_enrollments', enrollmentId), {
      referenceCode: safeRef,
      tierId,
      tierName: payload.tierName.trim().slice(0, 60) || 'Active Traveler',
      billingCadence,
      currency,
      priceCad,
      customerName: cleanName,
      customerEmail: cleanEmail,
      customerPhone: cleanPhone,
      preferredContact,
      travelGoals: (payload.travelGoals || '').trim().slice(0, 1200),
      ownerStatus: 'Pending Payment',
      ownerNotes: '',
      source: sourceHost,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return { referenceCode: safeRef, enrollmentId };
}

export async function submitInquiryPlanSelection(
  referenceCode: string,
  selectedPlan: string
): Promise<void> {
  const safeRef = sanitizeSafeRef(referenceCode);
  const cleanPlan = selectedPlan.trim().slice(0, 60);
  if (!cleanPlan) return;
  const selectionId = makeFirestoreDocId(safeRef);
  const path = `inquiry_plan_selections/${selectionId}`;
  const sourceHost =
    typeof window !== 'undefined' && window.location?.host
      ? window.location.host.slice(0, 80)
      : 'web';

  try {
    await setDoc(doc(db, 'inquiry_plan_selections', selectionId), {
      referenceCode: safeRef,
      selectedPlan: cleanPlan,
      source: sourceHost,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}


