// Core domain types for Ethiopia Laptop Deal Finder.

/**
 * Where a listing record came from. This is shown on every card so the user
 * always knows how much to trust it.
 * - LIVE_VERIFIED: a person opened the original post and confirmed it is live (sets lastChecked).
 * - WEB_SNIPPET:   text copied from a search result / web snippet, not the post itself.
 * - IMPORTED:      pasted text (Quick Paste) or CSV import.
 * - MANUAL:        typed in by the user through the manual form.
 * - DEMO:          illustrative sample data bundled with the app. Not real listings.
 */
export type SourceType = 'LIVE_VERIFIED' | 'WEB_SNIPPET' | 'IMPORTED' | 'MANUAL' | 'DEMO';
export const SOURCE_TYPES: SourceType[] = ['LIVE_VERIFIED', 'WEB_SNIPPET', 'IMPORTED', 'MANUAL', 'DEMO'];

export type Platform = 'Jiji' | 'Engocha' | 'Telegram' | 'Facebook' | 'Instagram' | 'TikTok' | 'Shop' | 'Other';
export const PLATFORMS: Platform[] = ['Telegram', 'Jiji', 'Engocha', 'Facebook', 'Instagram', 'TikTok', 'Shop', 'Other'];

export const SUB_CITIES = [
  'Bole', 'Megenagna', 'Piazza', 'Merkato', 'Mexico', 'CMC', 'Sarbet', 'Kazanchis', 'Ayat', 'Gerji',
] as const;
export type SubCity = (typeof SUB_CITIES)[number];

export type Condition = 'New' | 'Like New' | 'Used - Good' | 'Used - Fair' | 'For Parts';
export const CONDITIONS: Condition[] = ['New', 'Like New', 'Used - Good', 'Used - Fair', 'For Parts'];

export type StorageType = 'SSD' | 'HDD' | 'eMMC';

export type Stage =
  | 'Discovered' | 'Shortlisted' | 'Seller Contacted' | 'Inspection' | 'Negotiation' | 'Purchased' | 'Sold';
export const STAGES: Stage[] = [
  'Discovered', 'Shortlisted', 'Seller Contacted', 'Inspection', 'Negotiation', 'Purchased', 'Sold',
];

export type TrustTag = 'Trusted' | 'Regular Seller' | 'New Seller' | 'Needs Verification' | 'Avoid';
export const TRUST_TAGS: TrustTag[] = ['Trusted', 'Regular Seller', 'New Seller', 'Needs Verification', 'Avoid'];

export type VerifyStatus = 'verified' | 'price_unclear' | 'price_changed' | 'sold' | 'link_dead' | 'unchecked';

/** Result of the link & price checker (scripts/fetch-telegram.ts). */
export interface Verification {
  status: VerifyStatus;
  checkedAt: string;
  linkOk: boolean;          // the individual post page loaded and still has the post
  priceInPost: number | null;
  priceEvidence?: string;   // the exact line in the post the price was read from
  priceMethod?: 'labelled' | 'loose' | 'gemini';
  otherPrices?: number[];   // other ETB amounts in the same post (multi-item posts)
  previousPriceEtb?: number;
  struckPrices?: number[];  // old prices the seller crossed out (❌ or strikethrough); not the asking price
  notes?: string[];
}

export interface Listing {
  id: string;
  title: string;
  brand: string;
  model: string;
  cpu: string;          // e.g. "Core i5-8350U"
  cpuGen?: number;      // e.g. 8 (Intel gen) or Ryzen series number
  ramGb: number;
  storageGb: number;
  storageType: StorageType;
  gpu?: string;
  screenIn?: number;
  condition: Condition;
  priceEtb: number;
  city: string;         // "Addis Ababa" by default
  subCity?: SubCity | null;
  platform: Platform;
  sourceType: SourceType;
  sellerId: string;
  sellerName: string;
  postUrl?: string | null;      // direct link to the individual post, never a synthetic placeholder
  imageUrl?: string | null;
  description?: string;
  postedAt: string;     // ISO time the post went up (or best known)
  addedAt: string;      // ISO time it was added to this app
  lastChecked?: string; // ISO time someone last confirmed / updated the link
  expectedResaleEtb?: number;
  aiEstimatedFields?: string[]; // fields guessed by AI or heuristics rather than read from the post
  saved?: boolean;
  stage?: Stage;        // set when the listing is in the buying pipeline
  notes?: string;
  verification?: Verification;
  imageSourceUrl?: string | null; // original remote photo URL when imageUrl is a local copy
  priceHistory?: PricePoint[];    // prices seen across feed refreshes, oldest first
}

