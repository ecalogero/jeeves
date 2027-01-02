import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { PrismaClient } from '@prisma/client';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { verifyFirebaseToken, AuthRequest } from './src/middleware/auth.js';
import wardrobeRouter from './src/routes/wardrobe.js';
import preferencesRouter from './src/routes/preferences.js';
import outfitHistoryRouter from './src/routes/outfitHistory.js';
import shopperCacheRouter, { computeGapsHash } from './src/routes/shopperCache.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = parseInt(process.env.PORT || '3000', 10);

// ── Security middleware ────────────────────────────────────────────────────────
app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',')
    : ['https://jeeves-349349424398.europe-west2.run.app'],
  credentials: true,
}));

// ── Rate limiting for AI endpoints (per user or per IP) ──────────────────────
const aiLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req as AuthRequest).uid ?? (req.ip || 'anon'),
  message: { error: 'Too many requests, please try again in a minute.' },
});

// ── Input sanitisation helpers ────────────────────────────────────────────────
/**
 * Strip characters that can be used to hijack LLM prompts:
 * newlines, carriage returns, and markdown-style separators.
 */
function sanitiseForPrompt(value: unknown, maxLength = 300): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\r\n]+/g, ' ')       // collapse newlines
    .replace(/`{3,}/g, '')          // remove triple-backtick fences
    .replace(/---+/g, '')           // remove horizontal rules
    .slice(0, maxLength)
    .trim();
}

/**
 * Validate a URL before server-side fetch.
 * Throws on disallowed schemes or internal hosts.
 */
function validateFetchUrl(raw: string): URL {
  const parsed = new URL(raw); // throws on malformed URLs
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw new Error('Invalid URL scheme');
  }
  const disallowedHosts = [
    'metadata.google.internal',
    '169.254.169.254',
    'localhost',
    '127.0.0.1',
    '::1',
    '0.0.0.0',
    '169.254.',
    'fd00.',
    'fc00.',
    '10.',
    '172.16.',
    '192.168.',
  ];
  if (disallowedHosts.some(h => parsed.hostname === h || parsed.hostname.startsWith(h))) {
    throw new Error('Disallowed host');
  }
  return parsed;
}

// Allow large payloads for user photos
app.use(express.json({ limit: '35mb' }));

// ── Database-backed API routes ─────────────────────────────────────────────
if (process.env.DATABASE_URL) {
  app.use('/api/wardrobe', verifyFirebaseToken, wardrobeRouter);
  app.use('/api/preferences', verifyFirebaseToken, preferencesRouter);
  app.use('/api/outfit-history', verifyFirebaseToken, outfitHistoryRouter);
  app.use('/api/shopper-cache', verifyFirebaseToken, shopperCacheRouter);
} else {
  console.warn('DATABASE_URL not set — DB-backed routes disabled. Add DATABASE_URL to .env to enable.');
}

// ── iCal proxy ────────────────────────────────────────────────────────────────
// Fetches and parses a remote .ics file server-side to avoid CORS issues
app.get('/api/ical-proxy', verifyFirebaseToken, async (req, res) => {
  const rawUrl = req.query.url as string;
  if (!rawUrl) return res.status(400).json({ error: 'url query param is required' });

  let validatedUrl: URL;
  try {
    validatedUrl = validateFetchUrl(rawUrl);
  } catch {
    return res.status(400).json({ error: 'Invalid or disallowed URL' });
  }

  try {
    const icsRes = await fetch(validatedUrl.toString(), { headers: { 'User-Agent': 'Jeeves/1.0' } });
    if (!icsRes.ok) return res.status(502).json({ error: 'Upstream calendar fetch failed' });
    const text = await icsRes.text();
    const events = parseIcs(text);
    return res.json(events);
  } catch (err: any) {
    console.error('[iCal proxy] error:', err);
    return res.status(500).json({ error: 'Failed to fetch calendar' });
  }
});

function parseIcs(icsText: string): object[] {
  const events: object[] = [];
  const lines = icsText.replace(/\r\n[ \t]/g, '').split(/\r?\n/);

  let current: Record<string, string> | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { current = {}; continue; }
    if (line === 'END:VEVENT' && current) {
      const start = parseIcsDate(current['DTSTART'] ?? current['DTSTART;TZID'] ?? '');
      const end = parseIcsDate(current['DTEND'] ?? current['DTEND;TZID'] ?? '');
      if (start) {
        events.push({
          id: current['UID'] ?? `ics-${Date.now()}-${Math.random()}`,
          title: unescapeIcs(current['SUMMARY'] ?? 'Event'),
          startTime: start,
          endTime: end ?? new Date(new Date(start).getTime() + 3600000).toISOString(),
          location: unescapeIcs(current['LOCATION'] ?? ''),
          description: unescapeIcs(current['DESCRIPTION'] ?? ''),
        });
      }
      current = null;
      continue;
    }
    if (current && line.includes(':')) {
      const colon = line.indexOf(':');
      const key = line.slice(0, colon).split(';')[0];
      const fullKey = line.slice(0, colon);
      current[key] = line.slice(colon + 1);
      if (fullKey !== key) current[fullKey] = line.slice(colon + 1);
    }
  }
  return events;
}

function parseIcsDate(val: string): string | null {
  if (!val) return null;
  // DATE-TIME: 20241025T090000Z or 20241025T090000
  const m = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (m) {
    const [, y, mo, d, h, mi, s, z] = m;
    return `${y}-${mo}-${d}T${h}:${mi}:${s}${z || ''}`;
  }
  // DATE: 20241025
  const dm = val.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dm) return `${dm[1]}-${dm[2]}-${dm[3]}T00:00:00`;
  return null;
}

function unescapeIcs(s: string): string {
  return s.replace(/\\n/g, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
}

// Shared server-side GenAI client — uses Vertex AI via Application Default Credentials
const ai = new GoogleGenAI({
  vertexai: true,
  project: process.env.GOOGLE_CLOUD_PROJECT,
  location: process.env.GOOGLE_CLOUD_LOCATION ?? 'us-central1',
});

const VALID_FORMALITIES = new Set(['casual', 'smart_casual', 'business_casual', 'business_formal', 'formal']);

// API endpoint for Virtual Outfit Try-On with Nano Banana
app.post('/api/stylist/preview-outfit', aiLimiter, async (req, res) => {
  try {
    const {
      userPhotoBase64,
      userPhotoMimeType = 'image/jpeg',
      outfitTitle,
      outfitSubtitle,
      itemsDescription,
      meetingTitle,
      formality,
    } = req.body;

    if (!userPhotoBase64) {
      return res.status(400).json({ error: 'User photo is required.' });
    }

    // Sanitise all user-controlled strings before LLM interpolation (C2)
    const safeOutfitTitle    = sanitiseForPrompt(outfitTitle, 100) || 'The Polished Look';
    const safeOutfitSubtitle = sanitiseForPrompt(outfitSubtitle, 100);
    const safeItemsDesc      = sanitiseForPrompt(itemsDescription, 500);
    const safeMeetingTitle   = sanitiseForPrompt(meetingTitle, 100) || 'Executive Meeting';
    const safeFormality      = VALID_FORMALITIES.has(formality) ? formality : 'smart_casual';

    // Strip data URL prefix if included
    const cleanBase64 = userPhotoBase64.replace(/^data:image\/[a-z]+;base64,/, '');

    const promptText = `You are a world-class luxury fashion photographer and virtual tailor.
Take the person in the provided input photo and generate a stunning, photorealistic fashion editorial portrait of them naturally wearing this exact curated outfit ensemble:

Outfit Title: ${safeOutfitTitle}
Subtitle: ${safeOutfitSubtitle}
Occasion: ${safeMeetingTitle} (${safeFormality} dress code)

Complete Ensemble to dress the user in:
${safeItemsDesc}

CRITICAL INSTRUCTIONS:
1. Identity & Likeness: Preserve the person's face, facial features, hair color/style, eye shape, skin tone, body build, and identity accurately from the input reference photo.
2. Fit & Tailoring: Render the specified clothes perfectly tailored to their body proportions. Include realistic fabric textures (wool weave, cotton crispness, leather grain, cashmere softness, natural stitching, seams, and authentic creases).
3. Pose & Lighting: Natural, confident posture. Soft, flattering professional editorial lighting.
4. Setting: Sophisticated London architectural backdrop (e.g. minimalist contemporary office, Canary Wharf colonnade, or luxury hotel lounge) with shallow depth of field.
5. Quality: Ultra-realistic, photorealistic 8k, sharp focus, magazine quality.`;

    const parts: any[] = [
      {
        inlineData: {
          data: cleanBase64,
          mimeType: userPhotoMimeType,
        },
      },
      {
        text: promptText,
      },
    ];

    // Generate outfit preview using Gemini image generation (experimental)
    let response;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: { parts },
        config: { responseModalities: ['IMAGE', 'TEXT'] },
      });
    } catch (modelErr: any) {
      console.warn('Primary image model attempt error:', modelErr);
      response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: { parts },
      });
    }

    let generatedImageUrl: string | null = null;
    const candidates = response.candidates || [];
    if (candidates.length > 0 && candidates[0].content?.parts) {
      for (const part of candidates[0].content.parts) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || 'image/png';
          generatedImageUrl = `data:${mime};base64,${part.inlineData.data}`;
          break;
        }
      }
    }

    if (!generatedImageUrl) {
      // If the model returned text description or safety block, extract message
      const textResponse = response.text || 'Image generation completed without visual payload.';
      return res.status(500).json({
        error: 'Unable to render outfit preview image. Please try another photo angle.',
        details: textResponse,
      });
    }

    return res.json({
      success: true,
      imageUrl: generatedImageUrl,
      outfitTitle,
    });
  } catch (err: any) {
    console.error('Outfit preview generation error:', err);
    return res.status(500).json({
      error: 'Failed to generate outfit preview.',
    });
  }
});

// Optional auth middleware — attaches uid if a valid token is present.
// If a Bearer token is supplied but fails verification, the request is rejected (H3).
async function optionalAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    // Token present — must be valid, otherwise reject
    await verifyFirebaseToken(req, res, next);
  } else {
    next();
  }
}

// API endpoint for Personal Shopper Agent with Google Search Grounding
app.post('/api/shopper/recommendations', optionalAuth, aiLimiter, async (req, res) => {
  try {
    const {
      meetings = [],
      wardrobe = [],
      preferences = null,
      gaps = [],
      userQuery = '',
    } = req.body;

    const profileKey = `${preferences?.gender || 'women'}|${preferences?.budgetPerItem || '60_to_120'}|${(preferences?.preferredShops || []).sort().join(',')}`;

    // Check shopper cache for authenticated users
    const uid = (req as AuthRequest).uid;
    if (uid && process.env.DATABASE_URL && gaps.length > 0 && !userQuery) {
      const prisma = new PrismaClient();
      const gapsHash = computeGapsHash(gaps, profileKey);
      const cached = await prisma.shopperCache.findFirst({
        where: { userId: uid, gapsHash, expiresAt: { gt: new Date() } },
      });
      if (cached) {
        return res.json({
          success: true,
          recommendations: cached.recommendations,
          webSources: [],
          totalGapsAddressed: gaps.length,
          fromCache: true,
        });
      }
    }

    // Sanitise all user-provided strings before LLM prompt interpolation (C1)
    const meetingsSummary = meetings
      .slice(0, 7)
      .map((m: any) => {
        const title    = sanitiseForPrompt(m.title, 80);
        const location = sanitiseForPrompt(m.location, 80);
        const formality = VALID_FORMALITIES.has(m.formality) ? m.formality : 'casual';
        const date = typeof m.startTime === 'string' ? m.startTime.split('T')[0] : 'Upcoming';
        return `- "${title}" (${formality}, at ${location}) on ${date}`;
      })
      .join('\n');

    const wardrobeSummary = wardrobe
      .slice(0, 100)
      .map((i: any) => {
        const name       = sanitiseForPrompt(i.name, 80);
        const category   = sanitiseForPrompt(i.category, 30);
        const subcategory = sanitiseForPrompt(i.subcategory, 30);
        const formality  = VALID_FORMALITIES.has(i.formality) ? i.formality : 'casual';
        const color      = sanitiseForPrompt(i.color, 30);
        const warmth     = typeof i.warmth === 'number' ? Math.max(1, Math.min(5, i.warmth)) : '?';
        const tags       = Array.isArray(i.weatherTags)
          ? i.weatherTags.map((t: any) => sanitiseForPrompt(t, 20)).join(',')
          : 'none';
        return `- ${name} (${category}/${subcategory}, ${formality}, ${color}, warmth: ${warmth}/5, weather: ${tags})`;
      })
      .join('\n');

    const gapsSummary = gaps
      .slice(0, 20)
      .map((g: any) => {
        const title = sanitiseForPrompt(g.title, 80);
        const desc  = sanitiseForPrompt(g.description, 150);
        const severity = sanitiseForPrompt(g.severity, 20).toUpperCase();
        return `- [${severity}] ${title}: ${desc}`;
      })
      .join('\n');

    // Sanitise preference fields before prompt interpolation (C1/M1)
    const VALID_GENDERS = new Set(['women', 'men', 'non_binary']);
    const VALID_AGE_GROUPS = new Set(['child', '20s_30s', '40s_50s', '60s_plus']);
    const VALID_BUDGETS = new Set(['under_30', '30_to_60', '60_to_120', 'over_120']);
    const VALID_WARMTH_LEANS = new Set(['cold', 'balanced', 'warm']);

    const safeGender     = VALID_GENDERS.has(preferences?.gender) ? preferences.gender : 'women';
    const safeAgeGroup   = VALID_AGE_GROUPS.has(preferences?.ageGroup) ? preferences.ageGroup : null;
    const safeBudget     = VALID_BUDGETS.has(preferences?.budgetPerItem) ? preferences.budgetPerItem : '60_to_120';
    const safeWarmthLean = VALID_WARMTH_LEANS.has(preferences?.warmthLean) ? preferences.warmthLean : 'balanced';
    const safeSkinTone   = sanitiseForPrompt(preferences?.skinTone, 50);
    const safeHairColor  = sanitiseForPrompt(preferences?.hairColor, 50);
    const safeDressSize  = sanitiseForPrompt(preferences?.dressSize, 20);
    const safeShoeSize   = sanitiseForPrompt(preferences?.shoeSize, 20);
    const safeUserQuery  = sanitiseForPrompt(userQuery, 300);
    const safeShops      = Array.isArray(preferences?.preferredShops)
      ? preferences.preferredShops.map((s: any) => sanitiseForPrompt(s, 50)).filter(Boolean)
      : [];
    const safeFavColors  = Array.isArray(preferences?.favoriteColors)
      ? preferences.favoriteColors.map((c: any) => sanitiseForPrompt(c, 30)).filter(Boolean)
      : ['Navy', 'Charcoal', 'Neutral'];
    const safeDislikedMaterials = Array.isArray(preferences?.dislikedMaterials)
      ? preferences.dislikedMaterials.map((m: any) => sanitiseForPrompt(m, 30)).filter(Boolean)
      : [];

    const ageGroupLabel: Record<string, string> = {
      child: 'Child / Teen', '20s_30s': '20s–30s', '40s_50s': '40s–50s', '60s_plus': '60s+',
    };
    const budgetLabel: Record<string, string> = {
      under_30: 'Under £30 per item — STRICTLY only recommend items under £30',
      '30_to_60': '£30–£60 per item — STRICTLY only recommend items in this price range',
      over_120: '£120+ per item — premium and luxury items welcome',
      '60_to_120': '£60–£120 per item — mid-market to premium',
    };
    const genderLabel: Record<string, string> = {
      men: 'Menswear — recommend only menswear brands, cuts, and silhouettes',
      non_binary: 'Gender-neutral / unisex — recommend unisex or gender-neutral pieces',
      women: 'Womenswear — recommend only womenswear brands, cuts, and silhouettes (e.g. Reiss, ME+EM, Cos, Arket, Jigsaw, Sezane, & Other Stories)',
    };
    const retailersBySex: Record<string, string> = {
      men: "Reiss, COS, Uniqlo, Charles Tyrwhitt, Paul Smith, Oliver Spencer, Church's, Grenson, John Lewis, Selfridges, Mr Porter",
      non_binary: 'COS, Arket, Uniqlo, & Other Stories, Toteme, Weekday, John Lewis, ASOS',
      women: 'Reiss, ME+EM, Cos, Arket, Jigsaw, Sezane, & Other Stories, John Lewis, Selfridges, Whistles, Phase Eight, L.K.Bennett',
    };

    const promptText = `You are "Jeeves Personal Shopper", an elite London personal stylist and luxury wardrobe acquisitions advisor.
Your role is to analyze the client's upcoming calendar meetings, current wardrobe catalog, detected wardrobe gaps, and personal style preferences, then search the live web to recommend 3 to 5 real, commercially available clothing items to purchase.

Client's Upcoming Meetings:
${meetingsSummary || 'General smart business commute & meetings'}

Existing Wardrobe Inventory (${wardrobe.length} items):
${wardrobeSummary || 'Basic wardrobe'}

Identified Wardrobe Gaps:
${gapsSummary || 'General capsule replenishment'}

Client Preferences:
- Style: ${genderLabel[safeGender]}${safeAgeGroup ? `\n- Age Group: ${ageGroupLabel[safeAgeGroup]} — style suggestions should suit this life stage` : ''}${safeDressSize ? `\n- Clothing Size: UK ${safeDressSize} — only recommend items available in this size` : ''}${safeShoeSize ? `\n- Shoe Size: UK ${safeShoeSize} — only recommend footwear available in this size` : ''}
- Budget: ${budgetLabel[safeBudget]}${safeSkinTone ? `\n- Skin Tone: ${safeSkinTone} — suggest colours and tones that complement this complexion` : ''}${safeHairColor ? `\n- Hair Colour: ${safeHairColor} — consider colour harmony with outfit and hair` : ''}
- Warmth Lean: ${safeWarmthLean}
- Commute Walking Priority: ${preferences?.commuteComfortPriority ? 'Favors comfortable transit footwear' : 'Standard'}
- Rain Tolerance: ${typeof preferences?.rainToleranceThreshold === 'number' ? Math.max(0, Math.min(100, preferences.rainToleranceThreshold)) : 30}% threshold
- Favorite Colors: ${safeFavColors.join(', ') || 'Navy, Charcoal, Neutral'}
- Disliked Materials: ${safeDislikedMaterials.join(', ') || 'None'}

${safeUserQuery ? `Client Specific Shopping Request: "${safeUserQuery}"` : 'Client Objective: Recommend items that resolve their highest priority wardrobe gaps and prepare them for their upcoming calendar commitments and London weather.'}

Search Grounding Instructions:
${safeShops.length > 0 ? `PRIORITY RETAILERS (always search these first): ${safeShops.join(', ')}\n` : ''}Use Google Search to find authentic, real garment models currently available from ${safeShops.length > 0 ? `the client's preferred retailers (${safeShops.join(', ')}) and other ` : ''}reputable UK/international fashion ${safeGender === 'men' ? 'menswear ' : safeGender === 'non_binary' ? 'gender-neutral ' : 'womenswear '}brands and retailers (such as ${retailersBySex[safeGender]}).

CRITICAL OUTPUT FORMAT:
You MUST respond with a valid JSON array of recommended items inside a \`\`\`json markdown block. Do not include extra conversational text outside the JSON code block.
Each item in the array must have the following schema:
[
  {
    "id": "rec-1",
    "title": "Exact Product Name",
    "brand": "Brand Name",
    "category": "tops" | "bottoms" | "outerwear" | "footwear" | "accessories",
    "subcategory": "e.g. trench coat, oxford shoes, chelsea boots, wool trousers, cashmere knit",
    "formality": "casual" | "smart_casual" | "business_casual" | "business_formal" | "formal",
    "warmth": 1 to 5 (integer, where 1 is summer light, 3 is mid-season, 5 is heavy winter),
    "weatherTags": ["rain_friendly" | "cold" | "breathable" | "all_weather"],
    "color": "Color Name (e.g. Navy, Dark Charcoal, Camel, Black)",
    "colorHex": "#hexCode",
    "material": "e.g. 100% Water-repellent Cotton Gabardine",
    "priceEstimate": "e.g. £285",
    "retailer": "e.g. Mackintosh / Mr Porter",
    "reason": "Detailed, bespoke explanation of why this exact piece fills the client's wardrobe gap, how it pairs with their upcoming meetings, and how it handles London commutes.",
    "searchQueryUrl": "Direct Google Search URL for the item (e.g. https://www.google.com/search?tbm=shop&q=Brand+Product+Name)",
    "meetingFit": "Which upcoming meeting this immediately elevates"
  }
]`;

    let response;
    let geminiError: string | null = null;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: promptText,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
    } catch (primaryErr: any) {
      const errMsg = primaryErr?.message || String(primaryErr);
      console.error('[Shopper] Gemini search-grounded call failed:', errMsg);
      geminiError = errMsg;
      try {
        // Retry without search grounding (still returns AI recommendations)
        response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: promptText,
        });
        geminiError = null; // retry succeeded
      } catch (retryErr: any) {
        const retryMsg = retryErr?.message || String(retryErr);
        console.error('[Shopper] Gemini retry also failed:', retryMsg);
        geminiError = retryMsg;
        response = null;
      }
    }

    // Surface Gemini failure to caller instead of silently serving fallback items
    if (!response && geminiError) {
      return res.status(502).json({
        error: 'AI shopping service unavailable. Please try again.',
      });
    }

    const responseText = response?.text || '';
    console.log('[Shopper] Gemini response length:', responseText.length, 'chars');
    
    // Extract web search grounding citations if available
    const groundingChunks = (response?.candidates?.[0] as any)?.groundingMetadata?.groundingChunks || [];
    const webSources = groundingChunks
      .filter((chunk: any) => chunk.web?.uri)
      .map((chunk: any) => ({
        title: chunk.web.title || 'Fashion Retailer',
        url: chunk.web.uri,
      }));

    // Extract JSON block
    let recommendations: any[] = [];
    const jsonMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    const candidateJson = jsonMatch ? jsonMatch[1].trim() : responseText.trim();

    try {
      recommendations = JSON.parse(candidateJson);
      if (!Array.isArray(recommendations) && Array.isArray((recommendations as any).recommendations)) {
        recommendations = (recommendations as any).recommendations;
      }
    } catch (parseErr) {
      // Fallback regex attempt for JSON array
      const arrayMatch = candidateJson.match(/\[\s*\{[\s\S]*\}\s*\]/);
      if (arrayMatch) {
        try {
          recommendations = JSON.parse(arrayMatch[0]);
        } catch (e) {
          console.error('[Shopper] Failed secondary JSON parse:', e);
        }
      }
    }

    if (!Array.isArray(recommendations) || recommendations.length === 0) {
      console.error('[Shopper] Gemini returned no parseable recommendations. Raw response:', responseText.slice(0, 500));
      return res.status(502).json({
        error: 'AI returned no recommendations — the model may have refused or returned malformed output. Please try again.',
      });
    }

    // Validate and normalise AI response fields before returning to client (H4)
    const VALID_CATEGORIES = new Set(['tops', 'bottoms', 'outerwear', 'footwear', 'accessories']);
    const VALID_WEATHER_TAGS = new Set(['rain_friendly', 'cold', 'sunny', 'windy', 'breathable', 'all_weather']);

    function safeHttpsUrl(raw: unknown, fallback: string): string {
      if (typeof raw !== 'string') return fallback;
      try {
        const u = new URL(raw);
        if (u.protocol === 'https:' || u.protocol === 'http:') return raw;
      } catch {}
      return fallback;
    }

    if (Array.isArray(recommendations) && recommendations.length > 0) {
      recommendations = recommendations.map((item, idx) => {
        const matchingSource = webSources[idx] || webSources[0];
        const brandPlusTitle = `${String(item.brand || '')} ${String(item.title || '')}`.trim();
        const fallbackSearch = `https://www.google.com/search?q=${encodeURIComponent(brandPlusTitle + ' buy UK')}&tbm=shop`;
        const searchUrl  = safeHttpsUrl(item.searchQueryUrl, fallbackSearch);
        const sourceUrl  = safeHttpsUrl(matchingSource?.url, searchUrl);

        return {
          id: String(item.id || `rec-${Date.now()}-${idx}`).slice(0, 50),
          title: String(item.title || 'Curated Essential').slice(0, 200),
          brand: String(item.brand || 'London Heritage').slice(0, 100),
          category: VALID_CATEGORIES.has(item.category) ? item.category : 'outerwear',
          subcategory: String(item.subcategory || 'garment').slice(0, 80),
          formality: VALID_FORMALITIES.has(item.formality) ? item.formality : 'smart_casual',
          warmth: typeof item.warmth === 'number' ? Math.max(1, Math.min(5, Math.round(item.warmth))) : 3,
          weatherTags: Array.isArray(item.weatherTags)
            ? item.weatherTags.filter((t: any) => VALID_WEATHER_TAGS.has(t))
            : ['all_weather'],
          color: String(item.color || 'Navy').slice(0, 50),
          colorHex: /^#[0-9a-fA-F]{3,6}$/.test(item.colorHex) ? item.colorHex : '#1a2b4c',
          material: String(item.material || 'Premium Natural Fiber').slice(0, 150),
          priceEstimate: String(item.priceEstimate || '£180').slice(0, 30),
          retailer: String(item.retailer || 'UK Flagship').slice(0, 100),
          reason: String(item.reason || 'Curated specifically to satisfy your upcoming schedule.').slice(0, 1000),
          searchQueryUrl: searchUrl,
          sourceUrl,
          sourceTitle: String(matchingSource?.title || `${item.brand || 'Retailer'} Official`).slice(0, 200),
          meetingFit: String(item.meetingFit || meetings[0]?.title || 'Upcoming business meetings').slice(0, 200),
        };
      });
    }

    // Save to cache for authenticated users
    if (uid && process.env.DATABASE_URL && gaps.length > 0 && !userQuery && recommendations.length > 0) {
      try {
        const prisma = new PrismaClient();
        const gapsHash = computeGapsHash(gaps, profileKey);
        await prisma.shopperCache.create({
          data: {
            userId: uid,
            gapsHash,
            recommendations,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      } catch (cacheErr) {
        console.warn('Failed to save shopper cache:', cacheErr);
      }
    }

    return res.json({
      success: true,
      recommendations,
      webSources,
      totalGapsAddressed: gaps.length,
    });
  } catch (err: any) {
    console.error('Personal shopper error:', err);
    return res.status(500).json({
      error: 'Failed to generate shopping recommendations.',
    });
  }
});


