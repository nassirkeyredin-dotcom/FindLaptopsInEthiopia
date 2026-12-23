import type { Settings } from '../types';

export const DEFAULT_SETTINGS: Settings = {
  addisOnly: true,
  budgets: [
    { id: 'b1', label: '10k–15k', min: 10000, max: 15000 },
    { id: 'b2', label: '15k–20k', min: 15000, max: 20000 },
    { id: 'b3', label: '20k–30k', min: 20000, max: 30000 },
    { id: 'b4', label: '30k–40k', min: 30000, max: 40000 },
    { id: 'b5', label: '40k and over', min: 40000, max: 100000000 },
  ],
  geminiApiKey: '',
  geminiModel: 'gemini-flash-latest',
  backendUrl: '',
  telegramBotToken: '',
  telegramChatId: '',
  alertEmail: '',
  transportDefaultEtb: 500,
  liveFeedUrl: './live-listings.json',
  freshWindowHours: 12,
  demoMigratedV2: true,
  budgetsV3: true,
};

export const NO_UPPER_LIMIT = 100000000;

/** Default Deal Hunter profile: ETB 20,000–50,000, the five brands from the hunter brief. */
export const DEFAULT_HUNTER = { minEtb: 20000, maxEtb: 50000, brands: ['Dell', 'HP', 'Lenovo', 'Acer', 'Google'] };
export const HUNTER_BRANDS = ['Dell', 'HP', 'Lenovo', 'Acer', 'Google', 'Asus', 'Apple', 'Microsoft', 'Toshiba', 'MSI'];

/** "10k–15k ETB", or "40k+ ETB" when the tier has no real upper limit. */
export function budgetRange(b: { min: number; max: number }) {
  const k = (n: number) => `${Math.round(n / 100) / 10}k`.replace('.0k', 'k');
  return b.max >= NO_UPPER_LIMIT ? `${k(b.min)}+ ETB` : `${k(b.min)}–${k(b.max)} ETB`;
}
