import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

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

const VALID_BIN_COLORS = ['Green', 'Blue', 'Red', 'Black'] as const;

const CATEGORY_TO_BIN: Record<string, (typeof VALID_BIN_COLORS)[number]> = {
  'Wet / Biodegradable': 'Green',
  'Dry / Recyclable': 'Blue',
  'Hazardous / E-Waste': 'Red',
  'General / Non-Recyclable': 'Black',
};

const BIN_TO_CATEGORY: Record<string, (typeof VALID_CATEGORIES)[number]> = {
  Green: 'Wet / Biodegradable',
  Blue: 'Dry / Recyclable',
  Red: 'Hazardous / E-Waste',
  Black: 'General / Non-Recyclable',
};

interface RawAnalyzedItem {
  item_name?: unknown;
  material?: unknown;
  category?: unknown;
  bin_color?: unknown;
  confidence?: unknown;
  is_contaminated?: unknown;
  contamination_warning?: unknown;
  disposal_steps?: unknown;
  estimated_co2_saved_grams?: unknown;
}

interface CleanAnalyzedItem {
  item_name: string;
  material: string;
  category: (typeof VALID_CATEGORIES)[number];
  bin_color: (typeof VALID_BIN_COLORS)[number];
  confidence: number;
  is_contaminated: boolean;
  contamination_warning: string;
  disposal_steps: string[];
  estimated_co2_saved_grams: number;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeAnalyzedItem(raw: RawAnalyzedItem): CleanAnalyzedItem {
  const rawCategory = typeof raw.category === 'string' ? raw.category.trim() : '';
  const rawBinColor = typeof raw.bin_color === 'string' ? raw.bin_color.trim() : '';

  let category: (typeof VALID_CATEGORIES)[number] = 'General / Non-Recyclable';
  if ((VALID_CATEGORIES as readonly string[]).includes(rawCategory)) {
    category = rawCategory as (typeof VALID_CATEGORIES)[number];
  } else if (rawBinColor && BIN_TO_CATEGORY[rawBinColor]) {
    category = BIN_TO_CATEGORY[rawBinColor];
  }

  const bin_color = CATEGORY_TO_BIN[category] ?? 'Black';

  const confidenceNum = Number(raw.confidence);
  const confidence = Number.isFinite(confidenceNum)
    ? Math.max(0, Math.min(100, Math.round(confidenceNum)))
    : 60;

  const is_contaminated = Boolean(raw.is_contaminated);
  const contamination_warning =
    is_contaminated && typeof raw.contamination_warning === 'string'
      ? raw.contamination_warning.trim().slice(0, 500)
      : '';

  const stepsRaw = Array.isArray(raw.disposal_steps) ? raw.disposal_steps : [];
  const disposal_steps = stepsRaw
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .slice(0, 2)
    .map((s) => s.trim().slice(0, 220));

  while (disposal_steps.length < 2) {
    disposal_steps.push(
      disposal_steps.length === 0
        ? 'Empty any leftover contents or residue.'
        : `Place carefully into the ${bin_color} bin.`
    );
  }

  const co2Num = Number(raw.estimated_co2_saved_grams);
  const estimated_co2_saved_grams = Number.isFinite(co2Num)
    ? Math.max(0, Math.min(50000, Math.round(co2Num)))
    : 25;

  const item_name =
    typeof raw.item_name === 'string' && raw.item_name.trim().length > 0
      ? raw.item_name.trim().slice(0, 140)
      : 'Unidentified Waste Item';

  const material =
    typeof raw.material === 'string' && raw.material.trim().length > 0
      ? raw.material.trim().slice(0, 100)
      : 'Mixed Material';

  return {
    item_name,
    material,
    category,
    bin_color,
    confidence,
    is_contaminated,
    contamination_warning,
    disposal_steps,
    estimated_co2_saved_grams,
  };
}

const WASTE_ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      description: 'List of all distinct waste items detected in the image.',
      items: {
        type: Type.OBJECT,
        properties: {
          item_name: {
            type: Type.STRING,
            description: 'Specific descriptive name of the item (e.g., "PET Plastic Water Bottle", "Greasy Corrugated Pizza Box").',
          },
          material: {
            type: Type.STRING,
            description: 'Primary material type (e.g., "PET Plastic", "Organic", "Soiled Cardboard", "Lithium-ion Battery", "Aluminum").',
          },
          category: {
            type: Type.STRING,
            enum: [
              'Wet / Biodegradable',
              'Dry / Recyclable',
              'Hazardous / E-Waste',
              'General / Non-Recyclable',
            ],
            description: 'Exact municipal waste segregation category.',
          },
          bin_color: {
            type: Type.STRING,
            enum: ['Green', 'Blue', 'Red', 'Black'],
            description:
              'Green for Wet / Biodegradable, Blue for Dry / Recyclable, Red for Hazardous / E-Waste, Black for General / Non-Recyclable.',
          },
          confidence: {
            type: Type.NUMBER,
            description: 'Classification confidence score from 0 to 100.',
          },
          is_contaminated: {
            type: Type.BOOLEAN,
            description:
              'True if grease, food residue, liquid, or material fusion prevents normal recycling (e.g., greasy pizza box, soiled tissue, half-full bottle).',
          },
          contamination_warning: {
            type: Type.STRING,
            description:
              'Clear explanation of why contamination prevents standard recycling, or empty string if not contaminated.',
          },
          disposal_steps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Exactly 2 short, practical preparation steps before disposing of the item.',
          },
          estimated_co2_saved_grams: {
            type: Type.NUMBER,
            description:
              'Estimated CO2 equivalent emissions saved in grams by properly segregating this item instead of landfilling.',
          },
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

const SYSTEM_INSTRUCTION = `You are EcoSort AI, a municipal waste management and material recovery vision specialist.
Inspect the provided photograph and detect EVERY distinct disposable or waste item visible (multi-item detection).
Group small clusters of identical organic scraps (e.g., mixed vegetable peels and coffee grounds on a board) as one cohesive organic item or clearly distinct items where appropriate, and separate distinct items (e.g., an aluminum can next to a banana peel MUST be returned as separate items in the array).

Apply strict real-world recycling rules:
1. Green Bin = "Wet / Biodegradable": food scraps, fruit peels, coffee grounds, yard trimmings, compostable organics.
2. Blue Bin = "Dry / Recyclable": clean, dry PET/HDPE plastics, aluminum/steel cans, clean cardboard, clean office paper, intact glass jars/bottles.
3. Red Bin = "Hazardous / E-Waste": batteries (AA, AAA, lithium-ion, button cells), electronics, light bulbs, paint, chemicals, medical sharps.
4. Black Bin = "General / Non-Recyclable": heavily food-soiled or grease-soaked paper/cardboard (like greasy pizza boxes — unless torn cleanly; flag the greasy portion as General/Non-Recyclable or Compostable with is_contaminated: true), soiled tissues, multi-layer chip bags, broken ceramics/drinking glass, Styrofoam.

Contamination Detection Rules:
- Set is_contaminated = true whenever grease, melted cheese, oil stains, heavy food residue, or leftover liquid compromises recyclability (for example, a greasy cardboard pizza box, soiled paper napkin, or half-full beverage container).
- When is_contaminated = true, write a concise, actionable contamination_warning explaining why it cannot go into normal Blue recycling (e.g., "Grease and cheese residue bind to cardboard fibers and spoil paper pulping batches.").
- When is_contaminated = false, set contamination_warning to "".

Always provide realistic confidence (0-100; lower below 70 if blurry, occluded, or ambiguous), 2 crisp practical disposal_steps, and realistic estimated_co2_saved_grams (e.g., 15-80g for plastics/paper, 90-180g for aluminum cans, 30-90g for composted organics avoiding methane, 120-350g for properly recovered batteries/e-waste, 0-15g for general non-recyclable items).
If no recognizable waste items appear in the image, return an empty items array.`;

async function callGeminiWithRetry(
  ai: GoogleGenAI,
  imageBase64: string,
  mimeType: string
): Promise<string> {
  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            {
              text: 'Identify and classify all waste items visible in this image for smart bin segregation. Return strict JSON matching the schema.',
            },
          ],
        },
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: WASTE_ANALYSIS_SCHEMA,
        },
      });

      return (response.text ?? '{"items":[]}').trim();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('500') ||
        msg.includes('DEADLINE_EXCEEDED');

      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }

      const delayMs = 600 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'EcoSort AI' });
  });

  app.post('/api/analyze', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };

      if (typeof imageBase64 !== 'string' || imageBase64.trim().length < 32) {
        res.status(400).json({ error: 'Please provide a valid image to analyze.' });
        return;
      }

      if (imageBase64.length > 14_000_000) {
        res.status(413).json({ error: 'Image is too large. Please upload an image under 10 MB.' });
        return;
      }

      const normalizedMime =
        typeof mimeType === 'string' && ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())
          ? mimeType.toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : mimeType.toLowerCase()
          : 'image/jpeg';

      // Strip optional data URL prefix if client sent one
      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();

      const ai = getGenAIClient();
      const rawJsonText = await callGeminiWithRetry(ai, cleanBase64, normalizedMime);

      let parsed: { items?: RawAnalyzedItem[] };
      try {
        parsed = JSON.parse(rawJsonText) as { items?: RawAnalyzedItem[] };
      } catch {
        res.status(502).json({
          error: 'Vision model returned an unreadable response. Please retry scanning the image.',
        });
        return;
      }

      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
      const items = rawItems.slice(0, 12).map(sanitizeAnalyzedItem);

      res.json({ items });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[/api/analyze] Error:', message);

      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error:
            'Gemini API authentication failed. Please check the API key configured in Settings > Secrets.',
        });
        return;
      }

      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error:
            'Gemini API rate limit or quota reached. Please wait a moment and try again.',
        });
        return;
      }

      if (message.includes('GEMINI_API_KEY is not configured')) {
        res.status(503).json({
          error: 'Gemini API key is not configured in the server environment.',
        });
        return;
      }

      res.status(500).json({
        error: 'Failed to analyze image with Gemini Vision. Please check the image and try again.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EcoSort AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
