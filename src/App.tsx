import { onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import { ArrowRight, ChevronDown, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AboutUsPage } from './components/AboutUsPage';
import { BoardingPassPreview } from './components/BoardingPassPreview';
import { ConfettiCanvas } from './components/ConfettiCanvas';
import { InquiryWizard } from './components/InquiryWizard';
import { MyRequestsPage } from './components/MyRequestsPage';
import { OwnerDashboardPage } from './components/OwnerDashboardPage';
import {
  createRequestId,
  loadSubmittedRequests,
  saveSubmittedRequests,
  type SubmittedRequest,
} from './data/requestHistory';
import { INITIAL_FORM_STATE, type TravelFormState } from './data/travelForm';
import { auth, googleProvider, OWNER_ADMIN_EMAIL } from './firebase';
import {
  DEFAULT_CAD_RATES,
  detectCurrencyFromIpGeo,
  detectInitialCurrencyFromLocale,
  fetchLiveCadRates,
  loadSavedCurrencyPreference,
  saveCurrencyPreference,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
} from './utils/currency';

type AppPage = 'form' | 'about' | 'trips' | 'owner';

const HERO_PHOTOS = [
  {
    src: '/assets/aistudio/IMG_6669_8db3e628.jpg',
    alt: 'Historic temple rooftops, crimson three-story pagoda, and cascading mountain waterfall nestled in lush forest',
    objectClass: 'object-[50%_55%]',
  },
  {
    src: '/assets/aistudio/20240529_051845_6b92a013.jpg',
    alt: 'Golden sunrise over coastal hills and flowering shrubs along a scenic overlook',
    objectClass: 'object-center',
  },
  {
    src: '/assets/aistudio/IMG_6916_decc9ec3.jpg',
    alt: 'Bow of a wooden boat cruising through an emerald river gorge toward forested mountain peaks',
    objectClass: 'object-[50%_60%]',
  },
  {
    src: '/assets/aistudio/20261021_161109_e14f7ee0.jpg',
    alt: 'Wooden rowboats gliding along emerald river waters beside a canyon waterfall',
    objectClass: 'object-center',
  },
  {
    src: '/assets/aistudio/20261022_131504_5b2331fd.jpg',
    alt: 'Morning coffee and toast overlooking a tranquil mountain lake and autumn trees',
    objectClass: 'object-[50%_60%]',
  },
  {
    src: '/assets/aistudio/20261022_155046_70a09a51.jpg',
    alt: 'Expansive green mountain valley overlook beneath clear morning skies',
    objectClass: 'object-center',
  },
] as const;

function resolvePageFromHash(): AppPage {
  if (typeof window === 'undefined') return 'form';
  if (window.location.hash === '#about') return 'about';
  if (window.location.hash === '#trips' || window.location.hash === '#requests') return 'trips';
  if (window.location.hash === '#owner' || window.location.hash === '#admin') return 'owner';
  return 'form';
}

export default function App() {
  const [page, setPage] = useState<AppPage>(() => resolvePageFromHash());
  const [form, setForm] = useState<TravelFormState>(INITIAL_FORM_STATE);
  const [step, setStep] = useState<number>(1);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [editingRequestId, setEditingRequestId] = useState<string | null>(null);
  const [confettiKey, setConfettiKey] = useState<number>(0);
  const [requests, setRequests] = useState<SubmittedRequest[]>(() => loadSubmittedRequests());
  const [authUser, setAuthUser] = useState<User | null>(auth.currentUser);
  const [currency, setCurrency] = useState<CurrencyCode>(
    () => loadSavedCurrencyPreference() ?? detectInitialCurrencyFromLocale()
  );
  const [exchangeRates, setExchangeRates] =
    useState<Record<CurrencyCode, number>>(DEFAULT_CAD_RATES);
  const manualCurrencyRef = useRef<boolean>(Boolean(loadSavedCurrencyPreference()));
  const [heroSlideIdx, setHeroSlideIdx] = useState<number>(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setHeroSlideIdx((prev) => (prev + 1) % HERO_PHOTOS.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const isAuthorizedOwner = Boolean(
    authUser &&
      authUser.email?.toLowerCase() === OWNER_ADMIN_EMAIL &&
      authUser.emailVerified
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setAuthUser(nextUser);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let cancelled = false;
    void detectCurrencyFromIpGeo().then((geoCurrency) => {
      if (!cancelled && geoCurrency && !manualCurrencyRef.current) {
        setCurrency(geoCurrency);
      }
    });
    void fetchLiveCadRates().then((liveRates) => {
      if (!cancelled && liveRates) {
        setExchangeRates(liveRates);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSelectCurrency = (next: CurrencyCode) => {
    manualCurrencyRef.current = true;
    setCurrency(next);
    saveCurrencyPreference(next);
  };

  useEffect(() => {
    saveSubmittedRequests(requests);
  }, [requests]);

  useEffect(() => {
    const syncFromHash = () => {
      setPage(resolvePageFromHash());
    };
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('popstate', syncFromHash);
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
      window.removeEventListener('popstate', syncFromHash);
    };
  }, []);

  const navigateToFormSection = (hashId: string) => {
    setPage('form');
    if (typeof window !== 'undefined') {
      if (
        window.location.hash === '#about' ||
        window.location.hash === '#trips' ||
        window.location.hash === '#requests' ||
        window.location.hash === '#owner' ||
        window.location.hash === '#admin'
      ) {
        window.history.pushState(null, '', hashId);
      } else {
        window.history.replaceState(null, '', hashId);
      }
      requestAnimationFrame(() => {
        if (hashId === '#top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          document.querySelector(hashId)?.scrollIntoView({ behavior: 'smooth' });
        }
      });
    }
  };

  const openPage = (target: 'about' | 'trips' | 'owner') => {
    const targetHash =
      target === 'about' ? '#about' : target === 'trips' ? '#trips' : '#owner';
    setPage(target);
    if (typeof window !== 'undefined') {
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const progressRatio = useMemo(() => {
    if (submittedRef) return 1;
    let completed = 0;
    if (form.flightBooked) completed += 0.25;
    if (form.destination.trim()) completed += 0.25;
    if (
      (form.flightBooked === 'No' && form.travelMonth && form.duration) ||
      (form.flightBooked === 'Yes' && form.landDate && form.returnDate && form.firstTime)
    ) {
      completed += 0.25;
    }
    if (form.budget) completed += 0.25;
    return Math.min(1, completed);
  }, [form, submittedRef]);

  const handleSubmitted = (referenceCode: string) => {
    const now = new Date().toISOString();
    const formSnapshot: TravelFormState = {
      ...form,
      destination: form.destination.trim(),
      flightNumber: form.flightNumber.trim().toUpperCase(),
      travelerName: (form.travelerName || '').trim(),
      travelerContact: (form.travelerContact || '').trim(),
      additionalInfo: (form.additionalInfo || '').trim(),
      highlights: [...form.highlights] as [string, string, string],
      excitedFor: [...form.excitedFor] as [string, string, string],
    };

    setRequests((prev) => {
      if (editingRequestId && prev.some((r) => r.id === editingRequestId)) {
        return prev.map((r) =>
          r.id === editingRequestId
            ? {
                ...r,
                referenceCode,
                updatedAt: now,
                customerStatus: 'Re-submitted',
                form: formSnapshot,
              }
            : r
        );
      }
      const nextItem: SubmittedRequest = {
        id: createRequestId(),
        referenceCode,
        submittedAt: now,
        updatedAt: now,
        customerStatus: 'Submitted',
        personalNote: '',
        form: formSnapshot,
      };
      return [nextItem, ...prev];
    });

    setSubmittedRef(referenceCode);
    setEditingRequestId(null);
    setConfettiKey((k) => k + 1);
  };

  const handleReset = () => {
    setForm(INITIAL_FORM_STATE);
    setStep(1);
    setSubmittedRef(null);
    setEditingRequestId(null);
  };

  const handleStartNewInquiry = () => {
    handleReset();
    navigateToFormSection('#inquiry-studio');
  };

  const handleLoadInWizard = (req: SubmittedRequest) => {
    setForm({
      ...req.form,
      highlights: [...req.form.highlights] as [string, string, string],
      excitedFor: [...req.form.excitedFor] as [string, string, string],
    });
    setEditingRequestId(req.id);
    setSubmittedRef(null);
    setStep(2);
    navigateToFormSection('#inquiry-studio');
  };

  const handleProceedWithDates = (startYmd: string, endYmd: string, req?: SubmittedRequest) => {
    const startMatch = startYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const monthNames = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    const derivedMonth = startMatch ? (monthNames[Number(startMatch[2]) - 1] ?? '') : '';

    if (req) {
      setForm({
        ...req.form,
        landDate: startYmd,
        returnDate: endYmd || startYmd,
        travelMonth: req.form.travelMonth || derivedMonth,
        highlights: [...req.form.highlights] as [string, string, string],
        excitedFor: [...req.form.excitedFor] as [string, string, string],
      });
      setEditingRequestId(req.id);
      setSubmittedRef(null);
      setStep(3);
    } else {
      setForm({
        ...INITIAL_FORM_STATE,
        flightBooked: 'Yes',
        landDate: startYmd,
        returnDate: endYmd || startYmd,
        travelMonth: derivedMonth,
      });
      setEditingRequestId(null);
      setSubmittedRef(null);
      setStep(2);
    }
    navigateToFormSection('#inquiry-studio');
  };

  const handleUpdateRequest = (updated: SubmittedRequest) => {
    setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  };

  const handleDeleteRequest = (id: string) => {
    setRequests((prev) => prev.filter((r) => r.id !== id));
    if (editingRequestId === id) {
      setEditingRequestId(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F5F0] text-[#18181B]">
      <ConfettiCanvas triggerKey={confettiKey} />

      {/* Top Bar Contract: Brand wordmark — 5 single-line nav links — 1 primary CTA */}
      <header className="sticky top-0 z-30 bg-[#F7F5F0]/95 backdrop-blur-sm border-b border-[#E4DFD5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3 md:gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              navigateToFormSection('#top');
            }}
            className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#18181B] whitespace-nowrap shrink-0"
          >
            HKK Concierge Travel
          </a>

          <nav className="hidden md:flex items-center gap-4 lg:gap-6 text-sm font-medium text-stone-600">
            <a
              href="#inquiry-studio"
              onClick={(e) => {
                e.preventDefault();
                navigateToFormSection('#inquiry-studio');
              }}
              className="hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0"
            >
              Travel Form
            </a>
            <a
              href="#your-pass"
              onClick={(e) => {
                e.preventDefault();
                navigateToFormSection('#your-pass');
              }}
              className="hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0"
            >
              Boarding Pass
            </a>
            <a
              href="#trips"
              onClick={(e) => {
                e.preventDefault();
                openPage('trips');
              }}
              className={`hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0 ${
                page === 'trips'
                  ? 'text-[#1E3A8A] underline underline-offset-4'
                  : ''
              }`}
            >
              {requests.length > 0 ? `My Trips (${requests.length})` : 'My Trips'}
            </a>
            <a
              href="#about"
              onClick={(e) => {
                e.preventDefault();
                openPage('about');
              }}
              className={`hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0 ${
                page === 'about'
                  ? 'text-[#1E3A8A] underline underline-offset-4'
                  : ''
              }`}
            >
              About Us
            </a>
            {isAuthorizedOwner && (
              <a
                href="#owner"
                onClick={(e) => {
                  e.preventDefault();
                  openPage('owner');
                }}
                className={`hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0 ${
                  page === 'owner'
                    ? 'text-[#1E3A8A] underline underline-offset-4'
                    : ''
                }`}
              >
                Owner Dashboard
              </a>
            )}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Currency Switcher Tab */}
            <div
              role="group"
              aria-label="Currency selector"
              className="inline-flex items-center gap-0.5 p-0.5 bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg"
            >
              {(['CAD', 'USD'] as CurrencyCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleSelectCurrency(code)}
                  className={`hidden sm:inline-flex px-2 py-1 text-[11px] font-mono-tabular font-semibold rounded-md transition-colors whitespace-nowrap ${
                    currency === code
                      ? 'bg-white text-[#1E3A8A] shadow-sm'
                      : 'text-stone-600 hover:text-[#18181B]'
                  }`}
                >
                  {code}
                </button>
              ))}
              {currency !== 'CAD' && currency !== 'USD' && (
                <button
                  type="button"
                  onClick={() => handleSelectCurrency(currency)}
                  className="hidden sm:inline-flex px-2 py-1 text-[11px] font-mono-tabular font-semibold rounded-md bg-white text-[#1E3A8A] shadow-sm whitespace-nowrap"
                >
                  {currency}
                </button>
              )}
              <div className="relative inline-flex items-center">
                <span className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-mono-tabular font-semibold text-stone-700 sm:text-stone-600 pointer-events-none whitespace-nowrap">
                  <span className="sm:hidden text-[#1E3A8A]">{currency}</span>
                  <ChevronDown className="w-3 h-3" />
                </span>
                <select
                  aria-label="Switch display currency"
                  value={currency}
                  onChange={(e) => handleSelectCurrency(e.target.value as CurrencyCode)}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol}) — {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <a
              href="#inquiry-studio"
              onClick={(e) => {
                e.preventDefault();
                navigateToFormSection('#inquiry-studio');
              }}
              className="px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Start Inquiry
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {page === 'about' ? (
          <AboutUsPage
            onStartInquiry={() => navigateToFormSection('#inquiry-studio')}
            onBackHome={() => navigateToFormSection('#top')}
          />
        ) : page === 'owner' ? (
          <OwnerDashboardPage
            soundEnabled={soundEnabled}
            currency={currency}
            exchangeRates={exchangeRates}
            onBackHome={() => navigateToFormSection('#top')}
          />
        ) : page === 'trips' ? (
          <MyRequestsPage
            requests={requests}
            soundEnabled={soundEnabled}
            currency={currency}
            exchangeRates={exchangeRates}
            onUpdateRequest={handleUpdateRequest}
            onDeleteRequest={handleDeleteRequest}
            onLoadInWizard={handleLoadInWizard}
            onProceedWithDates={handleProceedWithDates}
            onStartNewInquiry={handleStartNewInquiry}
            onBackHome={() => navigateToFormSection('#top')}
          />
        ) : (
          <>
            {/* Editorial Hero Split */}
            <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-10 sm:pt-12 sm:pb-12">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center">
                  <div className="text-xs font-medium text-stone-500">
                    HKK Concierge Travel · Preliminary Intake Form 
                  </div>
                  <h1 className="font-display text-4xl sm:text-5xl font-medium tracking-tight text-[#18181B] mt-3 leading-[1.1] text-balance">
                    Build your trip with us! 
                    We're excited about our next journey together!
                  </h1>
                  <p className="text-base text-stone-600 leading-relaxed mt-4 max-w-xl">
                    Map your destination, dates, and nightly stay tier. 
                    We provide full concierge service,
                    let us know where you're heading and we'll take care of the rest!
                  </p>

                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    <a
                      href="#inquiry-studio"
                      className="px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
                    >
                      Open Boarding Pass Form
                    </a>
                    <button
                      type="button"
                      onClick={() => openPage('trips')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#18181B] bg-white hover:bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg transition-colors whitespace-nowrap"
                    >
                      {requests.length > 0
                        ? `My Trips (${requests.length})`
                        : 'My Trips'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openPage('about')}
                      className="md:hidden inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#18181B] bg-white hover:bg-[#EDE9E0] border border-[#E4DFD5] rounded-lg transition-colors whitespace-nowrap"
                    >
                      About Us
                    </button>
                    {isAuthorizedOwner && (
                      <button
                        type="button"
                        onClick={() => openPage('owner')}
                        className="md:hidden inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#1E3A8A] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors whitespace-nowrap"
                      >
                        Owner Dashboard
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSoundEnabled((s) => !s)}
                      className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-stone-700 hover:text-[#18181B] bg-white border border-[#E4DFD5] rounded-lg transition-colors whitespace-nowrap"
                    >
                      {soundEnabled ? (
                        <Volume2 className="w-4 h-4 text-[#1E3A8A]" />
                      ) : (
                        <VolumeX className="w-4 h-4 text-stone-400" />
                      )}
                      {soundEnabled ? 'Stamp Sound On' : 'Stamp Sound Muted'}
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="h-full min-h-[260px] lg:min-h-[340px] rounded-2xl overflow-hidden border border-[#E4DFD5] bg-stone-200 relative">
                    {HERO_PHOTOS.map((slide, idx) => (
                      <img
                        key={slide.src}
                        src={slide.src}
                        alt={slide.alt}
                        referrerPolicy="no-referrer"
                        className={`absolute inset-0 w-full h-full object-cover ${slide.objectClass} transition-opacity duration-700 ${
                          idx === heroSlideIdx ? 'opacity-100' : 'opacity-0 pointer-events-none'
                        }`}
                      />
                    ))}
                    <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 via-black/10 to-transparent pointer-events-none" />
                    <div className="absolute right-4 bottom-3.5 flex items-center gap-1.5" aria-label="Photo gallery controls">
                      {HERO_PHOTOS.map((slide, idx) => (
                        <button
                          key={slide.src}
                          type="button"
                          onClick={() => setHeroSlideIdx(idx)}
                          aria-label={`Show photo ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === heroSlideIdx
                              ? 'w-5 bg-white'
                              : 'w-1.5 bg-white/60 hover:bg-white/90'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Interactive Form + Live Boarding Pass Studio */}
            <section
              id="inquiry-studio"
              className="max-w-7xl mx-auto px-4 sm:px-8 pb-16 scroll-mt-20"
            >
              {editingRequestId && (
                <div className="mb-4 px-4 py-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex flex-wrap items-center justify-between gap-3 text-xs text-[#1E3A8A]">
                  <span className="font-medium">
                    Editing a previously saved trip—submitting will update your tracked entry and
                    send the revised brief to HKK Concierge.
                  </span>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="font-medium underline underline-offset-4 hover:text-[#172554]"
                  >
                    Start Fresh Instead
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-7 xl:col-span-8">
                  <InquiryWizard
                    form={form}
                    step={step}
                    soundEnabled={soundEnabled}
                    submittedRef={submittedRef}
                    editingRequestId={editingRequestId}
                    currency={currency}
                    exchangeRates={exchangeRates}
                    onChangeForm={setForm}
                    onStepChange={setStep}
                    onSubmitted={handleSubmitted}
                    onViewRequests={() => openPage('trips')}
                    onReset={handleReset}
                  />
                </div>

                <div className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-24">
                  <BoardingPassPreview
                    form={form}
                    progressRatio={progressRatio}
                    submittedRef={submittedRef}
                    currency={currency}
                    exchangeRates={exchangeRates}
                  />
                </div>
              </div>
            </section>

            {/* Why Trust Us? Section */}
            <section className="border-t border-[#E4DFD5] bg-white/70 py-12">
              <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                <div className="max-w-3xl">
                  <div className="font-mono-tabular text-xs font-medium text-[#1E3A8A]">
                    Why Trust Us?
                  </div>
                  <h2 className="font-display text-2xl font-medium text-[#18181B] mt-1.5">
                    150+ combined vacation days in Japan, engaged in Kyushu, and heading back in
                    January 2027.
                  </h2>
                  <p className="text-sm text-stone-600 mt-2 leading-relaxed">
                    We are young working professionals that spend our PTO exploring the world! Fill out our form so we can learn more about your travel goals and we will work hard on building you your dream vacation.
                    Our itinerary is built on extensive, real-world experience; including over 150 days spent navigating the
                    nuances of Japan, comprehensive travel across nearly all of Europe, and
                    firsthand journeys spanning Hong Kong, South Korea, China, New Zealand, North and
                    South America (Canada, the US, Mexico, and Peru), the Middle East and North
                    Africa (Egypt, Saudi Arabia, and Morocco), and the Arctic (Iceland and
                    Greenland).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => openPage('about')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#18181B] bg-white hover:bg-[#EDE9E0] border border-[#D6CFC2] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Read About Us
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-[#E4DFD5] bg-[#F7F5F0] py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500">
          <span>HKK Concierge Travel · Interactive Preliminary Travel Form</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => openPage('trips')}
              className="hover:text-[#18181B] underline underline-offset-4 transition-colors"
            >
              My Trips
            </button>
            <button
              type="button"
              onClick={() => openPage('about')}
              className="hover:text-[#18181B] underline underline-offset-4 transition-colors"
            >
              About Us
            </button>
            {isAuthorizedOwner ? (
              <button
                type="button"
                onClick={() => openPage('owner')}
                className="hover:text-[#18181B] underline underline-offset-4 transition-colors"
              >
                Owner Dashboard
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const cred = await signInWithPopup(auth, googleProvider);
                    if (
                      cred.user.email?.toLowerCase() === OWNER_ADMIN_EMAIL &&
                      cred.user.emailVerified
                    ) {
                      openPage('owner');
                    } else {
                      openPage('owner');
                    }
                  } catch {
                    openPage('owner');
                  }
                }}
                className="hover:text-[#18181B] underline underline-offset-4 transition-colors"
              >
                Owner Sign In
              </button>
            )}
            <a
              href="https://forms.gle/r4gAQt6P3iyLBBjs9"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#18181B] underline underline-offset-4 transition-colors"
            >
              Original Google Form
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
