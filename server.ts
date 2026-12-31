import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { PrismaClient } from '@prisma/client';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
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
app.get('/api/ical-proxy', async (req, res) => {
  const url = req.query.url as string;
  if (!url) return res.status(400).json({ error: 'url query param is required' });

  try {
    const icsRes = await fetch(url, { headers: { 'User-Agent': 'Jeeves/1.0' } });
    if (!icsRes.ok) return res.status(502).json({ error: `Upstream fetch failed: ${icsRes.status}` });
    const text = await icsRes.text();
    const events = parseIcs(text);
    return res.json(events);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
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

// Shared server-side GenAI client — uses Gemini API key
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// API endpoint for Virtual Outfit Try-On with Nano Banana
app.post('/api/stylist/preview-outfit', async (req, res) => {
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

    // Strip data URL prefix if included
    const cleanBase64 = userPhotoBase64.replace(/^data:image\/[a-z]+;base64,/, '');

    const promptText = `You are a world-class luxury fashion photographer and virtual tailor.
Take the person in the provided input photo and generate a stunning, photorealistic fashion editorial portrait of them naturally wearing this exact curated outfit ensemble:

Outfit Title: ${outfitTitle || 'The Polished Look'}
Subtitle: ${outfitSubtitle || ''}
Occasion: ${meetingTitle || 'Executive Meeting'} (${formality || 'Smart'} dress code)

Complete Ensemble to dress the user in:
${itemsDescription}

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
        model: 'gemini-3.1-flash-lite-image',
        contents: { parts },
        config: { responseModalities: ['IMAGE', 'TEXT'] },
      });
    } catch (modelErr: any) {
      console.warn('Primary image model attempt error:', modelErr);
      response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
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
      error: err.message || 'Failed to generate outfit preview with Nano Banana.',
    });
  }
});

// Optional auth middleware — attaches uid if a valid token is present, otherwise continues
async function optionalAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ') && process.env.DATABASE_URL) {
    try {
      await verifyFirebaseToken(req, res, next);
    } catch {
      next();
    }
  } else {
    next();
  }
}

// API endpoint for Personal Shopper Agent with Google Search Grounding
app.post('/api/shopper/recommendations', optionalAuth, async (req, res) => {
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

    const meetingsSummary = meetings
      .slice(0, 7)
      .map((m: any) => `- "${m.title}" (${m.formality}, at ${m.location}) on ${m.startTime?.split('T')[0] || 'Upcoming'}`)
      .join('\n');

    const wardrobeSummary = wardrobe
      .map((i: any) => `- ${i.name} (${i.category}/${i.subcategory}, ${i.formality}, ${i.color}, warmth: ${i.warmth}/5, weather: ${i.weatherTags?.join(',') || 'none'})`)
      .join('\n');

    const gapsSummary = gaps
      .map((g: any) => `- [${g.severity.toUpperCase()}] ${g.title}: ${g.description}`)
      .join('\n');

    const promptText = `You are "Jeeves Personal Shopper", an elite London personal stylist and luxury wardrobe acquisitions advisor.
Your role is to analyze the client's upcoming calendar meetings, current wardrobe catalog, detected wardrobe gaps, and personal style preferences, then search the live web to recommend 3 to 5 real, commercially available clothing items to purchase.

Client's Upcoming London Meetings:
${meetingsSummary || 'General smart business commute & meetings'}

Existing Wardrobe Inventory (${wardrobe.length} items):
${wardrobeSummary || 'Basic wardrobe'}

Identified Wardrobe Gaps:
${gapsSummary || 'General capsule replenishment'}

Client Preferences:
- Style: ${preferences?.gender === 'men' ? 'Menswear — recommend only menswear brands, cuts, and silhouettes' : preferences?.gender === 'non_binary' ? 'Gender-neutral / unisex — recommend unisex or gender-neutral pieces' : 'Womenswear — recommend only womenswear brands, cuts, and silhouettes (e.g. Reiss, ME+EM, Cos, Arket, Jigsaw, Sezane, & Other Stories)'}${preferences?.ageGroup ? `\n- Age Group: ${{ child: 'Child / Teen', '20s_30s': '20s–30s', '40s_50s': '40s–50s', '60s_plus': '60s+' }[preferences.ageGroup as string] || preferences.ageGroup} — style suggestions should suit this life stage` : ''}${preferences?.dressSize ? `\n- Clothing Size: UK ${preferences.dressSize} — only recommend items available in this size` : ''}${preferences?.shoeSize ? `\n- Shoe Size: UK ${preferences.shoeSize} — only recommend footwear available in this size` : ''}
- Budget: ${preferences?.budgetPerItem === 'under_30' ? 'Under £30 per item — STRICTLY only recommend items under £30' : preferences?.budgetPerItem === '30_to_60' ? '£30–£60 per item — STRICTLY only recommend items in this price range' : preferences?.budgetPerItem === 'over_120' ? '£120+ per item — premium and luxury items welcome' : '£60–£120 per item — mid-market to premium'}${preferences?.skinTone ? `\n- Skin Tone: ${preferences.skinTone} — suggest colours and tones that complement this complexion` : ''}${preferences?.hairColor ? `\n- Hair Colour: ${preferences.hairColor} — consider colour harmony with outfit and hair` : ''}
- Warmth Lean: ${preferences?.warmthLean || 'balanced'}
- Commute Walking Priority: ${preferences?.commuteComfortPriority ? 'Favors comfortable transit footwear' : 'Standard'}
- Rain Tolerance: ${preferences?.rainToleranceThreshold ?? 30}% threshold
- Favorite Colors: ${preferences?.favoriteColors?.join(', ') || 'Navy, Charcoal, Neutral'}
- Disliked Materials: ${preferences?.dislikedMaterials?.join(', ') || 'None'}

${userQuery ? `Client Specific Shopping Request: "${userQuery}"` : 'Client Objective: Recommend items that resolve their highest priority wardrobe gaps and prepare them for their upcoming calendar commitments and London weather.'}

Search Grounding Instructions:
${preferences?.preferredShops?.length > 0 ? `PRIORITY RETAILERS (always search these first): ${preferences.preferredShops.join(', ')}\n` : ''}Use Google Search to find authentic, real garment models currently available from ${preferences?.preferredShops?.length > 0 ? `the client's preferred retailers (${preferences.preferredShops.join(', ')}) and other ` : ''}reputable UK/international fashion ${preferences?.gender === 'men' ? 'menswear ' : preferences?.gender === 'non_binary' ? 'gender-neutral ' : 'womenswear '}brands and retailers (such as ${preferences?.gender === 'men' ? "Reiss, COS, Uniqlo, Charles Tyrwhitt, Paul Smith, Oliver Spencer, Church's, Grenson, John Lewis, Selfridges, Mr Porter" : preferences?.gender === 'non_binary' ? "COS, Arket, Uniqlo, & Other Stories, Toteme, Weekday, John Lewis, ASOS" : "Reiss, ME+EM, Cos, Arket, Jigsaw, Sezane, & Other Stories, John Lewis, Selfridges, Whistles, Phase Eight, L.K.Bennett"}).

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
    try {
      response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: promptText,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
    } catch (primaryErr: any) {
      console.warn('Gemini search grounding attempt error, retrying without tools:', primaryErr);
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: promptText,
        });
      } catch (retryErr: any) {
        console.warn('Gemini fallback attempt failed:', retryErr);
        response = null;
      }
    }

    const responseText = response?.text || '';
    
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
          console.error('Failed secondary JSON array parse:', e);
        }
      }
    }

    // Ensure IDs, valid categories, and attach grounding if available
    if (Array.isArray(recommendations) && recommendations.length > 0) {
      recommendations = recommendations.map((item, idx) => {
        const matchingSource = webSources[idx] || webSources[0];
        const brandPlusTitle = `${item.brand || ''} ${item.title || ''}`.trim();
        const searchUrl = item.searchQueryUrl?.startsWith('http')
          ? item.searchQueryUrl
          : `https://www.google.com/search?q=${encodeURIComponent(brandPlusTitle + ' buy UK')}&tbm=shop`;

        return {
          id: item.id || `rec-${Date.now()}-${idx}`,
          title: item.title || 'Curated Essential',
          brand: item.brand || 'London Heritage',
          category: ['tops', 'bottoms', 'outerwear', 'footwear', 'accessories'].includes(item.category)
            ? item.category
            : 'outerwear',
          subcategory: item.subcategory || 'garment',
          formality: ['casual', 'smart_casual', 'business_casual', 'business_formal', 'formal'].includes(item.formality)
            ? item.formality
            : 'smart_casual',
          warmth: typeof item.warmth === 'number' ? Math.max(1, Math.min(5, item.warmth)) : 3,
          weatherTags: Array.isArray(item.weatherTags) && item.weatherTags.length > 0
            ? item.weatherTags
            : ['all_weather'],
          color: item.color || 'Navy',
          colorHex: item.colorHex || '#1a2b4c',
          material: item.material || 'Premium Natural Fiber',
          priceEstimate: item.priceEstimate || '£180',
          retailer: item.retailer || 'UK Flagship',
          reason: item.reason || 'Curated specifically to satisfy your upcoming schedule and wardrobe balance.',
          searchQueryUrl: searchUrl,
          sourceUrl: matchingSource?.url || searchUrl,
          sourceTitle: matchingSource?.title || `${item.brand || 'Retailer'} Official`,
          meetingFit: item.meetingFit || meetings[0]?.title || 'Upcoming business meetings',
        };
      });
    } else {
      const isMen = preferences?.gender === 'men';
      const isNonBinary = preferences?.gender === 'non_binary';
      // Curated fail-safe recommendations, gender-aware
      recommendations = isMen ? [
        {
          id: 'rec-fallback-1',
          title: 'Bonded Cotton Waterproof Trench Coat',
          brand: 'Mackintosh',
          category: 'outerwear',
          subcategory: 'trench coat',
          formality: 'business_casual',
          warmth: 3,
          weatherTags: ['rain_friendly', 'all_weather'],
          color: 'Navy',
          colorHex: '#0f172a',
          material: '100% Waterproof Bonded Cotton',
          priceEstimate: '£695',
          retailer: 'Mackintosh Mayfair',
          reason: 'Defends suits and knitwear against London rainfall without compromising clean executive tailoring on commutes.',
          searchQueryUrl: 'https://www.google.com/search?q=Mackintosh+Bonded+Cotton+Waterproof+Trench+Coat+mens&tbm=shop',
          sourceUrl: 'https://mackintosh.com',
          sourceTitle: 'Mackintosh Official',
          meetingFit: meetings[0]?.title || 'Executive Client Review',
        },
        {
          id: 'rec-fallback-2',
          title: 'Goodyear Welted Waterproof Chelsea Boots',
          brand: 'Loake 1880',
          category: 'footwear',
          subcategory: 'chelsea boots',
          formality: 'smart_casual',
          warmth: 3,
          weatherTags: ['rain_friendly', 'all_weather'],
          color: 'Dark Brown',
          colorHex: '#3b2219',
          material: 'Waxed Calf Leather & Dainite Rubber',
          priceEstimate: '£260',
          retailer: 'Loake Jermyn Street',
          reason: 'Dainite studded rubber soles provide slip-free traction on wet Tube platforms while keeping a sleek boardroom silhouette.',
          searchQueryUrl: 'https://www.google.com/search?q=Loake+1880+Chelsea+Boot+Dainite+mens&tbm=shop',
          sourceUrl: 'https://www.loake.com',
          sourceTitle: 'Loake Shoemakers',
          meetingFit: 'Daily London Commute',
        },
        {
          id: 'rec-fallback-3',
          title: 'Fine Gauge Merino Wool Rollneck',
          brand: 'John Smedley',
          category: 'tops',
          subcategory: 'knitwear',
          formality: 'business_casual',
          warmth: 3,
          weatherTags: ['breathable', 'all_weather'],
          color: 'Charcoal',
          colorHex: '#374151',
          material: '100% Extra Fine Merino Wool',
          priceEstimate: '£215',
          retailer: 'John Smedley',
          reason: 'Ultra-refined 30-gauge knit that layers cleanly under a suit jacket for temperature-regulated Tube and office transit.',
          searchQueryUrl: 'https://www.google.com/search?q=John+Smedley+Merino+Rollneck+mens&tbm=shop',
          sourceUrl: 'https://www.johnsmedley.com',
          sourceTitle: 'John Smedley London',
          meetingFit: 'Smart Casual strategy sessions',
        },
      ] : [
        {
          id: 'rec-fallback-1',
          title: isNonBinary ? 'Relaxed Wool Blazer' : 'Tailored Wool Blazer',
          brand: 'COS',
          category: 'outerwear',
          subcategory: 'blazer',
          formality: 'business_casual',
          warmth: 3,
          weatherTags: ['all_weather'],
          color: 'Navy',
          colorHex: '#1e3a5f',
          material: 'Wool Blend',
          priceEstimate: '£195',
          retailer: 'COS',
          reason: 'A clean, well-cut blazer that elevates any outfit for London meetings while remaining comfortable for a Tube commute.',
          searchQueryUrl: `https://www.google.com/search?q=COS+tailored+wool+blazer+${isNonBinary ? 'unisex' : 'women'}&tbm=shop`,
          sourceUrl: 'https://www.cos.com',
          sourceTitle: 'COS Official',
          meetingFit: meetings[0]?.title || 'Business meetings',
        },
        {
          id: 'rec-fallback-2',
          title: 'Waterproof Leather Chelsea Boots',
          brand: 'Reiss',
          category: 'footwear',
          subcategory: 'chelsea boots',
          formality: 'smart_casual',
          warmth: 3,
          weatherTags: ['rain_friendly', 'all_weather'],
          color: 'Black',
          colorHex: '#1a1a1a',
          material: 'Leather with Rubber Sole',
          priceEstimate: '£225',
          retailer: 'Reiss',
          reason: 'Sleek ankle boots that handle wet London pavements and tube platforms while pairing with tailored trousers or midi skirts.',
          searchQueryUrl: `https://www.google.com/search?q=Reiss+leather+chelsea+boots+${isNonBinary ? '' : 'women'}&tbm=shop`,
          sourceUrl: 'https://www.reiss.com',
          sourceTitle: 'Reiss Official',
          meetingFit: 'Daily London Commute',
        },
        {
          id: 'rec-fallback-3',
          title: 'Fine Merino Wool Crewneck',
          brand: 'ME+EM',
          category: 'tops',
          subcategory: 'knitwear',
          formality: 'smart_casual',
          warmth: 3,
          weatherTags: ['breathable', 'all_weather'],
          color: 'Camel',
          colorHex: '#c8956c',
          material: '100% Fine Merino Wool',
          priceEstimate: '£165',
          retailer: 'ME+EM',
          reason: 'Luxuriously soft merino knit that layers under a blazer or coat for temperature-managed office and transit comfort.',
          searchQueryUrl: 'https://www.google.com/search?q=ME+EM+merino+wool+crewneck+women&tbm=shop',
          sourceUrl: 'https://www.meandem.com',
          sourceTitle: 'ME+EM Official',
          meetingFit: 'Smart Casual meetings',
        },
      ];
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
      error: err.message || 'Failed to generate shopping recommendations.',
    });
  }
});


