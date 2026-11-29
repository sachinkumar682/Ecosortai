import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BIN_META,
  BIN_ORDER,
  formatCo2,
  type BinColor,
  type ScanLogRecord,
  type SmartBinState,
  type WasteCategory,
} from '../types/waste';

interface AnalyticsViewProps {
  scans: ScanLogRecord[];
  bins: Record<BinColor, SmartBinState>;
  alertBins: SmartBinState[];
  hasDemoData: boolean;
  onClearDemoData: () => Promise<void>;
  onRestoreDemoData: () => Promise<void>;
  onNavigateToScanner: () => void;
  onNavigateToBins: () => void;
  notify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    description?: string
  ) => void;
}

const ALL_CATEGORIES: WasteCategory[] = [
  'Wet / Biodegradable',
  'Dry / Recyclable',
  'Hazardous / E-Waste',
  'General / Non-Recyclable',
];

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatTableTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getLocalDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function AnalyticsView({
  scans,
  alertBins,
  hasDemoData,
  onClearDemoData,
  onRestoreDemoData,
  onNavigateToScanner,
  onNavigateToBins,
  notify,
}: AnalyticsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | WasteCategory>('all');
  const [isClearingDemo, setIsClearingDemo] = useState(false);

  // KPI Metrics
  const kpis = useMemo(() => {
    const totalItems = scans.length;
    const divertedCount = scans.filter(
      (s) => s.bin_color !== 'Black' && !s.is_contaminated
    ).length;
    const segregationRate =
      totalItems > 0 ? Math.round((divertedCount / totalItems) * 100) : 0;
    const totalCo2Grams = scans.reduce(
      (sum, s) => sum + (Number(s.estimated_co2_saved_grams) || 0),
      0
    );
    const contaminatedCount = scans.filter((s) => s.is_contaminated).length;

    return {
      totalItems,
      segregationRate,
      totalCo2Grams,
      contaminatedCount,
      activeAlerts: alertBins.length,
    };
  }, [scans, alertBins]);

  // Pie/Donut Chart Data
  const breakdownData = useMemo(() => {
    return BIN_ORDER.map((color) => {
      const count = scans.filter((s) => s.bin_color === color).length;
      return {
        binColor: color,
        name: BIN_META[color].category,
        shortName: BIN_META[color].name,
        value: count,
        color: BIN_META[color].hex,
      };
    });
  }, [scans]);

  const nonZeroBreakdown = useMemo(
    () => breakdownData.filter((d) => d.value > 0),
    [breakdownData]
  );

  // Activity Bar Chart Data (grouped by date across the 4 bins)
  const activityData = useMemo(() => {
    const map = new Map<
      string,
      { date: string; sortTs: number; Green: number; Blue: number; Red: number; Black: number }
    >();

    for (const s of scans) {
      const label = getLocalDateKey(s.scannedAtIso);
      const ts = new Date(s.scannedAtIso).getTime() || 0;
      const existing = map.get(label) ?? {
        date: label,
        sortTs: ts,
        Green: 0,
        Blue: 0,
        Red: 0,
        Black: 0,
      };
      existing[s.bin_color] += 1;
      existing.sortTs = Math.min(existing.sortTs, ts);
      map.set(label, existing);
    }

    return Array.from(map.values())
      .sort((a, b) => a.sortTs - b.sortTs)
      .slice(-7);
  }, [scans]);

  // Filtered Table Rows
  const filteredScans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scans.filter((s) => {
      const matchesCategory = categoryFilter === 'all' || s.category === categoryFilter;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        s.item_name.toLowerCase().includes(q) ||
        s.material.toLowerCase().includes(q) ||
        s.bin_color.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [scans, searchQuery, categoryFilter]);

  const handleDownloadCsv = () => {
    if (filteredScans.length === 0) {
      notify('warning', 'Nothing to export', 'No scan records match your current filter.');
      return;
    }

    const headers = [
      'Timestamp (ISO)',
      'Item Name',
      'Material',
      'Category',
      'Assigned Bin',
      'Confidence (%)',
      'Contaminated',
      'Contamination Warning',
      'Estimated CO2 Saved (g)',
      'Source',
    ];

    const rows = filteredScans.map((s) =>
      [
        s.scannedAtIso,
        s.item_name,
        s.material,
        s.category,
        `${s.bin_color} Bin`,
        s.confidence,
        s.is_contaminated ? 'Yes' : 'No',
        s.contamination_warning,
        s.estimated_co2_saved_grams,
        s.source,
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ecosort-waste-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    notify(
      'success',
      'CSV report downloaded',
      `Exported ${filteredScans.length} classified waste record${filteredScans.length === 1 ? '' : 's'}.`
    );
  };

  const handleClearDemo = async () => {
    setIsClearingDemo(true);
    try {
      await onClearDemoData();
    } finally {
      setIsClearingDemo(false);
    }
  };

  const handleRestoreDemo = async () => {
    setIsClearingDemo(true);
    try {
      await onRestoreDemoData();
    } finally {
      setIsClearingDemo(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
            Waste Analytics & Audit
          </h1>
          <p className="text-sm sm:text-base text-slate-600 max-w-2xl">
            Track diversion performance, contamination rates, and estimated CO₂ emissions saved
            across your logged waste streams.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto shrink-0">
          {hasDemoData ? (
            <button
              type="button"
              disabled={isClearingDemo}
              onClick={() => void handleClearDemo()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Demo Data
            </button>
          ) : (
            scans.length === 0 && (
              <button
                type="button"
                disabled={isClearingDemo}
                onClick={() => void handleRestoreDemo()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Load Demo Data
              </button>
            )
          )}

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV Report
          </button>
        </div>
      </div>

      {/* 4 Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Total Items Classified</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900">
            {kpis.totalItems}
          </p>
          <p className="text-xs text-slate-500">
            {kpis.contaminatedCount} flagged contaminated
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Proper Segregation Rate</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-emerald-700">
            {kpis.segregationRate}%
          </p>
          <p className="text-xs text-slate-500">Clean items diverted from landfill</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Estimated CO₂ Saved</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900">
            {formatCo2(kpis.totalCo2Grams)}
          </p>
          <p className="text-xs text-slate-500">Cumulative CO₂e emissions avoided</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Active Bin Alerts</p>
          <div className="flex items-baseline justify-between gap-2">
            <p
              className={`text-3xl font-bold font-mono tabular-nums ${
                kpis.activeAlerts > 0 ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {kpis.activeAlerts}
            </p>
            {kpis.activeAlerts > 0 && (
              <button
                type="button"
                onClick={onNavigateToBins}
                className="text-xs font-semibold text-red-600 hover:text-red-700 underline whitespace-nowrap"
              >
                Empty bins
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500">Virtual bins at ≥80% capacity</p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Donut Chart: Waste Breakdown */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Waste Breakdown</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Distribution of classified items across all 4 smart bins
            </p>
          </div>

          {nonZeroBreakdown.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroBreakdown}
                    dataKey="value"
                    nameKey="shortName"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={2}
                  >
                    {nonZeroBreakdown.map((entry) => (
                      <Cell key={entry.binColor} fill={entry.color} stroke="#FFFFFF" strokeWidth={2} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => {
                      const num = Number(value ?? 0);
                      return [`${num} item${num === 1 ? '' : 's'}`, 'Logged'];
                    }}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-60 flex items-center justify-center text-sm text-slate-400">
              No scan data available yet
            </div>
          )}

          {/* Crisp Legend */}
          <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-slate-100">
            {breakdownData.map((item) => (
              <div key={item.binColor} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="text-slate-600 truncate">{item.shortName}</span>
                </div>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Bar Chart: Segregation Activity */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Segregation Activity by Day</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Items sorted per day broken down by smart bin stream
            </p>
          </div>

          {activityData.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activityData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Green" name="Green (Wet)" stackId="a" fill="#16A34A" radius={[0, 0, 0, 0]} maxBarSize={42} />
                  <Bar dataKey="Blue" name="Blue (Recyclable)" stackId="a" fill="#2563EB" maxBarSize={42} />
                  <Bar dataKey="Red" name="Red (Hazardous)" stackId="a" fill="#DC2626" maxBarSize={42} />
                  <Bar dataKey="Black" name="Black (General)" stackId="a" fill="#1E293B" radius={[4, 4, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-72 flex items-center justify-center text-sm text-slate-400">
              Scan items to populate daily activity trends
            </div>
          )}
        </section>
      </div>

      {/* Scan History Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Scan History Log</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Showing {filteredScans.length} of {scans.length} logged classification
              {scans.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search item or material…"
                className="w-full sm:w-56 pl-9 pr-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>

            {/* Category Filter Dropdown */}
            <select
              aria-label="Filter by waste category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | WasteCategory)}
              className="px-3 py-2 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
            >
              <option value="all">All Categories</option>
              {ALL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredScans.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">Timestamp</th>
                  <th className="py-3 px-4">Item & Material</th>
                  <th className="py-3 px-4 whitespace-nowrap">Category & Bin</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Confidence</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">CO₂ Saved</th>
                  <th className="py-3 px-4 whitespace-nowrap">Contamination</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredScans.map((scan) => {
                  const meta = BIN_META[scan.bin_color];
                  return (
                    <tr key={scan.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatTableTimestamp(scan.scannedAtIso)}
                      </td>
                      <td className="py-3 px-4 min-w-[200px]">
                        <p className="font-semibold text-slate-900 leading-snug">
                          {scan.item_name}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {scan.material}
                          {scan.is_demo && ' · Sample'}
                          {scan.was_overridden && ' · Verified manually'}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-semibold ${meta.badgeBg} ${meta.badgeText}`}
                          >
                            {meta.name}
                          </span>
                          <span className="text-xs text-slate-600">{scan.category}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                        <span
                          className={
                            scan.confidence < 70 ? 'text-amber-700' : 'text-slate-900'
                          }
                        >
                          {scan.confidence}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-emerald-700 font-medium whitespace-nowrap">
                        {formatCo2(scan.estimated_co2_saved_grams)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {scan.is_contaminated ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                            Contaminated
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">Clean</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center space-y-3">
            <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">
                {scans.length === 0 ? 'No scans recorded yet' : 'No matching records'}
              </p>
              <p className="text-xs text-slate-500">
                {scans.length === 0
                  ? 'Scan your first waste item or load demo data to explore analytics.'
                  : 'Try adjusting your search keywords or category filter.'}
              </p>
            </div>
            {scans.length === 0 && (
              <div className="pt-1 flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onNavigateToScanner}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  Scan First Item
                </button>
                <button
                  type="button"
                  onClick={() => void handleRestoreDemo()}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  Load Demo Data
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
