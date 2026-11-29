import { Check, ShieldAlert, X } from 'lucide-react';
import { BIN_META, BIN_ORDER, type BinColor } from '../types/waste';

interface BinGuideSpec {
  binColor: BinColor;
  accepted: string[];
  prepTip: string;
  avoid: string[];
}

const BIN_GUIDES: BinGuideSpec[] = [
  {
    binColor: 'Green',
    accepted: [
      'Fruit & vegetable peels, cores, and trimmings',
      'Coffee grounds, loose tea leaves, and paper filters',
      'Cooked leftovers, bread, pasta, and eggshells',
      'Garden clippings, dry leaves, and small twigs',
    ],
    prepTip: 'Drain excess soup or oils and remove plastic produce stickers before composting.',
    avoid: ['Plastic bags or "oxo-degradable" films', 'Foil wrappers & condiment sachets', 'Pet waste or cat litter'],
  },
  {
    binColor: 'Blue',
    accepted: [
      'Empty PET (#1) & HDPE (#2) plastic bottles and jugs',
      'Aluminum beverage cans and tin food cans',
      'Clean corrugated cardboard, office paper, and cartons',
      'Intact clear or colored glass bottles and jars',
    ],
    prepTip: 'Empty, give a quick rinse, shake dry, and flatten cardboard boxes to save bin volume.',
    avoid: ['Greasy pizza boxes or soiled paper', 'Half-full bottles with liquids', 'Plastic film, bubble wrap, or Styrofoam'],
  },
  {
    binColor: 'Red',
    accepted: [
      'Alkaline, lithium-ion, NiMH, and button-cell batteries',
      'Old smartphones, cables, chargers, and small appliances',
      'CFL / fluorescent tubes and LED bulbs',
      'Paints, solvents, automotive oils, and household chemicals',
    ],
    prepTip: 'Tape exposed terminals on lithium batteries with clear tape to eliminate fire risk.',
    avoid: ['Tossing batteries in Blue or Black bins', 'Crushing or puncturing swollen cells', 'Mixing liquid chemicals together'],
  },
  {
    binColor: 'Black',
    accepted: [
      'Heavily grease-stained cardboard & soiled paper plates',
      'Used facial tissues, paper towels, and wet wipes',
      'Multi-layer metallized chip bags and candy wrappers',
      'Broken ceramics, Pyrex, mirrors, and drinking glasses',
    ],
    prepTip: 'Wrap sharp broken ceramic or glass shards securely in newspaper before bagging.',
    avoid: ['Clean recyclables that belong in Blue', 'Food waste that creates landfill methane', 'Batteries or electronics'],
  },
];

