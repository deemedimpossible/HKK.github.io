import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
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

  try {
    await setDoc(doc(db, 'inquiries', docId), {
      referenceCode: safeRef,
      travelerName: (payload.travelerName || '').trim().slice(0, 100),
      travelerContact: (payload.travelerContact || '').trim().slice(0, 160),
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
      googleFormStatus,
      ownerStatus: 'New',
      ownerNotes: '',
      source: sourceHost,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return { referenceCode: safeRef, googleFormStatus };
}