// ── Wardrobe Image Analysis ────────────────────────────────────────────────────
// Registered outside the DATABASE_URL block — works with or without a DB.
// 1. Fetches the already-uploaded S3 image
// 2. Calls Gemini Vision to extract structured wardrobe metadata
// 3. Calls Gemini image generation to produce a clean retail-style photo
// 4. Uploads the generated image to S3 and returns both
app.post('/api/wardrobe/analyze-image', verifyFirebaseToken, async (req, res) => {
  try {
    const { imageUrl, gender } = req.body;
    if (!imageUrl) return res.status(400).json({ error: 'imageUrl required' });
    const genderContext = gender === 'men' ? 'menswear' : gender === 'non_binary' ? 'gender-neutral/unisex' : 'womenswear';

    // Fetch uploaded image as base64 for Gemini inline data
    const imgRes = await fetch(imageUrl);
    if (!imgRes.ok) return res.status(502).json({ error: 'Could not fetch image for analysis' });
    const buffer = Buffer.from(await imgRes.arrayBuffer());
    const base64 = buffer.toString('base64');
    const mimeType = imgRes.headers.get('content-type') || 'image/jpeg';

    // ── 1. Metadata extraction ───────────────────────────────────────────────
    const metadataRes = await ai.models.generateContent({
      model: 'gemini-2.0-flash',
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
        model: 'gemini-3.1-flash-lite-image',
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
    return res.status(500).json({ error: err.message || 'Analysis failed' });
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