const WISH_CYCLING_MISTAKES = [
  {
    item: 'Greasy Delivery Pizza Boxes',
    mistake: 'Tossing oil-soaked cardboard into the Blue Recyclable Bin.',
    whyItFails:
      'Paper mills mix cardboard with water to create pulp. Oil and melted cheese float to the top and cannot separate from cellulose fibers, ruining entire recycling batches.',
    correctRule:
      'Tear off any clean, grease-free lid for the Blue Bin and place the oily bottom in the Black Bin (or Green Bin if municipal composting accepts soiled cardboard).',
  },
  {
    item: 'Half-Full Beverage Bottles',
    mistake: 'Dropping plastic bottles with leftover soda or coffee straight into Blue.',
    whyItFails:
      'Remaining liquids spill across sorted paper and cardboard in the collection truck, turning clean paper stock into soggy landfill reject material.',
    correctRule:
      'Always empty liquids completely, give a quick rinse, and reattach the cap so small caps do not fall through sorting screens.',
  },
  {
    item: 'Broken Drinking Glass & Ceramics',
    mistake: 'Putting shattered wine glasses or coffee mugs with glass bottles.',
    whyItFails:
      'Drinking glasses, Pyrex, and ceramics are manufactured with different melting points and chemical additives than container glass, causing structural defects in recycled bottles.',
    correctRule:
      'Wrap shards carefully in thick paper and dispose of them in the Black General Waste Bin.',
  },
  {
    item: 'Loose Batteries & Disposable Vapes',
    mistake: 'Mixing dead AA cells or lithium-ion devices into household recycling.',
    whyItFails:
      'Compactor trucks and MRF shredders puncture lithium cells, causing thermal runaway fires in recycling facilities and leaking heavy metals into soil.',
    correctRule:
      'Collect all batteries and small electronics strictly in the Red Hazardous / E-Waste Bin.',
  },
  {
    item: 'Soiled Tissues, Napkins & Coffee Cups',
    mistake: 'Recycling used napkins or plastic-lined disposable coffee cups.',
    whyItFails:
      'Tissue paper fibers are already too short to re-pulp, and most takeaway paper cups have a fused polyethylene waterproof liner that jams pulping machinery.',
    correctRule:
      'Place used tissues and lined cups in the Black Bin, while separating clean cardboard sleeves into the Blue Bin.',
  },
  {
    item: 'Plastic Bags & Crinkly Chip Packets',
    mistake: 'Bagging recyclables inside plastic shopping bags.',
    whyItFails:
      'Soft plastic films tangle around spinning sorting shafts at Material Recovery Facilities, forcing operators to shut down entire lines for manual clearing.',
    correctRule:
      'Keep recyclables loose in the Blue Bin; dispose of multi-layer foil/plastic wrappers in the Black Bin.',
  },
];

export function SegregationGuideView() {
  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
          Segregation Guide
        </h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl">
          Quick reference for the four EcoSort AI bin streams and the real-world contamination rules
          behind our Vision classification engine.
        </p>
      </div>

      {/* 4 Bin Reference Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {BIN_GUIDES.map((guide) => {
          const meta = BIN_META[guide.binColor];
          return (
            <article
              key={guide.binColor}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-slate-900">{meta.name}</h2>
                  <p className="text-xs font-medium text-slate-500">{meta.category}</p>
                </div>
                <span
                  className={`px-3 py-1 rounded-md text-xs font-semibold shrink-0 whitespace-nowrap ${meta.badgeBg} ${meta.badgeText}`}
                >
                  {meta.shortLabel}
                </span>
              </div>

              <div className="space-y-4">
                {/* Accepted Items */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-700">Accepted Materials</h3>
                  <ul className="space-y-1.5">
                    {guide.accepted.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-sm text-slate-700">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Keep Out */}
                <div className="space-y-2 pt-3 border-t border-slate-100">
                  <h3 className="text-xs font-semibold text-slate-700">Do Not Place Here</h3>
                  <ul className="space-y-1.5">
                    {guide.avoid.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-xs text-slate-600">
                        <X className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Prep Tip */}
                <div className={`p-3.5 rounded-lg border text-xs leading-relaxed ${meta.softBg} ${meta.softBorder} ${meta.textColor}`}>
                  <span className="font-semibold">Preparation tip: </span>
                  {guide.prepTip}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Common Wish-Cycling Mistakes Section */}
      <section className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0 mt-0.5">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900">
              Common &ldquo;Wish-Cycling&rdquo; Mistakes
            </h2>
            <p className="text-sm text-slate-600 max-w-3xl">
              &ldquo;Wish-cycling&rdquo; means placing questionable or soiled items into recycling
              hoping they can be recovered. In practice, a single contaminated item can spoil an
              entire truckload.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {WISH_CYCLING_MISTAKES.map((entry) => (
            <div
              key={entry.item}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-slate-900">{entry.item}</h3>
                <p className="text-xs text-red-700 font-medium leading-relaxed">
                  Mistake: {entry.mistake}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">{entry.whyItFails}</p>
              </div>
              <div className="pt-3 border-t border-slate-100 text-xs text-emerald-800 leading-relaxed">
                <span className="font-semibold">Correct approach: </span>
                {entry.correctRule}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
