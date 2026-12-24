export type YesNo = 'Yes' | 'No' | '';

export interface TravelFormState {
  flightBooked: YesNo;
  destination: string;
  flightNumber: string;
  travelerName?: string;
  travelerContact?: string;
  // Branch: No flight booked yet
  travelMonth: string;
  duration: string;
  // Branch: Flight booked
  landDate: string;
  returnDate: string;
  firstTime: YesNo;
  // Branch: Been Here Before
  highlights: [string, string, string];
  missed: string;
  // Branch: Exciting New Vacation Place
  excitedFor: [string, string, string];
  // Shared across branches (maps to branch-specific Google Form entry ID on submit)
  budget: string;
  additionalInfo?: string;
  selectedPlan?: string;
}

export const INITIAL_FORM_STATE: TravelFormState = {
  flightBooked: '',
  destination: '',
  flightNumber: '',
  travelerName: '',
  travelerContact: '',
  travelMonth: '',
  duration: '',
  landDate: '',
  returnDate: '',
  firstTime: '',
  highlights: ['', '', ''],
  missed: '',
  excitedFor: ['', '', ''],
  budget: '',
  additionalInfo: '',
  selectedPlan: '',
};

export interface MonthOption {
  name: string;
  short: string;
  season: string;
}

export const MONTHS: MonthOption[] = [
  { name: 'January', short: 'JAN', season: 'Winter' },
  { name: 'February', short: 'FEB', season: 'Winter' },
  { name: 'March', short: 'MAR', season: 'Spring' },
  { name: 'April', short: 'APR', season: 'Spring' },
  { name: 'May', short: 'MAY', season: 'Spring' },
  { name: 'June', short: 'JUN', season: 'Summer' },
  { name: 'July', short: 'JUL', season: 'Summer' },
  { name: 'August', short: 'AUG', season: 'Summer' },
  { name: 'September', short: 'SEP', season: 'Autumn' },
  { name: 'October', short: 'OCT', season: 'Autumn' },
  { name: 'November', short: 'NOV', season: 'Autumn' },
  { name: 'December', short: 'DEC', season: 'Winter' },
];

export interface DurationOption {
  value: string;
  label: string;
  vibe: string;
}

export const DURATIONS: DurationOption[] = [
  { value: '0-6 days', label: '0–6 days', vibe: 'Long weekend or sprint' },
  { value: '7-14 days', label: '7–14 days', vibe: 'Classic one-to-two week escape' },
  { value: '15-21 days', label: '15–21 days', vibe: 'Deep regional exploration' },
  { value: '22-28 days', label: '22–28 days', vibe: 'Slow sabbatical month' },
  { value: '29+ days', label: '29+ days', vibe: 'Extended grand tour' },
];

export interface BudgetTier {
  value: string;
  display: string;
  tierName: string;
  note: string;
}

export const BUDGET_TIERS: BudgetTier[] = [
  { value: '100-150', display: 'CA$100–$150', tierName: 'Smart Boutique', note: 'Clean, well-located indie stays' },
  { value: '151-200', display: 'CA$151–$200', tierName: 'Design Hideaway', note: 'Characterful neighborhood hotels' },
  { value: '201-250', display: 'CA$201–$250', tierName: 'Elevated Comfort', note: 'Polished boutique & lifestyle rooms' },
  { value: '251-300', display: 'CA$251–$300', tierName: 'Upper Upscale', note: 'Refined service & prime districts' },
  { value: '300-400', display: 'CA$300–$400', tierName: 'Signature Luxury', note: 'Curated 5-star & heritage properties' },
  { value: '400-500', display: 'CA$400–$500', tierName: 'Grand Concierge', note: 'Suite upgrades, spa & iconic views' },
  { value: '500+', display: 'CA$500+', tierName: 'Ultra-Bespoke', note: 'Palace hotels, villas & private retreats' },
];

export interface DestinationIdea {
  city: string;
  code: string;
  region: string;
  bestMonths: string;
}

