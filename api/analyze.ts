import type { Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const VALID_CATEGORIES = [
  'Wet / Biodegradable',
  'Dry / Recyclable',
  'Hazardous / E-Waste',
  'General / Non-Recyclable',
] as const;

const CATEGORY_TO_BIN: Record<string, 'Green' | 'Blue' | 'Red' | 'Black'> = {
  'Wet / Biodegradable': 'Green',
  'Dry / Recyclable': 'Blue',
  'Hazardous / E-Waste': 'Red',
  'General / Non-Recyclable': 'Black',
};

const WASTE_ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          item_name: { type: Type.STRING },
          material: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: [...VALID_CATEGORIES],
          },
          bin_color: {
            type: Type.STRING,
            enum: ['Green', 'Blue', 'Red', 'Black'],
          },
          confidence: { type: Type.NUMBER },
          is_contaminated: { type: Type.BOOLEAN },
          contamination_warning: { type: Type.STRING },
          disposal_steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          estimated_co2_saved_grams: { type: Type.NUMBER },
        },
        required: [
          'item_name',
          'material',
          'category',
          'bin_color',
          'confidence',
          'is_contaminated',
          'contamination_warning',
          'disposal_steps',
          'estimated_co2_saved_grams',
        ],
      },
    },
  },
  required: ['items'],
};

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({ error: 'GEMINI_API_KEY is not configured on Vercel.' });
    }

    const { imageBase64, mimeType } = req.body as {
      imageBase64?: unknown;
      mimeType?: unknown;
    };

    if (typeof imageBase64 !== 'string' || imageBase64.trim().length < 32) {
      return res.status(400).json({ error: 'Please provide a valid image to analyze.' });
    }

    const normalizedMime =
      typeof mimeType === 'string' && ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())
        ? mimeType.toLowerCase() === 'image/jpg'
          ? 'image/jpeg'
          : mimeType.toLowerCase()
        : 'image/jpeg';

    const cleanBase64 = imageBase64
      .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
      .trim();

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          { inlineData: { mimeType: normalizedMime, data: cleanBase64 } },
          {
            text: 'Identify and classify all waste items visible in this image for smart bin segregation. Return strict JSON matching the schema.',
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: WASTE_ANALYSIS_SCHEMA,
      },
    });

    const parsed = JSON.parse((response.text ?? '{"items":[]}').trim());
    const items = (Array.isArray(parsed.items) ? parsed.items : []).map((raw: any) => {
      const category = VALID_CATEGORIES.includes(raw.category)
        ? raw.category
        : 'General / Non-Recyclable';
      return {
        item_name: String(raw.item_name || 'Unidentified Waste Item').slice(0, 140),
        material: String(raw.material || 'Mixed Material').slice(0, 100),
        category,
        bin_color: CATEGORY_TO_BIN[category] ?? 'Black',
        confidence: Math.max(0, Math.min(100, Math.round(Number(raw.confidence) || 60))),
        is_contaminated: Boolean(raw.is_contaminated),
        contamination_warning: raw.is_contaminated
          ? String(raw.contamination_warning || '').slice(0, 500)
          : '',
        disposal_steps: Array.isArray(raw.disposal_steps)
          ? raw.disposal_steps.slice(0, 2)
          : ['Empty any residue.', `Place into the ${CATEGORY_TO_BIN[category]} bin.`],
        estimated_co2_saved_grams: Math.max(
          0,
          Math.min(50000, Math.round(Number(raw.estimated_co2_saved_grams) || 25))
        ),
      };
    });

    return res.status(200).json({ items });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[/api/analyze] Error:', message);
    return res.status(500).json({ error: message });
  }
}