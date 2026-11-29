import { useCallback, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Cloud,
  HardDrive,
  Leaf,
  LogIn,
  LogOut,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ScannerView } from './components/ScannerView';
import { SegregationGuideView } from './components/SegregationGuideView';
import { SmartBinsView } from './components/SmartBinsView';
import { ToastContainer, type ToastItem } from './components/ToastContainer';
import { useEcoSortStore } from './hooks/useEcoSortStore';
import { BIN_META } from './types/waste';

type ActiveTab = 'scanner' | 'bins' | 'analytics' | 'guide';

const NAV_TABS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'scanner', label: 'Scanner' },
  { id: 'bins', label: 'Smart Bins' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'guide', label: 'Segregation Guide' },
];

function EcoSortShell() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('scanner');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (
      type: 'success' | 'error' | 'warning' | 'info',
      title: string,
      description?: string
    ) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4800);
    },
    []
  );

  const store = useEcoSortStore(notify);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('scanner')}
            className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-600 rounded-md"
          >
            <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
              <Leaf className="w-4 h-4" />
            </span>
            EcoSort AI
          </button>

          {/* Zone 2: 4 Clean Single-Line Nav Links (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 h-full"
          >
            {NAV_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-full inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-emerald-700 font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                  {tab.id === 'bins' && store.alertBins.length > 0 && (
                    <span className="ml-1.5 font-mono text-[11px] font-bold text-red-600 tabular-nums">
                      ({store.alertBins.length})
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-emerald-600 rounded-t-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action (Google Auth / Sync) */}
          <div className="flex items-center shrink-0">
            {store.user ? (
              <button
                type="button"
                onClick={() => void store.signOutUser()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
                title={`Signed in as ${store.user.email ?? 'Google User'} — Click to sign out`}
              >
                <span className="max-w-[110px] truncate">
                  {store.user.displayName?.split(' ')[0] ?? 'Account'}
                </span>
                <LogOut className="w-3.5 h-3.5 text-slate-500" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void store.signInWithGoogle()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In to Sync
              </button>
            )}
          </div>
        </div>

        {/* Mobile Compact Tab Strip (stays well under 15% sticky height cap) */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-slate-100 bg-white px-2 flex items-center justify-around"
        >
          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 py-2.5 px-1 text-xs font-medium text-center border-b-2 transition-colors whitespace-nowrap truncate ${
                  isActive
                    ? 'border-emerald-600 text-emerald-700 font-semibold'
                    : 'border-transparent text-slate-600'
                }`}
              >
                {tab.id === 'guide' ? 'Guide' : tab.label}
                {tab.id === 'bins' && store.alertBins.length > 0 && (
                  <span className="ml-1 font-mono text-red-600">({store.alertBins.length})</span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Prominent Top Bin Alert Notification Banner (>= 80% fill) */}
      {store.alertBins.length > 0 && (
        <div
          role="alert"
          className="bg-red-600 text-white border-b border-red-700"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <p className="font-medium leading-snug">
                <span className="font-bold">Bin Alert: Needs Emptying</span> —{' '}
                {store.alertBins
                  .map((b) => `${BIN_META[b.bin_color].name} (${b.fill_level}%)`)
                  .join(', ')}{' '}
                reached 80% or higher capacity.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('bins')}
              className="self-start sm:self-auto px-3.5 py-1.5 text-xs font-semibold bg-white text-red-700 hover:bg-red-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Manage Smart Bins
            </button>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        {activeTab === 'scanner' && (
          <ScannerView onLogItems={store.logDetectedItems} notify={notify} />
        )}

        {activeTab === 'bins' && (
          <SmartBinsView
            bins={store.bins}
            scans={store.scans}
            onEmptyBin={store.emptyBin}
            onResetAllBins={store.resetAllBins}
            onNavigateToScanner={() => setActiveTab('scanner')}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView
            scans={store.scans}
            bins={store.bins}
            alertBins={store.alertBins}
            hasDemoData={store.hasDemoData}
            onClearDemoData={store.clearDemoData}
            onRestoreDemoData={store.restoreDemoData}
            onNavigateToScanner={() => setActiveTab('scanner')}
            onNavigateToBins={() => setActiveTab('bins')}
            notify={notify}
          />
        )}

        {activeTab === 'guide' && <SegregationGuideView />}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            {store.storageMode === 'firestore' ? (
              <>
                <Cloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Synced with Cloud Firestore</span>
              </>
            ) : (
              <>
                <HardDrive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>
                  Saved locally in browser ·{' '}
                  <button
                    type="button"
                    onClick={() => void store.signInWithGoogle()}
                    className="text-emerald-700 hover:underline font-medium"
                  >
                    Sign in with Google
                  </button>{' '}
                  for Cloud Firestore sync
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('scanner')}
              className="inline-flex items-center gap-1 hover:text-slate-800 transition-colors"
            >
              <ScanLine className="w-3.5 h-3.5" />
              Scanner
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bins')}
              className="inline-flex items-center gap-1 hover:text-slate-800 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Bins
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className="inline-flex items-center gap-1 hover:text-slate-800 transition-colors"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Analytics
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className="inline-flex items-center gap-1 hover:text-slate-800 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Guide
            </button>
          </div>
        </div>
      </footer>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <EcoSortShell />
    </ErrorBoundary>
  );
}
