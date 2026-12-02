const GOOGLE_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSctchXmi4M5oOlYtXTt2WuR83dav5rMOFB9wvUyhsEBBZO-6w/formResponse';

export interface TravelSubmitPayload {
  flightBooked: 'Yes' | 'No';
  destination: string;
  flightNumber?: string;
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
): Promise<{ referenceCode: string }> {
  // 1. Try server-side proxy when Express backend is running
  try {
    const res = await fetch('/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to submit your inquiry right now.');
      }
      return { referenceCode: data.referenceCode || makeReferenceCode() };
    }

    // If static hosting (e.g. GitHub Pages) returns 404/405 HTML, fall through to direct Google Form submit
    if (res.status !== 404 && res.status !== 405 && !res.ok) {
      throw new Error('Unable to submit your inquiry right now.');
    }
  } catch (err) {
    if (err instanceof Error && err.message && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }

  // 2. Fallback for static hosting (GitHub Pages): direct browser no-cors POST to Google Forms
  const params = buildGoogleFormParams(payload);
  await fetch(GOOGLE_FORM_URL, {
    method: 'POST',
    mode: 'no-cors',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });

  return { referenceCode: makeReferenceCode() };
}
