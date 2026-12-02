import { ArrowLeft, ArrowRight, Compass, Globe2, MapPin } from 'lucide-react';
import { motion } from 'motion/react';
import engagementPhoto from '../assets/images/20260513_182309(2)(1)(1)(1)(1).jpg';
import { VisitedGlobe } from './VisitedGlobe';

interface AboutUsPageProps {
  onStartInquiry: () => void;
  onBackHome: () => void;
}

const HEATHER_REGIONS = [
  'Most of Europe',
  'Iceland',
  'Greenland',
  'Northern Africa',
  'Egypt',
  'Saudi Arabia',
  'South Korea',
  'China',
  'Japan',
  'Canada',
  'United States',
  'Mexico',
  'Peru',
  'Australia',
  'New Zealand',
];

const KEVIN_REGIONS = ['Canada', 'United States', 'Mexico', 'Hong Kong', 'Japan'];

export function AboutUsPage({ onStartInquiry, onBackHome }: AboutUsPageProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-16 sm:pt-12"
    >
      <div className="mb-6">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 hover:text-[#18181B] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Travel Form
        </button>
      </div>

      {/* Editorial Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-6 flex flex-col justify-center">
          <div className="text-xs font-medium text-stone-500">
            HKK Concierge Travel · About Us · Heather &amp; Kevin
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-medium tracking-tight text-[#18181B] mt-3 leading-[1.1] text-balance">
            150 days across Japan, and a shared love for thoughtful travel.
          </h1>
          <p className="text-base text-stone-600 leading-relaxed mt-4 max-w-xl">
            HKK Concierge Travel grew out of the trips we plan for ourselves—slow mornings,
            backstreet dining, reliable rail connections, and stays that feel rooted in where you
            are. Together, we have spent a combined 150 vacation days exploring Japan, got engaged
            in Kyushu, and are already counting down to our next return trip in January 2027.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onStartInquiry}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
            >
              Plan Your Trip With Us
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="w-full aspect-[4/3] rounded-2xl overflow-hidden border border-[#E4DFD5] bg-stone-200 relative">
            <img
              src={engagementPhoto}
              alt="Heather and Kevin getting engaged overlooking terraced hills and the coast in Kyushu, Japan at sunset"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-[96%_58%]"
            />
          </div>
        </div>
      </section>

      {/* Japan Milestones Strip */}
      <section className="mt-12 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 divide-y md:divide-y-0 md:divide-x divide-[#EFECE4]">
          <div className="pt-2 md:pt-0">
            <div className="text-xs font-medium text-stone-500">Combined Time in Japan</div>
            <div className="font-mono-tabular text-3xl font-semibold text-[#1E3A8A] mt-1">
              150 Days
            </div>
            <p className="text-sm text-stone-600 mt-2 leading-relaxed">
              Accumulated across repeat seasons, regional rail passes, coastal towns, and city
              neighborhoods throughout Japan.
            </p>
          </div>

          <div className="pt-6 md:pt-0 md:pl-8">
            <div className="text-xs font-medium text-stone-500">Personal Milestone</div>
            <div className="font-display text-2xl sm:text-3xl font-medium text-[#18181B] mt-1">
              Engaged in Kyushu
            </div>
            <p className="text-sm text-stone-600 mt-2 leading-relaxed">
              Where scenic volcanic valleys, hot spring towns, and unforgettable hospitality made
              southern Japan home to our favorite memory.
            </p>
          </div>

          <div className="pt-6 md:pt-0 md:pl-8">
            <div className="text-xs font-medium text-stone-500">Next Return Journey</div>
            <div className="font-mono-tabular text-3xl font-semibold text-[#18181B] mt-1">
              January 2027
            </div>
            <p className="text-sm text-stone-600 mt-2 leading-relaxed">
              Our upcoming winter trip back to Japan—continuing to scout new hotels, routes, and
              neighborhood favorites firsthand.
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Rotating Footprint Globe */}
      <VisitedGlobe />

      {/* Co-Founder Travel Footprints */}
      <section className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
        <article className="bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4">
              <span className="font-mono-tabular text-xs font-medium text-[#1E3A8A]">
                01. Heather
              </span>
              <Globe2 className="w-4 h-4 text-stone-400" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#18181B] mt-2">
              Far-flung routes &amp; cross-continental discovery
            </h2>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed mt-3">
              Heather brings deep curiosity for ambitious geography and distinct cultural landscapes.
              Her travels span most countries across Europe alongside Arctic expeditions to Iceland
              and Greenland, journeys through Northern Africa, and the Middle East, East Asian
              travels in South Korea, China, and Japan, plus Canada, the United States, Mexico,
              Peru, Australia, and New Zealand.
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-[#EFECE4]">
            <div className="text-[11px] uppercase tracking-wider text-stone-500 mb-2">
              Destinations Explored
            </div>
            <p className="text-sm font-medium text-[#18181B] leading-relaxed">
              {HEATHER_REGIONS.join(' · ')}
            </p>
          </div>
        </article>

        <article className="bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4">
              <span className="font-mono-tabular text-xs font-medium text-[#1E3A8A]">
                02. Kevin
              </span>
              <Compass className="w-4 h-4 text-stone-400" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#18181B] mt-2">
              North America &amp; East Asia in depth
            </h2>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed mt-3">
              Kevin has spent extensive time across Canada, the United States, Mexico, Hong Kong, and
              Japan—building an instinct for neighborhood rhythm, seamless transit, memorable dining,
              and pacing trips so every day feels effortless rather than over-scheduled.
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-[#EFECE4]">
            <div className="text-[11px] uppercase tracking-wider text-stone-500 mb-2">
              Core Regions
            </div>
            <p className="text-sm font-medium text-[#18181B] leading-relaxed">
              {KEVIN_REGIONS.join(' · ')}
            </p>
          </div>
        </article>
      </section>

      {/* Bottom Invitation Band */}
      <section className="mt-10 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A8A]">
            <MapPin className="w-3.5 h-3.5" />
            <span>Ready to map your next itinerary?</span>
          </div>
          <h3 className="font-display text-2xl font-medium text-[#18181B] mt-1.5">
            Tell us where you are headed and let us build the brief together.
          </h3>
        </div>
        <button
          type="button"
          onClick={onStartInquiry}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          Open Travel Form
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>
    </motion.div>
  );
}
