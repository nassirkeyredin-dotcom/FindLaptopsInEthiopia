// Gemini (@google/genai) integration. Every function here returns null when no API key
// is configured or the call fails, and the caller falls back to the local logic in
// localParse.ts / scoring.ts. Responses use structured JSON (responseSchema).

import { GoogleGenAI, Type, type Schema } from '@google/genai';
import type { Filters, Settings } from '../types';
import { CONDITIONS, SUB_CITIES } from '../types';
import type { Scored } from './scoring';

import { resolveApiKey, hasGemini } from './aiKey';
export { resolveApiKey, hasGemini };

function client(settings: Settings) {
  const { key } = resolveApiKey(settings);
  return key ? new GoogleGenAI({ apiKey: key }) : null;
}

async function json<T>(settings: Settings, prompt: string, schema: Schema, system?: string): Promise<T | null> {
  const ai = client(settings);
  if (!ai) return null;
  const res = await ai.models.generateContent({
    model: settings.geminiModel || 'gemini-flash-latest',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: schema,
      systemInstruction: system,
      temperature: 0.2,
    },
  });
  const text = res.text;
  if (!text) return null;
  return JSON.parse(text) as T;
}

export async function testConnection(settings: Settings): Promise<string> {
  const r = await json<{ ok: boolean }>(settings, 'Reply with {"ok": true}.', {
    type: Type.OBJECT, properties: { ok: { type: Type.BOOLEAN } }, required: ['ok'],
  });
  if (!r) throw new Error('No API key configured.');
  return r.ok ? 'Connected' : 'Unexpected reply';
}

// 1. Natural-language search -> structured filters
export async function aiNlToFilters(settings: Settings, query: string): Promise<(Partial<Filters> & { explanation: string[] }) | null> {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      text: { type: Type.STRING, description: 'Free-text keywords not covered by other fields, or empty.' },
      brands: { type: Type.ARRAY, items: { type: Type.STRING } },
      minPrice: { type: Type.NUMBER, description: 'ETB' },
      maxPrice: { type: Type.NUMBER, description: 'ETB' },
      minRamGb: { type: Type.NUMBER },
      minStorageGb: { type: Type.NUMBER },
      storageType: { type: Type.STRING, enum: ['', 'SSD', 'HDD', 'eMMC'] },
      minCpuGen: { type: Type.NUMBER },
      subCities: { type: Type.ARRAY, items: { type: Type.STRING, enum: [...SUB_CITIES] } },
      freshness: { type: Type.STRING, enum: ['any', '5h', '24h', '3d', '7d'] },
      sort: { type: Type.STRING, enum: ['score', 'priceAsc', 'priceDesc', 'profit', 'newest'] },
      explanation: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Short phrases describing each applied filter.' },
    },
    required: ['explanation'],
  };
  const r = await json<Partial<Filters> & { explanation: string[] }>(
    settings,
    `Convert this laptop search into filters. Prices are Ethiopian Birr (ETB); "30k" means 30000. Only set fields the user actually asked for.\n\nQuery: ${query}`,
    schema,
  );
  if (!r) return null;
  // Drop empty values so they don't override existing filters.
  const clean: Partial<Filters> & { explanation: string[] } = { explanation: r.explanation ?? [] };
  for (const [k, v] of Object.entries(r)) {
    if (k === 'explanation' || v === '' || v == null || (Array.isArray(v) && !v.length) || v === 0) continue;
    (clean as Record<string, unknown>)[k] = v;
  }
  return clean;
}

// 2. Quick Paste parser
export interface AiParsed {
  brand: string; model: string; cpu: string; cpuGen: number | null; ramGb: number | null;
  storageGb: number | null; storageType: string; priceEtb: number | null; subCity: string;
  condition: string; sellerName: string; postUrl: string; title: string; estimatedFields: string[];
}

export async function aiParseListing(settings: Settings, raw: string): Promise<AiParsed | null> {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      brand: { type: Type.STRING }, model: { type: Type.STRING }, cpu: { type: Type.STRING },
      cpuGen: { type: Type.NUMBER, nullable: true }, ramGb: { type: Type.NUMBER, nullable: true },
      storageGb: { type: Type.NUMBER, nullable: true }, storageType: { type: Type.STRING, enum: ['SSD', 'HDD', 'eMMC'] },
      priceEtb: { type: Type.NUMBER, nullable: true },
      subCity: { type: Type.STRING, enum: ['', ...SUB_CITIES] },
      condition: { type: Type.STRING, enum: [...CONDITIONS] },
      sellerName: { type: Type.STRING }, postUrl: { type: Type.STRING }, title: { type: Type.STRING },
      estimatedFields: {
        type: Type.ARRAY, items: { type: Type.STRING },
        description: 'Names of fields NOT explicitly stated in the text that you inferred or guessed.',
      },
    },
    required: ['brand', 'model', 'cpu', 'storageType', 'condition', 'title', 'estimatedFields', 'subCity', 'sellerName', 'postUrl'],
  };
  return json<AiParsed>(
    settings,
    `Extract one laptop listing from this raw post (Telegram/Jiji/Facebook, may mix English and Amharic). Prices are in ETB. ` +
    `Use null for numbers that are not stated and cannot be reasonably inferred. List every inferred field in estimatedFields. ` +
    `postUrl only if a URL is literally present in the text, otherwise empty.\n\n---\n${raw}\n---`,
    schema,
  );
}

