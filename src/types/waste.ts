export type WasteCategory =
  | 'Wet / Biodegradable'
  | 'Dry / Recyclable'
  | 'Hazardous / E-Waste'
  | 'General / Non-Recyclable';

export type BinColor = 'Green' | 'Blue' | 'Red' | 'Black';

export type ScanSource = 'upload' | 'camera' | 'sample' | 'seed';

export interface DetectedWasteItem {
  item_name: string;
  material: string;
  category: WasteCategory;
  bin_color: BinColor;
  confidence: number;
  is_contaminated: boolean;
  contamination_warning: string;
  disposal_steps: string[];
  estimated_co2_saved_grams: number;
}

export interface ScanLogRecord extends DetectedWasteItem {
  id: string;
  ownerId: string;
  was_overridden: boolean;
  is_demo: boolean;
  source: ScanSource;
  scannedAtIso: string;
}

export interface SmartBinState {
  bin_color: BinColor;
  category: WasteCategory;
  fill_level: number; // 0 to 100
  item_count: number;
  last_emptied_at: string;
}

export interface SampleTestImage {
  id: string;
  label: string;
  subtitle: string;
  imageUrl: string;
  expectedBin: BinColor;
}

export const BIN_ORDER: BinColor[] = ['Green', 'Blue', 'Red', 'Black'];

export const CATEGORY_TO_BIN: Record<WasteCategory, BinColor> = {
  'Wet / Biodegradable': 'Green',
  'Dry / Recyclable': 'Blue',
  'Hazardous / E-Waste': 'Red',
  'General / Non-Recyclable': 'Black',
};

export const BIN_TO_CATEGORY: Record<BinColor, WasteCategory> = {
  Green: 'Wet / Biodegradable',
  Blue: 'Dry / Recyclable',
  Red: 'Hazardous / E-Waste',
  Black: 'General / Non-Recyclable',
};

export const BIN_META: Record<
  BinColor,
  {
    name: string;
    shortLabel: string;
    category: WasteCategory;
    hex: string;
    softBg: string;
    softBorder: string;
    textColor: string;
    badgeBg: string;
    badgeText: string;
    barBg: string;
    description: string;
  }
> = {
  Green: {
    name: 'Green Bin',
    shortLabel: 'Wet / Organic',
    category: 'Wet / Biodegradable',
    hex: '#16A34A',
    softBg: 'bg-emerald-50/80',
    softBorder: 'border-emerald-200',
    textColor: 'text-emerald-800',
    badgeBg: 'bg-emerald-600',
    badgeText: 'text-white',
    barBg: 'bg-emerald-500',
    description: 'Compostable kitchen scraps, peels, coffee grounds, and yard trimmings.',
  },
  Blue: {
    name: 'Blue Bin',
    shortLabel: 'Dry / Recyclable',
    category: 'Dry / Recyclable',
    hex: '#2563EB',
    softBg: 'bg-blue-50/80',
    softBorder: 'border-blue-200',
    textColor: 'text-blue-800',
    badgeBg: 'bg-blue-600',
    badgeText: 'text-white',
    barBg: 'bg-blue-500',
    description: 'Clean, dry plastics (PET/HDPE), aluminum cans, glass bottles, and paperboard.',
  },
  Red: {
    name: 'Red Bin',
    shortLabel: 'Hazardous / E-Waste',
    category: 'Hazardous / E-Waste',
    hex: '#DC2626',
    softBg: 'bg-red-50/80',
    softBorder: 'border-red-200',
    textColor: 'text-red-800',
    badgeBg: 'bg-red-600',
    badgeText: 'text-white',
    barBg: 'bg-red-500',
    description: 'Batteries, small electronics, light bulbs, chemicals, and toxic materials.',
  },
  Black: {
    name: 'Black Bin',
    shortLabel: 'General Waste',
    category: 'General / Non-Recyclable',
    hex: '#1E293B',
    softBg: 'bg-slate-100',
    softBorder: 'border-slate-300',
    textColor: 'text-slate-800',
    badgeBg: 'bg-slate-900',
    badgeText: 'text-white',
    barBg: 'bg-slate-800',
    description: 'Greasy cardboard, soiled tissues, multi-layer wrappers, and landfill items.',
  },
};

