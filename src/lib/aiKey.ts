import type { Settings } from '../types';

export function resolveApiKey(settings: Settings): { key: string; source: 'settings' | 'environment' | 'none' } {
  if (settings.geminiApiKey.trim()) return { key: settings.geminiApiKey.trim(), source: 'settings' };
  let envKey = '';
  try {
    envKey = process.env.GEMINI_API_KEY || process.env.API_KEY || '';
  } catch {
    envKey = '';
  }
  envKey = envKey || (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || '';
  return envKey ? { key: envKey, source: 'environment' } : { key: '', source: 'none' };
}

export const hasGemini = (s: Settings) => resolveApiKey(s).source !== 'none';