// 3a. Deal scoring narrative grounded in our computed numbers
export async function aiDealOpinion(settings: Settings, s: Scored): Promise<{ verdict: string; risks: string[]; questionsForSeller: string[] } | null> {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      verdict: { type: Type.STRING },
      risks: { type: Type.ARRAY, items: { type: Type.STRING } },
      questionsForSeller: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ['verdict', 'risks', 'questionsForSeller'],
  };
  const l = s.listing;
  return json(settings,
    `Give a short buying opinion for this used laptop in Addis Ababa. Base it ONLY on these facts; say if something important is unknown.\n` +
    JSON.stringify({
      title: l.title, priceEtb: l.priceEtb, condition: l.condition, cpu: l.cpu, cpuGen: l.cpuGen, ramGb: l.ramGb,
      storage: `${l.storageGb} ${l.storageType}`, subCity: l.subCity, platform: l.platform, sourceType: l.sourceType,
      localDealScore: s.score, marketMedianEtb: s.marketMedian, comparableSampleSize: s.sampleSize,
      estimatedProfitEtb: s.estProfit, aiEstimatedFields: l.aiEstimatedFields,
    }),
    schema,
    'You are a careful used-laptop buying advisor. Never invent facts. Keep verdict under 50 words.',
  );
}

// 3b. Buying Q&A grounded in active records
export async function aiAnswer(settings: Settings, question: string, context: Scored[], history: { role: 'user' | 'model'; text: string }[]) {
  const ai = client(settings);
  if (!ai) return null;
  const rows = context.slice(0, 80).map((s) => ({
    id: s.listing.id, title: s.listing.title, priceEtb: s.listing.priceEtb, subCity: s.listing.subCity,
    condition: s.listing.condition, ramGb: s.listing.ramGb, storage: `${s.listing.storageGb}${s.listing.storageType}`,
    cpuGen: s.listing.cpuGen, platform: s.listing.platform, sourceType: s.listing.sourceType,
    postedAt: s.listing.postedAt, score: s.score, label: s.label, marketMedian: Math.round(s.marketMedian),
    estProfit: s.estProfit, hasPostUrl: !!s.listing.postUrl,
  }));
  const system =
    'You are the assistant inside "Ethiopia Laptop Deal Finder". Answer ONLY using the LISTINGS JSON provided. ' +
    'Prices are ETB. Always mention sourceType when recommending a listing; DEMO records are sample data, not real offers. ' +
    'If the data cannot answer the question, say exactly what is missing. Never claim to have browsed or scraped marketplaces. ' +
    'Refer to listings by title and id. Be concise.';
  const res = await ai.models.generateContent({
    model: settings.geminiModel || 'gemini-flash-latest',
    contents: [
      ...history.slice(-8).map((h) => ({ role: h.role, parts: [{ text: h.text }] })),
      { role: 'user', parts: [{ text: `LISTINGS (${rows.length} of ${context.length} in scope):\n${JSON.stringify(rows)}\n\nQUESTION: ${question}` }] },
    ],
    config: { systemInstruction: system, temperature: 0.3 },
  });
  return res.text ?? null;
}

// 4. Image-based condition inspection
export interface Inspection {
  overall: string; visibleIssues: string[]; positives: string[]; checklist: string[]; confidence: 'Low' | 'Medium' | 'High';
}

export async function aiInspectImage(settings: Settings, base64: string, mimeType: string, note: string): Promise<Inspection | null> {
  const ai = client(settings);
  if (!ai) return null;
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      overall: { type: Type.STRING },
      visibleIssues: { type: Type.ARRAY, items: { type: Type.STRING } },
      positives: { type: Type.ARRAY, items: { type: Type.STRING } },
      checklist: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'What to check in person.' },
      confidence: { type: Type.STRING, enum: ['Low', 'Medium', 'High'] },
    },
    required: ['overall', 'visibleIssues', 'positives', 'checklist', 'confidence'],
  };
  const res = await ai.models.generateContent({
    model: settings.geminiModel || 'gemini-flash-latest',
    contents: [{
      role: 'user',
      parts: [
        { inlineData: { data: base64, mimeType } },
        { text: `Inspect this used laptop photo for VISIBLE condition only (scratches, dents, cracked screen, missing keys, hinge damage, dead pixels, stickers hiding damage). You cannot judge internal hardware, BIOS/Computrace locks, or battery health from a photo; say so where relevant. Buyer note: ${note || 'none'}` },
      ],
    }],
    config: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2 },
  });
  return res.text ? (JSON.parse(res.text) as Inspection) : null;
}
