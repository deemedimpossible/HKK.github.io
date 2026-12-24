import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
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
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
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
  RETAINER_STATUS_OPTIONS,
  RETAINER_TIERS,
  type BillingCadence,
  type PreferredContactMethod,
  type RetainerEnrollmentStatus,
  type RetainerTierId,
} from '../data/retainers';
import {
  createDefaultWorkspace,
  type ChecklistItem,
  type DayPlanEntry,
  type HotelBooking,
  type TripWorkspace,
  type WorkbookCustomItem,
} from '../data/requestHistory';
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
import {
  DEFAULT_CAD_RATES,
  formatCurrencyValue,
  formatRawBudgetValue,
  formatTierDisplay,
  roundNiceCurrencyAmount,
  type CurrencyCode,
} from '../utils/currency';
import { playSoftClick } from '../utils/sound';
import {
  fetchPublicSiteStats,
  publishOwnerWorkspaceUpdate,
  saveOwnerSiteStats,
  type PublicSiteStats,
} from '../utils/submitForm';
import {
  OwnerCustomerWorkspaceView,
  type OwnerSchedulePatch,
  type SyncedWorkspaceRecord,
} from './OwnerCustomerWorkspaceView';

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
  additionalInfo: string;
  selectedPlan: string;
  googleFormStatus: 'synced' | 'unverified' | 'unavailable';
  ownerStatus: OwnerStatus;
  ownerNotes: string;
  source: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface FirestoreRetainerRecord {
  id: string;
  referenceCode: string;
  tierId: RetainerTierId;
  tierName: string;
  billingCadence: BillingCadence;
  currency: CurrencyCode;
  priceCad: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  preferredContact: PreferredContactMethod;
  travelGoals: string;
  ownerStatus: RetainerEnrollmentStatus;
  ownerNotes: string;
  source: string;
  createdAtMs: number;
  updatedAtMs: number;
}

type DashboardViewTab = 'inquiries' | 'retainers';
type RetainerTierFilter = 'All' | RetainerTierId;

interface OwnerDashboardPageProps {
  soundEnabled: boolean;
  currency?: CurrencyCode;
  exchangeRates?: Record<CurrencyCode, number>;
  onSiteStatsChange?: (stats: PublicSiteStats) => void;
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

export function OwnerDashboardPage({
  soundEnabled,
  currency = 'CAD',
  exchangeRates = DEFAULT_CAD_RATES,
  onSiteStatsChange,
  onBackHome,
}: OwnerDashboardPageProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [inquiries, setInquiries] = useState<FirestoreInquiryRecord[]>([]);
  const [retainers, setRetainers] = useState<FirestoreRetainerRecord[]>([]);
  const [dashboardTab, setDashboardTab] = useState<DashboardViewTab>('inquiries');
  const [retainerTierFilter, setRetainerTierFilter] = useState<RetainerTierFilter>('All');
  const [retainerSearch, setRetainerSearch] = useState<string>('');
  const [retainerNoteDrafts, setRetainerNoteDrafts] = useState<Record<string, string>>({});
  const [confirmDeleteRetainerId, setConfirmDeleteRetainerId] = useState<string | null>(null);
  const [workspacesByRef, setWorkspacesByRef] = useState<Record<string, SyncedWorkspaceRecord>>({});
  const [planSelectionsByRef, setPlanSelectionsByRef] = useState<Record<string, string>>({});
  const [collapsedWorkspaceIds, setCollapsedWorkspaceIds] = useState<Record<string, boolean>>({});
  const [expandedFallbackCalendarIds, setExpandedFallbackCalendarIds] = useState<
    Record<string, boolean>
  >({});
  const [loadingInquiries, setLoadingInquiries] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [flightFilter, setFlightFilter] = useState<FlightFilter>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [savedSiteStats, setSavedSiteStats] = useState<PublicSiteStats | null>(null);
  const [milesFlownDraft, setMilesFlownDraft] = useState<string>('');
  const [hotelNightsDraft, setHotelNightsDraft] = useState<string>('');
  const [satisfiedCustomersDraft, setSatisfiedCustomersDraft] = useState<string>('');
  const [savingStats, setSavingStats] = useState<boolean>(false);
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
      setRetainers([]);
      setWorkspacesByRef({});
      return;
    }