export const DESTINATION_IDEAS: DestinationIdea[] = [
  { city: 'Kyoto, Japan', code: 'KYO', region: 'East Asia', bestMonths: 'Mar–May · Oct–Nov' },
  { city: 'Amalfi Coast, Italy', code: 'NAP', region: 'Mediterranean', bestMonths: 'May–Jun · Sep' },
  { city: 'Lisbon, Portugal', code: 'LIS', region: 'Iberia', bestMonths: 'Apr–Jun · Sep–Oct' },
  { city: 'Oaxaca, Mexico', code: 'OAX', region: 'North America', bestMonths: 'Oct–Mar' },
  { city: 'Reykjavik, Iceland', code: 'KEF', region: 'Nordics', bestMonths: 'Jun–Aug · Feb' },
  { city: 'Queenstown, New Zealand', code: 'ZQN', region: 'Oceania', bestMonths: 'Dec–Mar' },
  { city: 'Paris, France', code: 'CDG', region: 'Western Europe', bestMonths: 'Apr–Jun · Sep–Oct' },
  { city: 'Marrakech, Morocco', code: 'RAK', region: 'North Africa', bestMonths: 'Mar–May · Oct–Nov' },
  { city: 'Kanazawa, Japan', code: 'KMQ', region: 'East Asia', bestMonths: 'Apr–May · Oct–Nov' },
  { city: 'Fukuoka, Japan', code: 'FUK', region: 'East Asia', bestMonths: 'Mar–May · Oct–Nov' },
  { city: 'Sapporo, Japan', code: 'CTS', region: 'East Asia', bestMonths: 'Jan–Feb · Jul–Aug' },
  { city: 'Taipei, Taiwan', code: 'TPE', region: 'East Asia', bestMonths: 'Oct–Apr' },
  { city: 'Jeju Island, South Korea', code: 'CJU', region: 'East Asia', bestMonths: 'Apr–Jun · Sep–Oct' },
  { city: 'Chiang Mai, Thailand', code: 'CNX', region: 'Southeast Asia', bestMonths: 'Nov–Feb' },
  { city: 'Hoi An, Vietnam', code: 'DAD', region: 'Southeast Asia', bestMonths: 'Feb–Apr' },
  { city: 'Luang Prabang, Laos', code: 'LPQ', region: 'Southeast Asia', bestMonths: 'Nov–Feb' },
  { city: 'Ubud, Bali', code: 'DPS', region: 'Southeast Asia', bestMonths: 'May–Sep' },
  { city: 'Penang, Malaysia', code: 'PEN', region: 'Southeast Asia', bestMonths: 'Dec–Feb' },
  { city: 'Kotor, Montenegro', code: 'TGD', region: 'Balkans', bestMonths: 'May–Sep' },
  { city: 'Dubrovnik, Croatia', code: 'DBV', region: 'Mediterranean', bestMonths: 'May–Jun · Sep–Oct' },
  { city: 'Ljubljana, Slovenia', code: 'LJU', region: 'Central Europe', bestMonths: 'May–Sep' },
  { city: 'San Sebastián, Spain', code: 'EAS', region: 'Iberia', bestMonths: 'May–Sep' },
  { city: 'Seville, Spain', code: 'SVQ', region: 'Iberia', bestMonths: 'Mar–May · Oct–Nov' },
  { city: 'Bergen, Norway', code: 'BGO', region: 'Nordics', bestMonths: 'May–Aug' },
  { city: 'Tromsø, Norway', code: 'TOS', region: 'Nordics', bestMonths: 'Nov–Mar · Jun–Jul' },
  { city: 'Dolomites, Italy', code: 'VCE', region: 'Alps', bestMonths: 'Jun–Sep · Jan–Feb' },
  { city: 'Sicily, Italy', code: 'PMO', region: 'Mediterranean', bestMonths: 'Apr–Jun · Sep–Oct' },
  { city: 'Milos, Greece', code: 'MLO', region: 'Mediterranean', bestMonths: 'May–Jun · Sep' },
  { city: 'Edinburgh, Scotland', code: 'EDI', region: 'British Isles', bestMonths: 'May–Sep' },
  { city: 'Prague, Czechia', code: 'PRG', region: 'Central Europe', bestMonths: 'Apr–May · Sep–Oct' },
  { city: 'Cusco, Peru', code: 'CUZ', region: 'South America', bestMonths: 'May–Sep' },
  { city: 'Mendoza, Argentina', code: 'MDZ', region: 'South America', bestMonths: 'Mar–May · Sep–Nov' },
  { city: 'Cartagena, Colombia', code: 'CTG', region: 'South America', bestMonths: 'Dec–Apr' },
  { city: 'Patagonia, Chile', code: 'PUQ', region: 'South America', bestMonths: 'Nov–Mar' },
  { city: 'Banff, Canada', code: 'YYC', region: 'North America', bestMonths: 'Jun–Sep · Jan–Mar' },
  { city: 'Quebec City, Canada', code: 'YQB', region: 'North America', bestMonths: 'Jun–Oct · Dec–Feb' },
  { city: 'Santa Fe, USA', code: 'SAF', region: 'North America', bestMonths: 'Sep–Nov · Apr–May' },
  { city: 'Cape Town, South Africa', code: 'CPT', region: 'Southern Africa', bestMonths: 'Nov–Mar' },
  { city: 'Petra, Jordan', code: 'AMM', region: 'Middle East', bestMonths: 'Mar–May · Oct–Nov' },
  { city: 'Muscat, Oman', code: 'MCT', region: 'Middle East', bestMonths: 'Oct–Mar' },
  { city: 'Fiji', code: 'NAN', region: 'South Pacific', bestMonths: 'May–Oct' },
  { city: 'Tasmania, Australia', code: 'HBA', region: 'Oceania', bestMonths: 'Nov–Mar' },
];