// ── Wardrobe Image Analysis ────────────────────────────────────────────────────
// Registered outside the DATABASE_URL block — works with or without a DB.
// 1. Fetches the already-uploaded S3 image
// 2. Calls Gemini Vision to extract structured wardrobe metadata
// 3. Calls Gemini image generation to produce a clean retail-style photo
// 4. Uploads the generated image to S3 and returns both
app.post('/api/wardrobe/analyze-image', verifyFirebaseToken, aiLimiter, async (req, res) => {
  try {
    const { imageUrl, gender } = req.body;
    if (!imageUrl) return res.status(400).json({ error: 'imageUrl required' });

    // Validate URL before server-side fetch to prevent SSRF (H1)
    let validatedImageUrl: URL;
    try {
      validatedImageUrl = validateFetchUrl(imageUrl);
    } catch {
      return res.status(400).json({ error: 'Invalid or disallowed imageUrl' });
    }

    const VALID_GENDERS_IMG = new Set(['women', 'men', 'non_binary']);
    const safeGenderImg = VALID_GENDERS_IMG.has(gender) ? gender : 'women';
    const genderContext = safeGenderImg === 'men' ? 'menswear' : safeGenderImg === 'non_binary' ? 'gender-neutral/unisex' : 'womenswear';

    // Fetch uploaded image as base64 for Gemini inline data
    const imgRes = await fetch(validatedImageUrl.toString());
    if (!imgRes.ok) return res.status(502).json({ error: 'Could not fetch image for analysis' });
    const buffer = Buffer.from(await imgRes.arrayBuffer());
    const base64 = buffer.toString('base64');
    const mimeType = imgRes.headers.get('content-type') || 'image/jpeg';

    // ── 1. Metadata extraction ───────────────────────────────────────────────
    const metadataRes = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: {
        parts: [
          { inlineData: { data: base64, mimeType } },
          {
            text: `Analyse this ${genderContext} clothing item and return ONLY a valid JSON object — no markdown, no explanation.
{
  "name": "retail-style product name appropriate for ${genderContext} (e.g. 'Navy Slim-Fit Wool Blazer')",
  "category": "tops" | "bottoms" | "outerwear" | "footwear" | "accessories" | "one_piece",
  "subcategory": "specific garment type (e.g. blazer, t-shirt, chinos, chelsea boots, overcoat)",
  "formality": "casual" | "smart_casual" | "business_casual" | "business_formal" | "formal",
  "warmth": <integer 1–5; 1=summer light, 3=mid-season, 5=heavy winter>,
  "color": "primary colour name (e.g. Navy, Charcoal, Burgundy, Camel)",
  "colorHex": "<closest hex code for the primary colour>",
  "material": "fabric/material (e.g. 100% Merino Wool, Cotton-Linen blend)",
  "weatherTags": <array of applicable: "rain_friendly" | "cold" | "sunny" | "windy" | "breathable" | "all_weather">
}`,
          },
        ],
      },
    });

    let metadata: Record<string, any> = {};
    try {
      const text = metadataRes.text || '';
      const match = text.match(/\{[\s\S]*\}/);
      metadata = JSON.parse(match ? match[0] : text);
    } catch {
      // metadata stays empty — user fills manually
    }

    // ── 2. Retail image generation ───────────────────────────────────────────
    let cleanImageUrl: string = imageUrl; // fallback to original if generation fails

    try {
      const imgGenRes = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: {
          parts: [
            { inlineData: { data: base64, mimeType } },
            {
              text: `Create a professional e-commerce product photograph of this exact clothing item.
Display it flat-lay on a clean white or pale grey background with soft, even studio lighting.
No mannequin, no model, no background clutter. Just the garment laid out neatly.
Style: luxury retail catalogue. Sharp focus, accurate colours, natural fabric texture.`,
            },
          ],
        },
        config: { responseModalities: ['IMAGE', 'TEXT'] },
      });

      const genParts = imgGenRes.candidates?.[0]?.content?.parts ?? [];
      for (const part of genParts) {
        if (part.inlineData?.data) {
          const bucket = process.env.AWS_S3_BUCKET;
          const region = process.env.AWS_REGION;
          if (bucket && region) {
            const s3 = new S3Client({
              region,
              credentials: {
                accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
                secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
              },
            });
            const genMime = part.inlineData.mimeType || 'image/png';
            const ext = genMime.split('/')[1] || 'png';
            const uid = (req as AuthRequest).uid;
            const key = `wardrobe/${uid}/retail-${Date.now()}.${ext}`;
            await s3.send(new PutObjectCommand({
              Bucket: bucket,
              Key: key,
              Body: Buffer.from(part.inlineData.data, 'base64'),
              ContentType: genMime,
            }));
            cleanImageUrl = `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
          }
          break;
        }
      }
    } catch (imgErr) {
      console.warn('Retail image generation failed, using original:', imgErr);
    }

    return res.json({ metadata, cleanImageUrl });
  } catch (err: any) {
    console.error('Image analysis error:', err);
    return res.status(500).json({ error: 'Image analysis failed.' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on port ${port}`);
  });
}

startServer();