    setLoadingInquiries(true);
    const qInquiries = query(collection(db, 'inquiries'), orderBy('createdAt', 'desc'));
    const unsubInquiries = onSnapshot(
      qInquiries,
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
            additionalInfo: String(data.additionalInfo || ''),
            selectedPlan: String(data.selectedPlan || ''),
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

    const qWorkspaces = query(collection(db, 'trip_workspaces'), orderBy('createdAt', 'desc'));
    const unsubWorkspaces = onSnapshot(
      qWorkspaces,
      (snapshot) => {
        const nextMap: Record<string, SyncedWorkspaceRecord> = {};
        for (const docSnap of snapshot.docs) {
          const data = docSnap.data();
          const refCode = String(data.referenceCode || '').trim();
          if (!refCode || nextMap[refCode]) continue;

          const selectedDates = Array.isArray(data.selectedDates)
            ? data.selectedDates.filter((d): d is string => typeof d === 'string')
            : [];

          const hotelBookings: HotelBooking[] = Array.isArray(data.hotelBookings)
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
                    b.status === 'Confirmed' || b.status === 'Reserved'
                      ? b.status
                      : 'Shortlisted',
                  notes: String(b.notes || ''),
                }))
            : [];

          const dayPlans: DayPlanEntry[] = Array.isArray(data.dayPlans)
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

          const workbookItems: WorkbookCustomItem[] = Array.isArray(data.workbookItems)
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
            : [];

          const checklist: ChecklistItem[] = Array.isArray(data.checklist)
            ? data.checklist
                .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
                .map((c, idx) => ({
                  id: String(c.id || `chk-${idx}`),
                  label: String(c.label || ''),
                  done: Boolean(c.done),
                }))
            : [];

          nextMap[refCode] = {
            id: docSnap.id,
            referenceCode: refCode,
            destination: String(data.destination || ''),
            travelerName: String(data.travelerName || ''),
            travelerContact: String(data.travelerContact || ''),
            selectedDates,
            hotelBookings,
            dayPlans,
            generalNotes: String(data.generalNotes || ''),
            conciergeQuestions: String(data.conciergeQuestions || ''),
            conciergeCalendarNote: String(data.conciergeCalendarNote || ''),
            workbookItems,
            checklist,
            updatedBy: data.updatedBy === 'concierge' ? 'concierge' : 'traveler',
            syncedAtMs: timestampToMs(data.createdAt),
          };
        }
        setWorkspacesByRef(nextMap);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'trip_workspaces');
        } catch (wrapped) {
          setFirestoreAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const qRetainers = query(collection(db, 'retainer_enrollments'), orderBy('createdAt', 'desc'));
    const unsubRetainers = onSnapshot(
      qRetainers,
      (snapshot) => {
        const nextRetainers: FirestoreRetainerRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const tierId: RetainerTierId =
            data.tierId === 'standby' || data.tierId === 'office' ? data.tierId : 'active';
          const status: RetainerEnrollmentStatus = RETAINER_STATUS_OPTIONS.includes(
            data.ownerStatus as RetainerEnrollmentStatus
          )
            ? (data.ownerStatus as RetainerEnrollmentStatus)
            : 'Pending Payment';
          return {
            id: docSnap.id,
            referenceCode: String(data.referenceCode || docSnap.id),
            tierId,
            tierName: String(data.tierName || 'Active Traveler'),
            billingCadence: data.billingCadence === 'monthly' ? 'monthly' : 'annual',
            currency: (typeof data.currency === 'string' ? data.currency : 'CAD') as CurrencyCode,
            priceCad: typeof data.priceCad === 'number' ? Math.round(data.priceCad) : 0,
            customerName: String(data.customerName || ''),
            customerEmail: String(data.customerEmail || ''),
            customerPhone: String(data.customerPhone || ''),
            preferredContact:
              data.preferredContact === 'Phone / Text' || data.preferredContact === 'WhatsApp'
                ? data.preferredContact
                : 'Email',
            travelGoals: String(data.travelGoals || ''),
            ownerStatus: status,
            ownerNotes: String(data.ownerNotes || ''),
            source: String(data.source || ''),
            createdAtMs: timestampToMs(data.createdAt),
            updatedAtMs: timestampToMs(data.updatedAt),
          };
        });
        setRetainers(nextRetainers);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'retainer_enrollments');
        } catch (wrapped) {
          setFirestoreAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const qPlanSelections = query(
      collection(db, 'inquiry_plan_selections'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const unsubPlanSelections = onSnapshot(
      qPlanSelections,
      (snapshot) => {
        const nextPlans: Record<string, string> = {};
        for (const docSnap of snapshot.docs) {
          const data = docSnap.data();
          const refCode = String(data.referenceCode || '').trim();
          const plan = String(data.selectedPlan || '').trim();
          if (!refCode || !plan || nextPlans[refCode]) continue;
          nextPlans[refCode] = plan;
        }
        setPlanSelectionsByRef(nextPlans);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'inquiry_plan_selections');
        } catch (wrapped) {
          setFirestoreAsyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    return () => {
      unsubInquiries();
      unsubWorkspaces();
      unsubRetainers();
      unsubPlanSelections();
    };
  }, [authReady, isAuthorizedOwner]);

  useEffect(() => {
    if (!authReady || !isAuthorizedOwner) {
      return;
    }
    let cancelled = false;
    void fetchPublicSiteStats()
      .then((existingStats) => {
        if (cancelled || !existingStats) return;
        setSavedSiteStats(existingStats);
        setMilesFlownDraft(
          existingStats.milesFlown !== null ? String(existingStats.milesFlown) : ''
        );
        setHotelNightsDraft(
          existingStats.hotelNightsBooked !== null ? String(existingStats.hotelNightsBooked) : ''
        );
        setSatisfiedCustomersDraft(
          existingStats.customersAssisted !== null ? String(existingStats.customersAssisted) : ''
        );
        onSiteStatsChange?.(existingStats);
      })
      .catch((error) => {
        if (!cancelled) {
          setFirestoreAsyncError(error instanceof Error ? error : new Error(String(error)));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, isAuthorizedOwner, onSiteStatsChange]);

  const handleSaveSiteStats = async () => {
    const miles = Number(milesFlownDraft || 0);
    const nights = Number(hotelNightsDraft || 0);
    const customers = Number(satisfiedCustomersDraft || 0);
    if (
      !Number.isFinite(miles) ||
      miles < 0 ||
      !Number.isFinite(nights) ||
      nights < 0 ||
      !Number.isFinite(customers) ||
      customers < 0
    ) {
      return;
    }
    setSavingStats(true);
    playSoftClick(soundEnabled);
    try {
      const saved = await saveOwnerSiteStats({
        milesFlown: miles,
        hotelNightsBooked: nights,
        customersAssisted: customers,
      });
      setSavedSiteStats(saved);
      setMilesFlownDraft(String(saved.milesFlown ?? 0));
      setHotelNightsDraft(String(saved.hotelNightsBooked ?? 0));
      setSatisfiedCustomersDraft(String(saved.customersAssisted ?? 0));
      onSiteStatsChange?.(saved);
      setBannerMsg('Updated storefront milestones.');
    } catch (error) {
      setFirestoreAsyncError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      setSavingStats(false);
    }
  };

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

  const inquiriesWithResolvedPlan = useMemo(() => {
    return inquiries.map((item) => {
      const latestPlan = planSelectionsByRef[item.referenceCode];
      if (!latestPlan || latestPlan === item.selectedPlan) return item;
      return { ...item, selectedPlan: latestPlan };
    });
  }, [inquiries, planSelectionsByRef]);

  const filteredInquiries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inquiriesWithResolvedPlan.filter((item) => {
      if (statusFilter !== 'All' && item.ownerStatus !== statusFilter) return false;
      if (flightFilter !== 'All' && item.flightBooked !== flightFilter) return false;
      if (!q) return true;
      const ws = workspacesByRef[item.referenceCode];
      const workspaceMatches = Boolean(
        ws &&
          (ws.generalNotes.toLowerCase().includes(q) ||
            ws.conciergeQuestions.toLowerCase().includes(q) ||
            ws.conciergeCalendarNote.toLowerCase().includes(q) ||
            ws.hotelBookings.some((b) => b.hotelName.toLowerCase().includes(q)) ||
            ws.workbookItems.some((w) => w.title.toLowerCase().includes(q)) ||
            ws.dayPlans.some(
              (dp) =>
                dp.title.toLowerCase().includes(q) ||
                (dp.conciergeComment || '').toLowerCase().includes(q)
            ))
      );
      return (
        item.destination.toLowerCase().includes(q) ||
        item.referenceCode.toLowerCase().includes(q) ||
        item.travelerName.toLowerCase().includes(q) ||
        item.travelerContact.toLowerCase().includes(q) ||
        item.flightNumber.toLowerCase().includes(q) ||
        item.additionalInfo.toLowerCase().includes(q) ||
        item.selectedPlan.toLowerCase().includes(q) ||
        item.ownerNotes.toLowerCase().includes(q) ||
        workspaceMatches
      );
    });
  }, [inquiriesWithResolvedPlan, workspacesByRef, statusFilter, flightFilter, searchQuery]);

  const counts = useMemo(() => {
    const newCount = inquiries.filter((i) => i.ownerStatus === 'New').length;
    const activeCount = inquiries.filter(
      (i) => i.ownerStatus === 'Reviewing' || i.ownerStatus === 'Itinerary Sent' || i.ownerStatus === 'Booked'
    ).length;
    return { total: inquiries.length, newCount, activeCount };
  }, [inquiries]);

  const retainerCountsByTier = useMemo(() => {
    return {
      total: retainers.length,
      standby: retainers.filter((r) => r.tierId === 'standby').length,
      active: retainers.filter((r) => r.tierId === 'active').length,
      office: retainers.filter((r) => r.tierId === 'office').length,
    };
  }, [retainers]);

  const filteredRetainers = useMemo(() => {
    const q = retainerSearch.trim().toLowerCase();
    return retainers.filter((r) => {
      if (retainerTierFilter !== 'All' && r.tierId !== retainerTierFilter) return false;
      if (!q) return true;
      return (
        r.customerName.toLowerCase().includes(q) ||
        r.customerEmail.toLowerCase().includes(q) ||
        r.customerPhone.toLowerCase().includes(q) ||
        r.tierName.toLowerCase().includes(q) ||
        r.referenceCode.toLowerCase().includes(q) ||
        r.travelGoals.toLowerCase().includes(q) ||
        r.ownerNotes.toLowerCase().includes(q)
      );
    });
  }, [retainers, retainerTierFilter, retainerSearch]);

  const handleRetainerStatusChange = async (
    item: FirestoreRetainerRecord,
    nextStatus: RetainerEnrollmentStatus
  ) => {
    playSoftClick(soundEnabled);
    setSavingId(item.id);
    const docPath = `retainer_enrollments/${item.id}`;
    try {
      await updateDoc(doc(db, 'retainer_enrollments', item.id), {
        ownerStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setBannerMsg(`Updated ${item.customerName} (${item.tierName}) status to ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveRetainerNotes = async (item: FirestoreRetainerRecord) => {
    playSoftClick(soundEnabled);
    setSavingId(item.id);
    const nextNotes = (retainerNoteDrafts[item.id] ?? item.ownerNotes).trim().slice(0, 2000);
    const docPath = `retainer_enrollments/${item.id}`;
    try {
      await updateDoc(doc(db, 'retainer_enrollments', item.id), {
        ownerNotes: nextNotes,
        updatedAt: serverTimestamp(),
      });
      setBannerMsg(`Saved notes for ${item.customerName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteRetainer = async (item: FirestoreRetainerRecord) => {
    playSoftClick(soundEnabled);
    setSavingId(item.id);
    const docPath = `retainer_enrollments/${item.id}`;
    try {
      await deleteDoc(doc(db, 'retainer_enrollments', item.id));
      setConfirmDeleteRetainerId(null);
      setBannerMsg(`Removed retainer entry ${item.referenceCode}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    } finally {
      setSavingId(null);
    }
  };

  const handleExportRetainersCsv = () => {
    const headers = [
      'Reference',
      'Submitted At',
      'Status',
      'Tier',
      'Billing Cadence',
      'Price (CAD)',
      'Name',
      'Email',
      'Phone',
      'Preferred Contact',
      'Travel Goals',
      'Owner Notes',
    ];
    const rows = filteredRetainers.map((r) => [
      r.referenceCode,
      new Date(r.createdAtMs).toISOString(),
      r.ownerStatus,
      r.tierName,
      r.billingCadence,
      String(r.priceCad),
      r.customerName,
      r.customerEmail,
      r.customerPhone,
      r.preferredContact,
      r.travelGoals,
      r.ownerNotes,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hkk-retainer-members-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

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

  const handleOwnerAutoSaveWorkspace = async (
    item: FirestoreInquiryRecord,
    nextWorkspace: TripWorkspace,
    schedulePatch?: OwnerSchedulePatch
  ) => {
    const nextLand = schedulePatch ? schedulePatch.landDate : item.landDate;
    const nextReturn = schedulePatch ? schedulePatch.returnDate : item.returnDate;
    const nextMonth = schedulePatch ? schedulePatch.travelMonth : item.travelMonth;
    const nextDuration = schedulePatch ? schedulePatch.duration : item.duration;

    await publishOwnerWorkspaceUpdate({
      referenceCode: item.referenceCode,
      destination: item.destination,
      travelerName: item.travelerName,
      travelerContact: item.travelerContact,
      landDate: nextLand,
      returnDate: nextReturn,
      travelMonth: nextMonth,
      duration: nextDuration,
      workspace: nextWorkspace,
    });

    if (schedulePatch) {
      const docPath = `inquiries/${item.id}`;
      try {
        await updateDoc(doc(db, 'inquiries', item.id), {
          landDate: nextLand.trim().slice(0, 20),
          returnDate: nextReturn.trim().slice(0, 20),
          travelMonth: nextMonth.trim().slice(0, 24),
          duration: nextDuration.trim().slice(0, 24),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, docPath);
      }
    }
  };

  const handleCopyBrief = async (item: FirestoreInquiryRecord) => {
    const budgetTier = BUDGET_TIERS.find((b) => b.value === item.budget);
    const ws = workspacesByRef[item.referenceCode];
    const lines = [
      `HKK Concierge Travel · Inquiry ${item.referenceCode}`,
      `Submitted: ${new Date(item.createdAtMs).toLocaleString()}`,
      `Status: ${item.ownerStatus}`,
      item.selectedPlan ? `Selected Tier: ${item.selectedPlan}` : null,
      item.travelerName ? `Traveler: ${item.travelerName}` : null,
      item.travelerContact ? `Contact: ${item.travelerContact}` : null,
      `Destination: ${item.destination}`,
      `Flight Booked: ${item.flightBooked}`,
      item.flightNumber ? `Flight: ${item.flightNumber}` : null,
      item.flightBooked === 'Yes'
        ? `Dates: ${formatShortDate(item.landDate)} -> ${formatShortDate(item.returnDate)}`
        : `Timing: ${item.travelMonth} · ${item.duration}`,
      `Hotel Budget (${currency}): ${
        budgetTier
          ? `${formatTierDisplay(budgetTier.value, currency, exchangeRates)}/night (${budgetTier.tierName})`
          : formatRawBudgetValue(item.budget, currency, exchangeRates)
      }`,
      item.excitedFor ? `Excited For:\n${item.excitedFor}` : null,
      item.highlights ? `Highlights:\n${item.highlights}` : null,
      item.missed ? `Missed Last Time:\n${item.missed}` : null,
      item.additionalInfo ? `Additional Info / Concerns:\n${item.additionalInfo}` : null,
      ws?.selectedDates.length ? `Selected Calendar Days: ${ws.selectedDates.join(', ')}` : null,
      ws?.conciergeCalendarNote ? `Concierge Calendar Update:\n${ws.conciergeCalendarNote}` : null,
      ws?.generalNotes ? `Traveler Trip Notes:\n${ws.generalNotes}` : null,
      ws?.conciergeQuestions ? `Traveler Questions:\n${ws.conciergeQuestions}` : null,
      ws?.hotelBookings.length
        ? `Hotel Bookings:\n${ws.hotelBookings
            .map((b) => `- ${b.hotelName} (${b.status}): ${b.checkIn || 'TBD'} -> ${b.checkOut || 'TBD'}`)
            .join('\n')}`
        : null,
      ws?.dayPlans.length
        ? `Day-by-Day Plans:\n${ws.dayPlans
            .map(
              (dp) =>
                `- ${dp.date}: ${dp.title || dp.morning || dp.afternoon || dp.evening || dp.notes}${
                  dp.conciergeComment ? ` [Concierge: ${dp.conciergeComment}]` : ''
                }`
            )
            .join('\n')}`
        : null,
      ws?.workbookItems.length
        ? `Workbook Entries:\n${ws.workbookItems
            .map((w) => `- [${w.category}] ${w.title}${w.date ? ` (${w.date})` : ''}`)
            .join('\n')}`
        : null,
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
      'Selected Tier',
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
      'Additional Info',
      'Owner Notes',
      'Source',
    ];
    const rows = filteredInquiries.map((item) => [
      item.referenceCode,
      new Date(item.createdAtMs).toISOString(),
      item.ownerStatus,
      item.selectedPlan,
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
      item.additionalInfo,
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

          {/* Storefront Milestones Manual Editor (Owner Only) */}
          <div className="mt-4 bg-white border border-[#E4DFD5] rounded-2xl p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <div className="text-xs font-medium text-[#1E3A8A]">
                  Storefront Milestones · Manual Entry Only
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  Shown under the Boarding Pass on the home page. Only editable when signed in as{' '}
                  {OWNER_ADMIN_EMAIL}.
                </p>
              </div>
              {savedSiteStats && (
                <span className="font-mono-tabular text-[11px] text-stone-500 shrink-0">
                  Live on site
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Miles Flown
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  value={milesFlownDraft}
                  onChange={(e) => setMilesFlownDraft(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 font-mono-tabular text-sm font-semibold text-[#18181B] bg-[#F7F5F0] border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Hotel Nights Booked
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  value={hotelNightsDraft}
                  onChange={(e) => setHotelNightsDraft(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 font-mono-tabular text-sm font-semibold text-[#18181B] bg-[#F7F5F0] border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Satisfied Customers
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  value={satisfiedCustomersDraft}
                  onChange={(e) => setSatisfiedCustomersDraft(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 font-mono-tabular text-sm font-semibold text-[#18181B] bg-[#F7F5F0] border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
                />
              </div>
              <button
                type="button"
                disabled={savingStats}
                onClick={handleSaveSiteStats}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {savingStats ? 'Saving...' : 'Save Milestones'}
              </button>
            </div>
          </div>

          {/* Dashboard Section Switcher */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Owner dashboard sections"
              className="inline-flex items-center gap-1 p-1 bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg"
            >
              <button
                type="button"
                role="tab"
                aria-selected={dashboardTab === 'inquiries'}
                onClick={() => setDashboardTab('inquiries')}
                className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  dashboardTab === 'inquiries'
                    ? 'bg-white text-[#1E3A8A] shadow-sm'
                    : 'text-stone-600 hover:text-[#18181B]'
                }`}
              >
                Travel Inquiries ({inquiries.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={dashboardTab === 'retainers'}
                onClick={() => setDashboardTab('retainers')}
                className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  dashboardTab === 'retainers'
                    ? 'bg-white text-[#1E3A8A] shadow-sm'
                    : 'text-stone-600 hover:text-[#18181B]'
                }`}
              >
                Retainer Members ({retainers.length})
              </button>
            </div>

            {dashboardTab === 'retainers' && (
              <button
                type="button"
                onClick={handleExportRetainersCsv}
                disabled={filteredRetainers.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#18181B] bg-white hover:bg-[#EDE9E0] disabled:opacity-40 border border-[#D6CFC2] rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export Retainers CSV ({filteredRetainers.length})
              </button>
            )}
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

          {dashboardTab === 'retainers' ? (
            <div className="mt-6 space-y-6">
              {/* Tier Breakdown Strip */}
              <div
                className={`grid grid-cols-1 sm:grid-cols-3 ${
                  retainerCountsByTier.standby > 0 ? 'lg:grid-cols-4' : ''
                } gap-4`}
              >
                <div className="bg-white border border-[#E4DFD5] rounded-xl p-4 shadow-sm">
                  <div className="text-xs font-medium text-stone-500">All Retainer Signups</div>
                  <div className="font-mono-tabular text-2xl font-semibold text-[#18181B] mt-1">
                    {retainerCountsByTier.total}
                  </div>
                </div>
                {retainerCountsByTier.standby > 0 && (
                  <div className="bg-white border border-[#E4DFD5] rounded-xl p-4 shadow-sm">
                    <div className="text-xs font-medium text-stone-500">
                      Standby Concierge (Legacy)
                    </div>
                    <div className="font-mono-tabular text-2xl font-semibold text-[#18181B] mt-1">
                      {retainerCountsByTier.standby}
                    </div>
                  </div>
                )}
                <div className="bg-[#EFF6FF]/70 border border-[#BFDBFE] rounded-xl p-4 shadow-sm">
                  <div className="text-xs font-medium text-[#1E3A8A]">Active Traveler</div>
                  <div className="font-mono-tabular text-2xl font-semibold text-[#1E3A8A] mt-1">
                    {retainerCountsByTier.active}
                  </div>
                </div>
                <div className="bg-white border border-[#E4DFD5] rounded-xl p-4 shadow-sm">
                  <div className="text-xs font-medium text-stone-500">Private Travel Desk</div>
                  <div className="font-mono-tabular text-2xl font-semibold text-[#0F766E] mt-1">
                    {retainerCountsByTier.office}
                  </div>
                </div>
              </div>

              {/* Filter & Search by Tier */}
              <div className="bg-white border border-[#E4DFD5] rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={retainerSearch}
                    onChange={(e) => setRetainerSearch(e.target.value)}
                    placeholder="Search member name, email, phone, tier, or ref..."
                    className="w-full pl-10 pr-4 py-2 text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRetainerTierFilter('All')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      retainerTierFilter === 'All'
                        ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                        : 'bg-white text-stone-700 border-[#E4DFD5] hover:border-stone-400'
                    }`}
                  >
                    All Tiers ({retainerCountsByTier.total})
                  </button>
                  {RETAINER_TIERS.map((tier) => (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setRetainerTierFilter(tier.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        retainerTierFilter === tier.id
                          ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                          : 'bg-white text-stone-700 border-[#E4DFD5] hover:border-stone-400'
                      }`}
                    >
                      {tier.name} ({retainerCountsByTier[tier.id]})
                    </button>
                  ))}
                </div>
              </div>

              {/* Members Grouped / Listed */}
              {filteredRetainers.length === 0 ? (
                <div className="bg-white border border-[#E4DFD5] rounded-2xl p-8 sm:p-10 text-center">
                  <h2 className="font-display text-2xl font-medium text-[#18181B]">
                    No retainer selections yet.
                  </h2>
                  <p className="text-sm text-stone-600 mt-2">
                    When travelers select a Concierge Retainer and complete checkout, their name,
                    contact info, and tier selection will appear here grouped by tier.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {[
                    ...RETAINER_TIERS.map((t) => ({ id: t.id, index: t.index, name: t.name })),
                    ...(retainerCountsByTier.standby > 0
                      ? [{ id: 'standby' as RetainerTierId, index: '—', name: 'Standby Concierge (Legacy)' }]
                      : []),
                  ]
                    .filter((tier) => retainerTierFilter === 'All' || tier.id === retainerTierFilter)
                    .map((tier) => {
                    const tierMembers = filteredRetainers.filter((r) => r.tierId === tier.id);
                    if (tierMembers.length === 0) return null;
                    return (
                      <section
                        key={tier.id}
                        aria-label={`${tier.name} members`}
                        className="space-y-3"
                      >
                        <div className="flex items-baseline justify-between border-b border-[#E4DFD5] pb-2">
                          <h2 className="font-display text-xl font-medium text-[#18181B]">
                            {tier.index}. {tier.name}
                          </h2>
                          <span className="font-mono-tabular text-xs text-stone-500">
                            {tierMembers.length}{' '}
                            {tierMembers.length === 1 ? 'member' : 'members'}
                          </span>
                        </div>

                        <div className="space-y-3">
                          {tierMembers.map((member) => {
                            const noteValue =
                              retainerNoteDrafts[member.id] ?? member.ownerNotes;
                            const noteDirty = noteValue.trim() !== member.ownerNotes.trim();
                            const displayPrice =
                              currency === 'CAD'
                                ? `CA$${member.priceCad.toLocaleString('en-US')}`
                                : formatCurrencyValue(
                                    roundNiceCurrencyAmount(
                                      member.priceCad,
                                      currency,
                                      exchangeRates
                                    ),
                                    currency
                                  );
                            const submittedDate = new Date(member.createdAtMs).toLocaleDateString(
                              'en-US',
                              { month: 'short', day: 'numeric', year: 'numeric' }
                            );
                            return (
                              <article
                                key={member.id}
                                className="bg-white border border-[#E4DFD5] rounded-2xl p-5 sm:p-6 shadow-sm"
                              >
                                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-[#EFECE4]">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 font-mono-tabular">
                                      <span>{member.referenceCode}</span>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-[#1E3A8A] font-semibold">
                                        {member.tierName}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span>
                                        {member.billingCadence === 'annual' ? 'Annual' : 'Monthly'}{' '}
                                        ({displayPrice})
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span>{submittedDate}</span>
                                    </div>
                                    <h3 className="font-display text-2xl font-medium text-[#18181B] mt-1">
                                      {member.customerName}
                                    </h3>
                                    <div className="mt-1.5 text-sm text-stone-700 flex flex-wrap gap-x-4 gap-y-1">
                                      {member.customerPhone && (
                                        <span
                                          className={`font-mono-tabular ${
                                            member.preferredContact !== 'Email'
                                              ? 'text-[#1E3A8A] font-medium'
                                              : 'text-stone-600'
                                          }`}
                                        >
                                          {member.customerPhone}
                                        </span>
                                      )}
                                      {member.customerEmail && (
                                        <a
                                          href={`mailto:${member.customerEmail}`}
                                          className="text-[#1E3A8A] hover:underline underline-offset-4 break-all"
                                        >
                                          {member.customerEmail}
                                        </a>
                                      )}
                                      <span className="text-xs text-stone-500 self-center">
                                        Preferred: {member.preferredContact}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <select
                                      aria-label={`Status for ${member.customerName}`}
                                      disabled={savingId === member.id}
                                      value={member.ownerStatus}
                                      onChange={(e) =>
                                        void handleRetainerStatusChange(
                                          member,
                                          e.target.value as RetainerEnrollmentStatus
                                        )
                                      }
                                      className="px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F7F5F0] border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                                    >
                                      {RETAINER_STATUS_OPTIONS.map((st) => (
                                        <option key={st} value={st}>
                                          {st}
                                        </option>
                                      ))}
                                    </select>

                                    {confirmDeleteRetainerId === member.id ? (
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          disabled={savingId === member.id}
                                          onClick={() => void handleDeleteRetainer(member)}
                                          className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg"
                                        >
                                          Delete
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteRetainerId(null)}
                                          className="px-2 py-1.5 text-xs font-medium text-stone-600"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        aria-label={`Remove ${member.customerName}`}
                                        onClick={() => setConfirmDeleteRetainerId(member.id)}
                                        className="p-2 text-stone-400 hover:text-[#B91C1C] rounded-lg transition-colors"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {member.travelGoals && (
                                  <div className="py-3 border-b border-[#EFECE4] text-sm text-stone-700">
                                    <span className="text-[11px] uppercase tracking-wider text-stone-500 block mb-1">
                                      Upcoming Trips / Goals
                                    </span>
                                    <p className="leading-relaxed">{member.travelGoals}</p>
                                  </div>
                                )}

                                <div className="pt-3 flex flex-col sm:flex-row gap-2">
                                  <textarea
                                    rows={2}
                                    value={noteValue}
                                    onChange={(e) =>
                                      setRetainerNoteDrafts((prev) => ({
                                        ...prev,
                                        [member.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Add private invoice, onboarding, or member notes..."
                                    className="flex-1 px-3.5 py-2 text-xs sm:text-sm text-[#18181B] bg-[#F7F5F0]/70 border border-[#D6CFC2] rounded-lg focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition-colors"
                                  />
                                  <button
                                    type="button"
                                    disabled={!noteDirty || savingId === member.id}
                                    onClick={() => void handleSaveRetainerNotes(member)}
                                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-stretch"
                                  >
                                    <Save className="w-3.5 h-3.5" />
                                    Save Note
                                  </button>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <>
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
                    {f === 'All' ? 'All Flights' : f === 'Yes' ? 'Flight Booked' : 'No, Exploratory Itinerary'}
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
                const syncedWorkspace = workspacesByRef[item.referenceCode];
                const isWorkspaceExpanded = !collapsedWorkspaceIds[item.id];
                const showFallbackCalendar = Boolean(expandedFallbackCalendarIds[item.id]);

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
                          {item.selectedPlan && (
                            <span className="font-mono-tabular text-xs font-semibold text-[#1E3A8A] bg-[#EFF6FF] border border-[#BFDBFE] px-2.5 py-0.5 rounded-md">
                              Tier: {item.selectedPlan}
                            </span>
                          )}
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
                    <div
                      className={`grid grid-cols-1 gap-4 py-4 text-sm border-b border-[#EFECE4] ${
                        item.selectedPlan ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
                      }`}
                    >
                      {item.selectedPlan && (
                        <div>
                          <div className="text-[11px] uppercase tracking-wider text-stone-500">
                            Selected Tier
                          </div>
                          <div className="mt-1 font-semibold text-[#1E3A8A]">
                            {item.selectedPlan}
                          </div>
                        </div>
                      )}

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
                            <div className="text-xs text-stone-600 mt-0.5">No, Exploratory Itinerary</div>
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-stone-500">
                          Hotel Tier (Per Night · {currency})
                        </div>
                        <div className="mt-1 font-medium text-[#18181B]">
                          <span className="font-mono-tabular">
                            {budgetInfo
                              ? formatTierDisplay(budgetInfo.value, currency, exchangeRates)
                              : formatRawBudgetValue(item.budget, currency, exchangeRates)}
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

                    {/* Reflections / Wishes / Additional Info */}
                    {(item.excitedFor || item.highlights || item.missed || item.additionalInfo) && (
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
                        {item.additionalInfo && (
                          <div className="md:col-span-2">
                            <div className="text-[11px] uppercase tracking-wider text-stone-500 mb-1">
                              Additional Info / Concerns
                            </div>
                            <p className="text-stone-700 whitespace-pre-line leading-relaxed">
                              {item.additionalInfo}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Traveler Calendar, Hotel Bookings, Notes & Workbook */}
                    {syncedWorkspace ? (
                      <div className="border-b border-[#EFECE4]">
                        <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                            <CalendarDays className="w-3.5 h-3.5 text-[#1E3A8A] shrink-0" />
                            <span className="font-semibold text-[#18181B]">
                              Traveler Calendar &amp; Trip Workbook
                            </span>
                            <span className="font-mono-tabular text-stone-500">
                              {syncedWorkspace.selectedDates.length} selected days ·{' '}
                              {syncedWorkspace.hotelBookings.length} hotels ·{' '}
                              {syncedWorkspace.dayPlans.length} day plans
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedWorkspaceIds((prev) => ({
                                ...prev,
                                [item.id]: !prev[item.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            {isWorkspaceExpanded ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5" />
                                Hide Calendar &amp; Editor
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                Edit Calendar &amp; Notes
                              </>
                            )}
                          </button>
                        </div>

                        {isWorkspaceExpanded && (
                          <OwnerCustomerWorkspaceView
                            workspace={syncedWorkspace}
                            flightBooked={item.flightBooked}
                            landDate={item.landDate}
                            returnDate={item.returnDate}
                            travelMonth={item.travelMonth}
                            duration={item.duration}
                            soundEnabled={soundEnabled}
                            onAutoSaveWorkspace={(nextWs, schedulePatch) =>
                              handleOwnerAutoSaveWorkspace(item, nextWs, schedulePatch)
                            }
                          />
                        )}
                      </div>
                    ) : (
                      <div className="py-3.5 border-b border-[#EFECE4]">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                          <span>
                            No updates synced from traveler&apos;s My Trips yet—you can still open
                            their calendar to edit dates or leave comments.
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedFallbackCalendarIds((prev) => ({
                                ...prev,
                                [item.id]: !prev[item.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            {showFallbackCalendar ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5" />
                                Hide Calendar Editor
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                Open Calendar &amp; Editor
                              </>
                            )}
                          </button>
                        </div>
                        {showFallbackCalendar && (
                          <OwnerCustomerWorkspaceView
                            workspace={{
                              id: `preview-${item.id}`,
                              referenceCode: item.referenceCode,
                              destination: item.destination,
                              travelerName: item.travelerName,
                              travelerContact: item.travelerContact,
                              selectedDates: [],
                              hotelBookings: [],
                              dayPlans: [],
                              generalNotes: '',
                              conciergeQuestions: '',
                              conciergeCalendarNote: '',
                              workbookItems: [],
                              checklist: createDefaultWorkspace().checklist,
                              updatedBy: 'concierge',
                              syncedAtMs: item.createdAtMs,
                            }}
                            flightBooked={item.flightBooked}
                            landDate={item.landDate}
                            returnDate={item.returnDate}
                            travelMonth={item.travelMonth}
                            duration={item.duration}
                            soundEnabled={soundEnabled}
                            onAutoSaveWorkspace={(nextWs, schedulePatch) =>
                              handleOwnerAutoSaveWorkspace(item, nextWs, schedulePatch)
                            }
                          />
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
            </>
          )}
        </div>
      )}
    </motion.div>
  );
}
