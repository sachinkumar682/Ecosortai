import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  BIN_META,
  BIN_ORDER,
  getBinStatus,
  type BinColor,
  type ScanLogRecord,
  type SmartBinState,
} from '../types/waste';

interface SmartBinsViewProps {
  bins: Record<BinColor, SmartBinState>;
  scans: ScanLogRecord[];
  onEmptyBin: (binColor: BinColor) => Promise<void>;
  onResetAllBins: () => Promise<void>;
  onNavigateToScanner: () => void;
}

function formatRelativeTime(iso: string): string {
  if (!iso) return 'Not emptied yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function SmartBinsView({
  bins,
  scans,
  onEmptyBin,
  onResetAllBins,
  onNavigateToScanner,
}: SmartBinsViewProps) {
  const [busyBin, setBusyBin] = useState<BinColor | 'all' | null>(null);

  const totalItemsInBins = BIN_ORDER.reduce((sum, c) => sum + bins[c].item_count, 0);
  const fullBinsCount = BIN_ORDER.filter((c) => bins[c].fill_level >= 80).length;

  const handleEmpty = async (color: BinColor) => {
    setBusyBin(color);
    try {
      await onEmptyBin(color);
    } finally {
      setBusyBin(null);
    }
  };

  const handleResetAll = async () => {
    setBusyBin('all');
    try {
      await onResetAllBins();
    } finally {
      setBusyBin(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
            Virtual Smart Bins
          </h1>
          <p className="text-sm sm:text-base text-slate-600 max-w-2xl">
            Simulated IoT fill-level monitoring across all four segregation streams. Each logged
            item increments its assigned bin by 10% and triggers a collection alert at 80%.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
          <button
            type="button"
            disabled={busyBin !== null || totalItemsInBins === 0}
            onClick={() => void handleResetAll()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Reset All Bins
          </button>
        </div>
      </div>

      {/* Quiet Summary Strip */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600 pb-4 border-b border-slate-200">
        <div>
          Active load:{' '}
          <span className="font-mono font-semibold tabular-nums text-slate-900">
            {totalItemsInBins} item{totalItemsInBins === 1 ? '' : 's'}
          </span>
        </div>
        <span aria-hidden="true" className="text-slate-300">
          ·
        </span>
        <div>
          Fill increment:{' '}
          <span className="font-mono font-semibold tabular-nums text-slate-900">+10% / item</span>
        </div>
        <span aria-hidden="true" className="text-slate-300">
          ·
        </span>
        <div>
          Collection alerts:{' '}
          <span
            className={`font-mono font-semibold tabular-nums ${
              fullBinsCount > 0 ? 'text-red-600' : 'text-emerald-700'
            }`}
          >
            {fullBinsCount} bin{fullBinsCount === 1 ? '' : 's'} at ≥80%
          </span>
        </div>
      </div>

      {/* 4 Virtual Smart Bin Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {BIN_ORDER.map((color) => {
          const bin = bins[color];
          const meta = BIN_META[color];
          const status = getBinStatus(bin.fill_level);
          const recentItems = scans.filter((s) => s.bin_color === color).slice(0, 3);
          const isBusy = busyBin === color || busyBin === 'all';

          return (
            <section
              key={color}
              className={`bg-white rounded-xl border p-5 flex flex-col justify-between gap-5 transition-colors ${
                status.tone === 'critical' ? 'border-red-300 ring-1 ring-red-200' : 'border-slate-200'
              }`}
            >
              {/* Top: Bin Title & Status */}
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">{meta.name}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">{meta.category}</p>
                  </div>
                  <span
                    className={`w-3.5 h-3.5 rounded-sm shrink-0 mt-1 ${meta.badgeBg}`}
                    aria-hidden="true"
                  />
                </div>

                {/* Explicit Status Indicator (Icon + Text, never hue-only) */}
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                    status.tone === 'critical'
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : status.tone === 'warning'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  {status.tone === 'critical' ? (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  ) : status.tone === 'warning' ? (
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="whitespace-nowrap">{status.label}</span>
                </div>
              </div>

              {/* Center: Animated Vertical Fill-Level Gauge */}
              <div className="flex items-end gap-4 py-1">
                <div
                  className="relative w-20 h-44 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0"
                  role="progressbar"
                  aria-valuenow={bin.fill_level}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${meta.name} fill level`}
                >
                  {/* 80% Alert Threshold Line */}
                  <div
                    className="absolute left-0 right-0 border-t border-dashed border-red-400 z-10 pointer-events-none"
                    style={{ bottom: '80%' }}
                  >
                    <span className="absolute right-1 -top-3.5 text-[9px] font-mono font-semibold text-red-600 bg-white/80 px-0.5 rounded">
                      80%
                    </span>
                  </div>

                  {/* Animated Vertical Liquid/Fill Column (compositor-friendly transform) */}
                  <div
                    className="absolute inset-x-0 bottom-0 h-full origin-bottom transition-transform duration-500 ease-out"
                    style={{
                      transform: `scaleY(${Math.max(0, Math.min(100, bin.fill_level)) / 100})`,
                      backgroundColor: meta.hex,
                    }}
                  />

                  {/* Subtle horizontal capacity ticks */}
                  <div className="absolute inset-0 flex flex-col justify-between py-3 px-1.5 pointer-events-none opacity-25">
                    <div className="w-2.5 h-px bg-slate-700" />
                    <div className="w-2.5 h-px bg-slate-700" />
                    <div className="w-2.5 h-px bg-slate-700" />
                    <div className="w-2.5 h-px bg-slate-700" />
                  </div>
                </div>

                {/* Numeric Telemetry */}
                <div className="flex-1 min-w-0 space-y-3">
                  <div>
                    <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 leading-none">
                      {bin.fill_level}%
                    </p>
                    <p className="text-xs text-slate-500 mt-1">Capacity Used</p>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 space-y-1">
                    <p className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                      {bin.item_count} item{bin.item_count === 1 ? '' : 's'}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      Emptied: {formatRelativeTime(bin.last_emptied_at)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Recent Logged Items List */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-xs font-semibold text-slate-600">Recent Items</p>
                {recentItems.length > 0 ? (
                  <ul className="space-y-1.5">
                    {recentItems.map((item) => (
                      <li
                        key={item.id}
                        className="text-xs text-slate-600 flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{item.item_name}</span>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                          {item.confidence}%
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400">No items logged to this bin yet.</p>
                )}
              </div>

              {/* Empty Bin Action */}
              <button
                type="button"
                disabled={isBusy || (bin.fill_level === 0 && bin.item_count === 0)}
                onClick={() => void handleEmpty(color)}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  status.tone === 'critical'
                    ? 'bg-red-600 hover:bg-red-700 text-white disabled:opacity-50'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-800 disabled:opacity-45'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                {isBusy ? 'Emptying…' : 'Empty Bin'}
              </button>
            </section>
          );
        })}
      </div>

      {/* Helpful Demo Tip */}
      {totalItemsInBins === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">All bins are currently empty</h3>
            <p className="text-xs text-slate-600">
              Scan and log waste items in the Scanner tab to watch live fill levels rise toward the
              80% collection alert threshold.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToScanner}
            className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Go to Scanner
          </button>
        </div>
      )}
    </div>
  );
}
