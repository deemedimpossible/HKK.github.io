import type { TravelFormState } from './travelForm';

export type RequestTrackingStatus = 'Submitted' | 'Updated Locally' | 'Re-submitted';

export interface SubmittedRequest {
  id: string;
  referenceCode: string;
  submittedAt: string;
  updatedAt: string;
  customerStatus: RequestTrackingStatus;
  personalNote: string;
  form: TravelFormState;
}

const STORAGE_KEY = 'hkk_concierge_requests_v1';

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

export function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