export const SAMPLE_TEST_IMAGES: SampleTestImage[] = [
  {
    id: 'sample_plastic_bottle',
    label: 'PET Plastic Bottle',
    subtitle: 'Clean Recyclable',
    imageUrl: '/src/assets/images/sample_plastic_bottle_1795976254312.jpg',
    expectedBin: 'Blue',
  },
  {
    id: 'sample_food_scraps',
    label: 'Kitchen Food Scraps',
    subtitle: 'Compostable Wet Waste',
    imageUrl: '/src/assets/images/sample_food_scraps_1795976254950.jpg',
    expectedBin: 'Green',
  },
  {
    id: 'sample_old_battery',
    label: 'Used Batteries',
    subtitle: 'Hazardous E-Waste',
    imageUrl: '/src/assets/images/sample_old_battery_1795976255302.jpg',
    expectedBin: 'Red',
  },
  {
    id: 'sample_greasy_pizza_box',
    label: 'Greasy Pizza Box',
    subtitle: 'Contamination Edge Case',
    imageUrl: '/src/assets/images/sample_greasy_pizza_box_1795976257058.jpg',
    expectedBin: 'Black',
  },
  {
    id: 'sample_mixed_items',
    label: 'Soda Can & Peel',
    subtitle: 'Multi-Item Detection',
    imageUrl: '/src/assets/images/sample_mixed_items_1795976257134.jpg',
    expectedBin: 'Blue',
  },
];

export function createInitialEmptyBins(): Record<BinColor, SmartBinState> {
  return {
    Green: {
      bin_color: 'Green',
      category: 'Wet / Biodegradable',
      fill_level: 0,
      item_count: 0,
      last_emptied_at: '',
    },
    Blue: {
      bin_color: 'Blue',
      category: 'Dry / Recyclable',
      fill_level: 0,
      item_count: 0,
      last_emptied_at: '',
    },
    Red: {
      bin_color: 'Red',
      category: 'Hazardous / E-Waste',
      fill_level: 0,
      item_count: 0,
      last_emptied_at: '',
    },
    Black: {
      bin_color: 'Black',
      category: 'General / Non-Recyclable',
      fill_level: 0,
      item_count: 0,
      last_emptied_at: '',
    },
  };
}

