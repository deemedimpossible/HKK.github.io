import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  Lock,
  LogOut,
  Save,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import {
  BUDGET_TIERS,
  calculateNightCount,
  deriveAirportCode,
  formatShortDate,
} from '../data/travelForm';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  OWNER_ADMIN_EMAIL,
} from '../firebase';
import { playSoftClick } from '../utils/sound';

type OwnerStatus = 'New' | 'Reviewing' | 'Itinerary Sent' | 'Booked' | 'Archived';
type StatusFilter = 'All' | OwnerStatus;
type FlightFilter = 'All' | 'Yes' | 'No';

interface FirestoreInquiryRecord {
  id: string;
  referenceCode: string;
  travelerName: string;
  travelerContact: string;
  flightBooked: 'Yes' | 'No';
  destination: string;
  flightNumber: string;
  travelMonth: string;
  duration: string;
  landDate: string;
  returnDate: string;
  firstTime: 'Yes' | 'No' | '';
  budget: string;
  highlights: string;
  missed: string;
  excitedFor: string;
  googleFormStatus: 'synced' | 'unverified' | 'unavailable';
  ownerStatus: OwnerStatus;
  ownerNotes: string;
  source: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface OwnerDashboardPageProps {
  soundEnabled: boolean;
  onBackHome: () => void;
}

const OWNER_STATUSES: OwnerStatus[] = ['New', 'Reviewing', 'Itinerary Sent', 'Booked', 'Archived'];

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof val.toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export function OwnerDashboardPage({ soundEnabled, onBackHome }: OwnerDashboardPageProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [inquiries, setInquiries] = useState<FirestoreInquiryRecord[]>([]);
  const [loadingInquiries, setLoadingInquiries] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [flightFilter, setFlightFilter] = useState<FlightFilter>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [firestoreAsyncError, setFirestoreAsyncError] = useState<Error | null>(null);

  if (firestoreAsyncError) {
    throw firestoreAsyncError;
  }

  const isAuthorizedOwner = Boolean(
    user && user.email?.toLowerCase() === OWNER_ADMIN_EMAIL && user.emailVerified
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !isAuthorizedOwner) {
      setInquiries([]);
      return;
    }

    setLoadingInquiries(true);
    const q = query(collection(db, 'inquiries'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const nextList: FirestoreInquiryRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            referenceCode: String(data.referenceCode || docSnap.id),
            travelerName: String(data.travelerName || ''),
            travelerContact: String(data.travelerContact || ''),
            flightBooked: data.flightBooked === 'Yes' ? 'Yes' : 'No',
            destination: String(data.destination || ''),
            flightNumber: String(data.flightNumber || ''),
            travelMonth: String(data.travelMonth || ''),
            duration: String(data.duration || ''),
            landDate: String(data.landDate || ''),
            returnDate: String(data.returnDate || ''),
            firstTime:
              data.firstTime === 'Yes' || data.firstTime === 'No' ? data.firstTime : '',
            budget: String(data.budget || ''),
            highlights: String(data.highlights || ''),
            missed: String(data.missed || ''),
            excitedFor: String(data.excitedFor || ''),
            googleFormStatus:
              data.googleFormStatus === 'synced' || data.googleFormStatus === 'unverified'
                ? data.googleFormStatus
                : 'unavailable',
            ownerStatus: OWNER_STATUSES.includes(data.ownerStatus as OwnerStatus)
              ? (data.ownerStatus as OwnerStatus)
              : 'New',
            ownerNotes: String(data.ownerNotes || ''),
            source: String(data.source || ''),
            createdAtMs: timestampToMs(data.createdAt),
            updatedAtMs: timestampToMs(data.updatedAt),
          };
        });
        setInquiries(nextList);
        setLoadingInquiries(false);
      },
      (error) => {
        setLoadingInquiries(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'inquiries');
        } catch (wrapped) {
          setFirestoreAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    return () => unsub();
  }, [authReady, isAuthorizedOwner]);

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (msg.includes('unauthorized-domain')) {
        setAuthError(
          'This domain is not yet allowlisted in Firebase Authentication Authorized Domains.'
        );
      } else {
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const filteredInquiries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inquiries.filter((item) => {
      if (statusFilter !== 'All' && item.ownerStatus !== statusFilter) return false;
      if (flightFilter !== 'All' && item.flightBooked !== flightFilter) return false;
      if (!q) return true;
      return (
        item.destination.toLowerCase().includes(q) ||
        item.referenceCode.toLowerCase().includes(q) ||
        item.travelerName.toLowerCase().includes(q) ||
        item.travelerContact.toLowerCase().includes(q) ||
        item.flightNumber.toLowerCase().includes(q) ||
        item.ownerNotes.toLowerCase().includes(q)
      );
    });
  }, [inquiries, statusFilter, flightFilter, searchQuery]);

  const counts = useMemo(() => {
    const newCount = inquiries.filter((i) => i.ownerStatus === 'New').length;
    const activeCount = inquiries.filter(
      (i) => i.ownerStatus === 'Reviewing' || i.ownerStatus === 'Itinerary Sent' || i.ownerStatus === 'Booked'
    ).length;
    return { total: inquiries.length, newCount, activeCount };
  }, [inquiries]);

  const handleStatusChange = async (item: FirestoreInquiryRecord, nextStatus: OwnerStatus) => {
    playSoftClick(soundEnabled);
    setSavingId(item.id);
    const docPath = `inquiries/${item.id}`;
    try {
      await updateDoc(doc(db, 'inquiries', item.id), {
        ownerStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setBannerMsg(`Updated ${item.referenceCode} status to ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveNotes = async (item: FirestoreInquiryRecord) => {
    playSoftClick(soundEnabled);
    setSavingId(item.id);
    const nextNotes = (noteDrafts[item.id] ?? item.ownerNotes).trim().slice(0, 2000);
    const docPath = `inquiries/${item.id}`;
    try {
      await updateDoc(doc(db, 'inquiries', item.id), {
        ownerNotes: nextNotes,
        updatedAt: serverTimestamp(),
      });
      setBannerMsg(`Saved concierge notes for ${item.referenceCode}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteInquiry = async (item: FirestoreInquiryRecord) => {
    playSoftClick(soundEnabled);
    setSavingId(item.id);
    const docPath = `inquiries/${item.id}`;
    try {
      await deleteDoc(doc(db, 'inquiries', item.id));
      setConfirmDeleteId(null);
      setBannerMsg(`Removed inquiry ${item.referenceCode}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    } finally {
      setSavingId(null);
    }
  };

  const handleCopyBrief = async (item: FirestoreInquiryRecord) => {
    const budgetTier = BUDGET_TIERS.find((b) => b.value === item.budget);
    const lines = [
      `HKK Concierge Travel · Inquiry ${item.referenceCode}`,
      `Submitted: ${new Date(item.createdAtMs).toLocaleString()}`,
      `Status: ${item.ownerStatus}`,
      item.travelerName ? `Traveler: ${item.travelerName}` : null,
      item.travelerContact ? `Contact: ${item.travelerContact}` : null,
      `Destination: ${item.destination}`,
      `Flight Booked: ${item.flightBooked}`,
      item.flightNumber ? `Flight: ${item.flightNumber}` : null,
      item.flightBooked === 'Yes'
        ? `Dates: ${formatShortDate(item.landDate)} -> ${formatShortDate(item.returnDate)}`
        : `Timing: ${item.travelMonth} · ${item.duration}`,
      `Hotel Budget: ${budgetTier ? `${budgetTier.display}/night (${budgetTier.tierName})` : item.budget}`,
      item.excitedFor ? `Excited For:\n${item.excitedFor}` : null,
      item.highlights ? `Highlights:\n${item.highlights}` : null,
      item.missed ? `Missed Last Time:\n${item.missed}` : null,
      item.ownerNotes ? `Concierge Notes:\n${item.ownerNotes}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    await navigator.clipboard.writeText(lines);
    playSoftClick(soundEnabled);
    setCopiedId(item.id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const handleExportCsv = () => {
    const headers = [
      'Reference',
      'Submitted At',
      'Owner Status',
      'Traveler Name',
      'Contact',
      'Flight Booked',
      'Destination',
      'Flight Number',
      'Land Date',
      'Return Date',
      'Travel Month',
      'Duration',
      'Budget Tier',
      'First Time',
      'Excited For',
      'Highlights',
      'Missed',
      'Owner Notes',
      'Source',
    ];
    const rows = filteredInquiries.map((item) => [
      item.referenceCode,
      new Date(item.createdAtMs).toISOString(),
      item.ownerStatus,
      item.travelerName,
      item.travelerContact,
      item.flightBooked,
      item.destination,
      item.flightNumber,
      item.landDate,
      item.returnDate,
      item.travelMonth,
      item.duration,
      item.budget,
      item.firstTime,
      item.excitedFor,
      item.highlights,
      item.missed,
      item.ownerNotes,
      item.source,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hkk-concierge-inquiries-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-16 sm:pt-12"
    >
      <div className="mb-6 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 hover:text-[#18181B] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Travel Form
        </button>

        {user && (
          <div className="flex items-center gap-3 text-xs text-stone-600">
            <span className="hidden sm:inline">{user.email}</span>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-white hover:bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        )}
      </div>

      {/* Auth Gate: Not Signed In */}
      {!authReady ? (
        <div className="bg-white border border-[#E4DFD5] rounded-2xl p-8 sm:p-10 shadow-sm text-sm text-stone-600">
          Checking session...
        </div>
      ) : !user ? (
        <div className="max-w-xl bg-white border border-[#E4DFD5] rounded-2xl p-8 sm:p-10 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A8A]">
            <Lock className="w-3.5 h-3.5" />
            <span>Private Concierge Ledger</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#18181B] mt-2">
            Owner Dashboard
          </h1>
          <p className="text-sm sm:text-base text-stone-600 leading-relaxed mt-3">
            Every submitted travel inquiry from all travelers is captured directly in your private
            database—even when Google Forms is unreachable. Sign in with your owner Google account
            to review, annotate, and export all requests.
          </p>

          {authError && (
            <div className="mt-5 px-4 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={authLoading}
            onClick={handleSignIn}
            className="mt-6 inline-flex items-center gap-2.5 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg transition-colors"
          >
            <ShieldCheck className="w-4 h-4" />
            {authLoading ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      ) : !isAuthorizedOwner ? (
        /* Auth Gate: Signed in as someone other than the owner */
        <div className="max-w-xl bg-white border border-[#E4DFD5] rounded-2xl p-8 sm:p-10 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-[#B91C1C]">
            <Lock className="w-3.5 h-3.5" />
            <span>Access Restricted</span>
          </div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-[#18181B] mt-2">
            Owner account required
          </h1>
          <p className="text-sm text-stone-600 leading-relaxed mt-3">
            You are currently signed in as{' '}
            <span className="font-semibold text-[#18181B]">{user.email}</span>. Viewing
            client travel inquiries is restricted strictly to the HKK Concierge owner account.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Switch Account
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="px-4 py-2 text-sm font-medium text-[#18181B] bg-[#F7F5F0] hover:bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg transition-colors"
            >
              Return to Travel Form
            </button>
          </div>
        </div>
      ) : (
        /* Authorized Owner View */
        <div>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A8A]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Private Owner Dashboard · Only visible to {OWNER_ADMIN_EMAIL}</span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#18181B] mt-2">
                All Traveler Inquiries
              </h1>
              <p className="text-sm text-stone-600 mt-1.5">
                Real-time queue of every trip request submitted across devices.
              </p>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredInquiries.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-[#18181B] bg-white hover:bg-[#EDE9E0] disabled:opacity-40 border border-[#D6CFC2] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Export CSV ({filteredInquiries.length})
            </button>
          </div>

          {/* Summary Strip */}
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E4DFD5] rounded-xl p-5 shadow-sm">
              <div className="text-xs font-medium text-stone-500">Total Requests</div>
              <div className="font-mono-tabular text-2xl font-semibold text-[#18181B] mt-1">
                {counts.total}
              </div>
            </div>
            <div className="bg-white border border-[#E4DFD5] rounded-xl p-5 shadow-sm">
              <div className="text-xs font-medium text-stone-500">New / Unreviewed</div>
              <div className="font-mono-tabular text-2xl font-semibold text-[#1E3A8A] mt-1">
                {counts.newCount}
              </div>
            </div>
            <div className="bg-white border border-[#E4DFD5] rounded-xl p-5 shadow-sm">
              <div className="text-xs font-medium text-stone-500">In Progress / Booked</div>
              <div className="font-mono-tabular text-2xl font-semibold text-[#0F766E] mt-1">
                {counts.activeCount}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="mt-6 bg-white border border-[#E4DFD5] rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search destination, traveler, contact, flight, or ref..."
                  className="w-full pl-10 pr-4 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['All', 'Yes', 'No'] as FlightFilter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFlightFilter(f)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      flightFilter === f
                        ? 'bg-[#18181B] text-white border-[#18181B]'
                        : 'bg-[#F7F5F0] text-stone-700 border-[#E4DFD5] hover:bg-[#EDE9E0]'
                    }`}
                  >
                    {f === 'All' ? 'All Flights' : f === 'Yes' ? 'Flight Booked' : 'No Flight Yet'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EFECE4]">
              {(['All', ...OWNER_STATUSES] as StatusFilter[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    statusFilter === st
                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                      : 'bg-white text-stone-700 border-[#E4DFD5] hover:border-stone-400'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {bannerMsg && (
            <div className="mt-4 px-4 py-2.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-medium text-[#1E3A8A] flex items-center justify-between">
              <span>{bannerMsg}</span>
              <button
                type="button"
                onClick={() => setBannerMsg(null)}
                className="underline underline-offset-4"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Inquiries List */}
          <div className="mt-6 space-y-4">
            {loadingInquiries ? (
              <div className="bg-white border border-[#E4DFD5] rounded-2xl p-8 text-sm text-stone-600">
                Loading requests...
              </div>
            ) : filteredInquiries.length === 0 ? (
              <div className="bg-white border border-[#E4DFD5] rounded-2xl p-8 sm:p-10 text-center">
                <h2 className="font-display text-2xl font-medium text-[#18181B]">
                  No requests match your current view.
                </h2>
                <p className="text-sm text-stone-600 mt-2">
                  When travelers submit the form on any device, their briefs will appear here
                  automatically.
                </p>
              </div>
            ) : (
              filteredInquiries.map((item) => {
                const budgetInfo = BUDGET_TIERS.find((b) => b.value === item.budget);
                const nights = calculateNightCount(item.landDate, item.returnDate);
                const airportCode = deriveAirportCode(item.destination);
                const noteValue = noteDrafts[item.id] ?? item.ownerNotes;
                const noteDirty = noteValue !== item.ownerNotes;

                return (
                  <article
                    key={item.id}
                    className="bg-white border border-[#E4DFD5] rounded-2xl p-6 shadow-sm"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-[#EFECE4]">
                      <div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="font-mono-tabular font-semibold text-[#1E3A8A]">
                            {item.referenceCode}
                          </span>
                          <span className="text-stone-400">·</span>
                          <span className="text-stone-600">
                            {new Date(item.createdAtMs).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </span>
                          <span className="text-stone-400">·</span>
                          <span className="text-stone-500">
                            Google Sheet:{' '}
                            {item.googleFormStatus === 'synced'
                              ? 'Synced'
                              : 'Stored in Dashboard'}
                          </span>
                        </div>

                        <h2 className="font-display text-2xl font-medium text-[#18181B] mt-2 flex flex-wrap items-baseline gap-2.5">
                          <span>{item.destination}</span>
                          <span className="font-mono-tabular text-xs font-semibold text-stone-500">
                            {airportCode}
                          </span>
                        </h2>

                        {(item.travelerName || item.travelerContact) && (
                          <div className="text-sm text-stone-700 mt-1">
                            {item.travelerName && (
                              <span className="font-medium">{item.travelerName}</span>
                            )}
                            {item.travelerName && item.travelerContact && (
                              <span className="text-stone-400 mx-2">·</span>
                            )}
                            {item.travelerContact && (
                              <span className="font-mono-tabular text-xs text-stone-600">
                                {item.travelerContact}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <label className="sr-only" htmlFor={`status-${item.id}`}>
                          Concierge Status
                        </label>
                        <select
                          id={`status-${item.id}`}
                          value={item.ownerStatus}
                          disabled={savingId === item.id}
                          onChange={(e) =>
                            void handleStatusChange(item, e.target.value as OwnerStatus)
                          }
                          className="px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F7F5F0] border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                        >
                          {OWNER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              Status: {st}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => void handleCopyBrief(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-white hover:bg-[#F7F5F0] border border-[#D6CFC2] rounded-lg transition-colors"
                        >
                          {copiedId === item.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy Brief
                            </>
                          )}
                        </button>

                        {confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={savingId === item.id}
                              onClick={() => void handleDeleteInquiry(item)}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:text-[#18181B]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-stone-500 hover:text-[#B91C1C] bg-white border border-[#E4DFD5] rounded-lg transition-colors"
                            aria-label="Delete request"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Key Specs Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 text-sm border-b border-[#EFECE4]">
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-stone-500">
                          Flight &amp; Timing
                        </div>
                        {item.flightBooked === 'Yes' ? (
                          <div className="mt-1 font-medium text-[#18181B]">
                            <div>
                              {formatShortDate(item.landDate)} → {formatShortDate(item.returnDate)}
                            </div>
                            <div className="font-mono-tabular text-xs text-stone-600 mt-0.5">
                              {nights !== null ? `${nights} nights` : 'Dates set'}
                              {item.flightNumber ? ` · Flight ${item.flightNumber}` : ''}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-1 font-medium text-[#18181B]">
                            <div>
                              {item.travelMonth || 'Flexible month'} · {item.duration || 'Flexible'}
                            </div>
                            <div className="text-xs text-stone-600 mt-0.5">No flight booked yet</div>
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-stone-500">
                          Hotel Tier (Per Night)
                        </div>
                        <div className="mt-1 font-medium text-[#18181B]">
                          <span className="font-mono-tabular">
                            {budgetInfo ? budgetInfo.display : item.budget}
                          </span>
                          {budgetInfo && (
                            <div className="text-xs text-[#1E3A8A] mt-0.5">
                              {budgetInfo.tierName}
                            </div>
                          )}
                        </div>
                      </div>

                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-stone-500">
                          Area Familiarity
                        </div>
                        <div className="mt-1 font-medium text-[#18181B]">
                          {item.flightBooked === 'No'
                            ? 'Pre-flight Planning'
                            : item.firstTime === 'Yes'
                              ? 'First-Time Visit'
                              : item.firstTime === 'No'
                                ? 'Returning Visitor'
                                : '—'}
                        </div>
                        {item.source && (
                          <div className="text-xs text-stone-500 mt-0.5 truncate">
                            Source: {item.source}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Reflections / Wishes */}
                    {(item.excitedFor || item.highlights || item.missed) && (
                      <div className="py-4 border-b border-[#EFECE4] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
                        {item.excitedFor && (
                          <div>
                            <div className="text-[11px] uppercase tracking-wider text-stone-500 mb-1">
                              Excited For
                            </div>
                            <p className="text-stone-700 whitespace-pre-line leading-relaxed">
                              {item.excitedFor}
                            </p>
                          </div>
                        )}
                        {item.highlights && (
                          <div>
                            <div className="text-[11px] uppercase tracking-wider text-stone-500 mb-1">
                              Past Highlights
                            </div>
                            <p className="text-stone-700 whitespace-pre-line leading-relaxed">
                              {item.highlights}
                            </p>
                          </div>
                        )}
                        {item.missed && (
                          <div>
                            <div className="text-[11px] uppercase tracking-wider text-stone-500 mb-1">
                              Missed Last Time
                            </div>
                            <p className="text-stone-700 whitespace-pre-line leading-relaxed">
                              {item.missed}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Private Owner Notes */}
                    <div className="pt-4">
                      <label
                        htmlFor={`notes-${item.id}`}
                        className="block text-[11px] uppercase tracking-wider text-stone-500 mb-1.5"
                      >
                        Private Concierge Notes (Only visible to you)
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <textarea
                          id={`notes-${item.id}`}
                          rows={2}
                          value={noteValue}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="Add hotel shortlists, rail ideas, or follow-up notes..."
                          className="flex-1 px-3.5 py-2 text-xs sm:text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                        />
                        <button
                          type="button"
                          disabled={!noteDirty || savingId === item.id}
                          onClick={() => void handleSaveNotes(item)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-stretch"
                        >
                          <Save className="w-3.5 h-3.5" />
                          Save Note
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
}