export const EXCITED_PROMPTS = [
  'Neighborhood food & wine walk',
  'Iconic architecture & museums',
  'Scenic sunrise or coastal hike',
  'Hidden local coffee & bookshops',
  'Day trip outside the main city',
  'Unforgettable tasting menu dinner',
];

export interface AirportEntry {
  code: string;
  city: string;
  country: string;
  airport: string;
}

export const AIRPORT_DIRECTORY: AirportEntry[] = [
  { code: 'HKG', city: 'Hong Kong', country: 'Hong Kong', airport: 'Hong Kong International' },
  { code: 'HND', city: 'Tokyo', country: 'Japan', airport: 'Haneda Airport' },
  { code: 'NRT', city: 'Tokyo', country: 'Japan', airport: 'Narita International' },
  { code: 'KIX', city: 'Osaka / Kyoto', country: 'Japan', airport: 'Kansai International' },
  { code: 'ICN', city: 'Seoul', country: 'South Korea', airport: 'Incheon International' },
  { code: 'TPE', city: 'Taipei', country: 'Taiwan', airport: 'Taiwan Taoyuan International' },
  { code: 'SIN', city: 'Singapore', country: 'Singapore', airport: 'Changi Airport' },
  { code: 'BKK', city: 'Bangkok', country: 'Thailand', airport: 'Suvarnabhumi Airport' },
  { code: 'DPS', city: 'Bali', country: 'Indonesia', airport: 'Ngurah Rai International' },
  { code: 'CDG', city: 'Paris', country: 'France', airport: 'Charles de Gaulle' },
  { code: 'LHR', city: 'London', country: 'United Kingdom', airport: 'Heathrow Airport' },
  { code: 'FCO', city: 'Rome', country: 'Italy', airport: 'Leonardo da Vinci–Fiumicino' },
  { code: 'MXP', city: 'Milan', country: 'Italy', airport: 'Malpensa Airport' },
  { code: 'NAP', city: 'Naples / Amalfi', country: 'Italy', airport: 'Naples International' },
  { code: 'VCE', city: 'Venice', country: 'Italy', airport: 'Marco Polo Airport' },
  { code: 'LIS', city: 'Lisbon', country: 'Portugal', airport: 'Humberto Delgado Airport' },
  { code: 'OPO', city: 'Porto', country: 'Portugal', airport: 'Francisco Sá Carneiro' },
  { code: 'BCN', city: 'Barcelona', country: 'Spain', airport: 'Josep Tarradellas–El Prat' },
  { code: 'MAD', city: 'Madrid', country: 'Spain', airport: 'Adolfo Suárez–Barajas' },
  { code: 'AMS', city: 'Amsterdam', country: 'Netherlands', airport: 'Schiphol Airport' },
  { code: 'ZRH', city: 'Zurich', country: 'Switzerland', airport: 'Zurich Airport' },
  { code: 'GVA', city: 'Geneva', country: 'Switzerland', airport: 'Geneva Airport' },
  { code: 'ATH', city: 'Athens', country: 'Greece', airport: 'Eleftherios Venizelos' },
  { code: 'JTR', city: 'Santorini', country: 'Greece', airport: 'Santorini Airport' },
  { code: 'KEF', city: 'Reykjavik', country: 'Iceland', airport: 'Keflavik International' },
  { code: 'JFK', city: 'New York', country: 'United States', airport: 'John F. Kennedy' },
  { code: 'LAX', city: 'Los Angeles', country: 'United States', airport: 'Los Angeles International' },
  { code: 'SFO', city: 'San Francisco', country: 'United States', airport: 'San Francisco International' },
  { code: 'ORD', city: 'Chicago', country: 'United States', airport: 'O’Hare International' },
  { code: 'HNL', city: 'Honolulu', country: 'United States', airport: 'Daniel K. Inouye' },
  { code: 'YVR', city: 'Vancouver', country: 'Canada', airport: 'Vancouver International' },
  { code: 'YYZ', city: 'Toronto', country: 'Canada', airport: 'Toronto Pearson' },
  { code: 'OAX', city: 'Oaxaca', country: 'Mexico', airport: 'Xoxocotlán International' },
  { code: 'CUN', city: 'Cancun', country: 'Mexico', airport: 'Cancun International' },
  { code: 'DXB', city: 'Dubai', country: 'UAE', airport: 'Dubai International' },
  { code: 'DOH', city: 'Doha', country: 'Qatar', airport: 'Hamad International' },
  { code: 'RAK', city: 'Marrakech', country: 'Morocco', airport: 'Menara Airport' },
  { code: 'SYD', city: 'Sydney', country: 'Australia', airport: 'Kingsford Smith' },
  { code: 'ZQN', city: 'Queenstown', country: 'New Zealand', airport: 'Queenstown Airport' },
];