export function createSeedData(ownerId: string): {
  scans: ScanLogRecord[];
  bins: Record<BinColor, SmartBinState>;
} {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  const scans: ScanLogRecord[] = [
    {
      id: 'seed_scan_01',
      ownerId,
      item_name: 'PET Plastic Water Bottle (500ml)',
      material: 'PET Plastic',
      category: 'Dry / Recyclable',
      bin_color: 'Blue',
      confidence: 96,
      is_contaminated: false,
      contamination_warning: '',
      disposal_steps: [
        'Empty remaining water and give a quick rinse.',
        'Flatten the bottle and reattach cap before placing in the Blue Bin.',
      ],
      estimated_co2_saved_grams: 48,
      was_overridden: false,
      is_demo: true,
      source: 'seed',
      scannedAtIso: hoursAgo(52),
    },
    {
      id: 'seed_scan_02',
      ownerId,
      item_name: 'Banana Peel & Coffee Grounds',
      material: 'Organic Matter',
      category: 'Wet / Biodegradable',
      bin_color: 'Green',
      confidence: 94,
      is_contaminated: false,
      contamination_warning: '',
      disposal_steps: [
        'Remove any plastic produce stickers from the peel.',
        'Drop directly into the Green Bin or compost liner.',
      ],
      estimated_co2_saved_grams: 65,
      was_overridden: false,
      is_demo: true,
      source: 'seed',
      scannedAtIso: hoursAgo(44),
    },
    {
      id: 'seed_scan_03',
      ownerId,
      item_name: 'Greasy Corrugated Pizza Box',
      material: 'Soiled Cardboard',
      category: 'General / Non-Recyclable',
      bin_color: 'Black',
      confidence: 89,
      is_contaminated: true,
      contamination_warning:
        'Heavy oil and cheese grease soak into cardboard fibers, ruining paper mill recycling batches.',
      disposal_steps: [
        'Tear off any clean, oil-free top lid to recycle separately if possible.',
        'Dispose of the grease-stained bottom tray in the Black Bin.',
      ],
      estimated_co2_saved_grams: 12,
      was_overridden: false,
      is_demo: true,
      source: 'seed',
      scannedAtIso: hoursAgo(30),
    },
    {
      id: 'seed_scan_04',
      ownerId,
      item_name: 'Corroded AA Alkaline & Li-Ion Batteries',
      material: 'Heavy Metals / Lithium-Ion',
      category: 'Hazardous / E-Waste',
      bin_color: 'Red',
      confidence: 98,
      is_contaminated: false,
      contamination_warning: '',
      disposal_steps: [
        'Tape the terminals of lithium-ion cells to prevent short circuits.',
        'Deposit in the Red Hazardous / E-Waste Bin for certified recovery.',
      ],
      estimated_co2_saved_grams: 240,
      was_overridden: false,
      is_demo: true,
      source: 'seed',
      scannedAtIso: hoursAgo(22),
    },
    {
      id: 'seed_scan_05',
      ownerId,
      item_name: 'Crushed Aluminum Beverage Can',
      material: 'Aluminum',
      category: 'Dry / Recyclable',
      bin_color: 'Blue',
      confidence: 97,
      is_contaminated: false,
      contamination_warning: '',
      disposal_steps: [
        'Drain and rinse out sticky soda residue.',
        'Place dry can into the Blue Recyclable Bin.',
      ],
      estimated_co2_saved_grams: 135,
      was_overridden: false,
      is_demo: true,
      source: 'seed',
      scannedAtIso: hoursAgo(11),
    },
    {
      id: 'seed_scan_06',
      ownerId,
      item_name: 'Vegetable Peels & Eggshells',
      material: 'Organic Kitchen Waste',
      category: 'Wet / Biodegradable',
      bin_color: 'Green',
      confidence: 92,
      is_contaminated: false,
      contamination_warning: '',
      disposal_steps: [
        'Drain excess kitchen sink liquid before disposal.',
        'Transfer into the Green Bin for aerobic composting.',
      ],
      estimated_co2_saved_grams: 54,
      was_overridden: false,
      is_demo: true,
      source: 'seed',
      scannedAtIso: hoursAgo(3),
    },
  ];

  // Calculate initial virtual bin fill levels matching seeded items (each item = 10%)
  // Plus give Blue Bin a realistic working level so users can easily test reaching 80% alerts
  const bins = createInitialEmptyBins();
  for (const scan of scans) {
    const b = bins[scan.bin_color];
    b.item_count += 1;
    b.fill_level = Math.min(100, b.fill_level + 10);
  }

  return { scans, bins };
}

export function formatCo2(grams: number): string {
  if (grams >= 1000) {
    return `${(grams / 1000).toFixed(2)} kg`;
  }
  return `${Math.round(grams)} g`;
}

export function getBinStatus(fillLevel: number): {
  label: 'Normal' | 'Filling Up' | 'Full – Needs Emptying';
  tone: 'normal' | 'warning' | 'critical';
} {
  if (fillLevel >= 80) {
    return { label: 'Full – Needs Emptying', tone: 'critical' };
  }
  if (fillLevel >= 50) {
    return { label: 'Filling Up', tone: 'warning' };
  }
  return { label: 'Normal', tone: 'normal' };
}