export interface PricePoint { at: string; priceEtb: number }

export interface SellerHistoryEntry { date: string; text: string }

export interface Seller {
  id: string;
  name: string;
  platform: Platform;
  handle?: string;
  phone?: string;
  trust: TrustTag;
  autoTrust?: boolean; // true while the tag is set automatically from how often the shop posts
  notes: string;
  history: SellerHistoryEntry[];
}

export interface AlertRule {
  id: string;
  name: string;
  enabled: boolean;
  maxPriceEtb?: number;
  minRamGb?: number;
  brand?: string;
  subCity?: SubCity | '';
  minScore?: number;
  freshOnly: boolean;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  ruleId?: string;
  listingId?: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface BudgetTier { id: string; label: string; min: number; max: number }

export interface Settings {
  addisOnly: boolean;
  budgets: BudgetTier[];
  geminiApiKey: string;   // optional browser-side override; stored in localStorage only
  geminiModel: string;
  backendUrl: string;     // optional future scheduler / scraper backend
  telegramBotToken: string;
  telegramChatId: string;
  alertEmail: string;
  transportDefaultEtb: number;
  lastFreshCheck?: string;
  liveFeedUrl: string;
  freshWindowHours: number; // only show posts newer than this many hours (0 = show all)      // JSON file written by scripts/fetch-telegram.ts (same folder by default)
  demoMigratedV2?: boolean;
  budgetsV3?: boolean;
  hunter?: HunterProfile;
}

/** The Deal Hunter's buying profile: which posts count as a match. */
export interface HunterProfile { minEtb: number; maxEtb: number; brands: string[] }

/** A laptop post the fetcher couldn't turn into a listing (no price), kept for manual review. */
export interface ReviewPost { id: string; channel: string; sellerName: string; postUrl: string; postedAt: string; text: string; hasPhoto: boolean; city: string; brand: string | null; cpu: string | null; ramGb: number | null; storage: string | null; reason: string }

export interface LiveFeedSource { channel: string; ok: boolean; posts: number; listings: number; skippedNoPrice?: number; error?: string; discovered?: boolean }

export interface LiveFeedStatus {
  url: string;
  state: 'idle' | 'loading' | 'ok' | 'error' | 'missing';
  generatedAt?: string;  // when the fetcher ran
  loadedAt?: string;     // when this browser loaded the file
  count?: number;
  sources?: LiveFeedSource[];
  verification?: Record<string, number>;
  lastAdded?: number;    // new posts found by the last load in this browser
  review?: ReviewPost[]; // laptop posts with no price, for the Needs review queue
  error?: string;
}

export interface Filters {
  text: string;
  budgetId: string | null;
  minPrice?: number;
  maxPrice?: number;
  freshness: 'any' | '5h' | '12h' | '24h' | '3d' | '7d';
  brands: string[];
  minRamGb?: number;
  minStorageGb?: number;
  storageType?: StorageType | '';
  minCpuGen?: number;
  conditions: Condition[];
  subCities: SubCity[];
  platforms: Platform[];
  sourceTypes: SourceType[];
  groupDuplicates: boolean;
  verifiedOnly?: boolean;
  sort: 'score' | 'priceAsc' | 'priceDesc' | 'profit' | 'newest';
}

export type Page =
  | 'dashboard' | 'discover' | 'best' | 'compare' | 'sources' | 'saved' | 'pipeline'
  | 'sellers' | 'analytics' | 'alerts' | 'profit' | 'assistant' | 'settings' | 'brief';