const AIRLINE_PREFIXES: Record<string, string> = {
  CX: 'Cathay Pacific',
  JL: 'Japan Airlines',
  NH: 'ANA (All Nippon Airways)',
  SQ: 'Singapore Airlines',
  BA: 'British Airways',
  AF: 'Air France',
  LH: 'Lufthansa',
  LX: 'SWISS',
  UA: 'United Airlines',
  AA: 'American Airlines',
  DL: 'Delta Air Lines',
  AC: 'Air Canada',
  EK: 'Emirates',
  QR: 'Qatar Airways',
  QF: 'Qantas',
  KE: 'Korean Air',
  OZ: 'Asiana Airlines',
  BR: 'EVA Air',
  CI: 'China Airlines',
  IB: 'Iberia',
  TP: 'TAP Air Portugal',
  AZ: 'ITA Airways',
  KL: 'KLM',
  VS: 'Virgin Atlantic',
  TK: 'Turkish Airlines',
  AS: 'Alaska Airlines',
  B6: 'JetBlue',
  EY: 'Etihad Airways',
};

export function lookupAirlineName(flightInput: string): string | null {
  const clean = flightInput.trim().toUpperCase();
  const match = clean.match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])\s*\d+/);
  if (!match) return null;
  return AIRLINE_PREFIXES[match[1]] ?? null;
}

const KNOWN_CODES: Record<string, string> = {
  hongkong: 'HKG',
  tokyo: 'TYO',
  kyoto: 'KYO',
  osaka: 'KIX',
  paris: 'CDG',
  london: 'LHR',
  rome: 'FCO',
  amalfi: 'NAP',
  milan: 'MXP',
  venice: 'VCE',
  lisbon: 'LIS',
  porto: 'OPO',
  barcelona: 'BCN',
  madrid: 'MAD',
  oaxaca: 'OAX',
  mexico: 'MEX',
  reykjavik: 'KEF',
  iceland: 'KEF',
  queenstown: 'ZQN',
  marrakech: 'RAK',
  seoul: 'ICN',
  taipei: 'TPE',
  bangkok: 'BKK',
  singapore: 'SIN',
  sydney: 'SYD',
  zurich: 'ZRH',
  geneva: 'GVA',
  athens: 'ATH',
  santorini: 'JTR',
  newyork: 'JFK',
  nyc: 'JFK',
  sanfrancisco: 'SFO',
  losangeles: 'LAX',
  vancouver: 'YVR',
  toronto: 'YYZ',
  dubai: 'DXB',
  doha: 'DOH',
  hawaii: 'HNL',
  honolulu: 'HNL',
  maui: 'OGG',
  bali: 'DPS',
};

export function deriveAirportCode(destination: string): string {
  const clean = destination.trim();
  if (!clean) return 'TBD';

  const parenCode = clean.match(/\(([A-Z]{3})\)/);
  if (parenCode) return parenCode[1];

  if (/^[A-Za-z]{3}$/.test(clean)) return clean.toUpperCase();

  const normalized = clean.toLowerCase().replace(/[^a-z]/g, '');
  for (const [key, code] of Object.entries(KNOWN_CODES)) {
    if (normalized.includes(key)) {
      return code;
    }
  }

  const lettersOnly = clean.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (lettersOnly.length >= 3) {
    return lettersOnly.slice(0, 3);
  }
  return lettersOnly.padEnd(3, 'X');
}

export function calculateNightCount(landDate: string, returnDate: string): number | null {
  if (!landDate || !returnDate) return null;
  const start = new Date(`${landDate}T00:00:00`);
  const end = new Date(`${returnDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays >= 0 ? diffDays : null;
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '—';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function joinTripleNotes(items: [string, string, string]): string {
  const filled = items
    .map((text, index) => ({ text: text.trim(), index: index + 1 }))
    .filter((entry) => entry.text.length > 0);
  if (filled.length === 0) return '';
  return filled.map((entry) => `${entry.index}. ${entry.text}`).join('\n');
}
