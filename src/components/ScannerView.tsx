import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Leaf,
  Loader2,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  SwitchCamera,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BIN_META,
  BIN_ORDER,
  BIN_TO_CATEGORY,
  CATEGORY_TO_BIN,
  SAMPLE_TEST_IMAGES,
  formatCo2,
  type BinColor,
  type DetectedWasteItem,
  type SampleTestImage,
  type ScanSource,
  type WasteCategory,
} from '../types/waste';

interface ScannerViewProps {
  onLogItems: (
    entries: Array<{
      item: DetectedWasteItem;
      wasOverridden: boolean;
      source: ScanSource;
    }>
  ) => Promise<void>;
  notify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    description?: string
  ) => void;
}

interface AnalyzedItemState {
  tempId: string;
  item: DetectedWasteItem;
  selectedBin: BinColor;
  wasOverridden: boolean;
  logged: boolean;
  source: ScanSource;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

async function fetchImageUrlAsBase64(url: string): Promise<{ base64: string; mimeType: string; dataUrl: string }> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('Could not load the sample image.');
  }
  const blob = await res.blob();
  const mimeType = blob.type || 'image/jpeg';
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to encode sample image.'));
    reader.readAsDataURL(blob);
  });
  const base64 = dataUrl.split(',')[1] ?? '';
  return { base64, mimeType, dataUrl };
}

export function ScannerView({ onLogItems, notify }: ScannerViewProps) {
  const [inputMode, setInputMode] = useState<'upload' | 'camera'>('upload');
  const [autoLog, setAutoLog] = useState<boolean>(false);

  // Image preview & analysis state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [results, setResults] = useState<AnalyzedItemState[]>([]);
  const [loggingIds, setLoggingIds] = useState<Record<string, boolean>>({});
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

  // Camera state
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      setCameraError(null);
      stopCamera();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const msg = 'Live camera capture is not supported in this browser.';
        setCameraError(msg);
        notify('error', 'Camera unavailable', msg);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        streamRef.current = stream;
        setCameraActive(true);
        // Attach stream on next tick once <video> mounts
        requestAnimationFrame(() => {
          if (videoRef.current && streamRef.current) {
            videoRef.current.srcObject = streamRef.current;
            void videoRef.current.play();
          }
        });
      } catch (err) {
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access in your browser settings or upload a photo instead.'
            : err instanceof DOMException && err.name === 'NotFoundError'
              ? 'No camera device was detected on this machine.'
              : 'Unable to access your camera. Please check browser permissions.';
        setCameraError(msg);
        notify('error', 'Camera permission error', msg);
      }
    },
    [facingMode, notify, stopCamera]
  );

  const handleSwitchCamera = async () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    if (cameraActive) {
      await startCamera(nextMode);
    }
  };

  const runAnalysis = useCallback(
    async (base64: string, mimeType: string, source: ScanSource) => {
      setIsAnalyzing(true);
      setAnalysisError(null);
      setResults([]);

      try {
        const response = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: base64, mimeType }),
        });

        const payload = (await response.json()) as {
          items?: DetectedWasteItem[];
          error?: string;
        };

        if (!response.ok) {
          throw new Error(payload.error || 'Vision analysis request failed.');
        }

        const detected = Array.isArray(payload.items) ? payload.items : [];
        if (detected.length === 0) {
          setAnalysisError(
            'No recognizable waste items were detected in this image. Try a clearer photo with better lighting.'
          );
          notify('warning', 'No waste items detected', 'Try centering the item against a plain background.');
          return;
        }

        const nextResults: AnalyzedItemState[] = detected.map((item, idx) => {
          const normalizedBin = CATEGORY_TO_BIN[item.category] ?? item.bin_color ?? 'Black';
          return {
            tempId: `res_${Date.now()}_${idx}`,
            item: {
              ...item,
              bin_color: normalizedBin,
              category: BIN_TO_CATEGORY[normalizedBin],
            },
            selectedBin: normalizedBin,
            wasOverridden: false,
            logged: false,
            source,
          };
        });

        setResults(nextResults);

        // If Auto-Log is enabled, automatically log high-confidence items (>= 70%)
        if (autoLog) {
          const autoLoggable = nextResults.filter((r) => r.item.confidence >= 70);
          if (autoLoggable.length > 0) {
            await onLogItems(
              autoLoggable.map((r) => ({
                item: r.item,
                wasOverridden: false,
                source,
              }))
            );
            const autoIds = new Set(autoLoggable.map((r) => r.tempId));
            setResults((prev) =>
              prev.map((r) => (autoIds.has(r.tempId) ? { ...r, logged: true } : r))
            );
          } else {
            notify(
              'warning',
              'Manual verification required',
              'Confidence is below 70%. Please review the category before logging.'
            );
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to analyze image.';
        setAnalysisError(msg);
        notify('error', 'Analysis failed', msg);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [autoLog, notify, onLogItems]
  );

  const handleFileSelected = async (file: File) => {
    if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) {
      notify('error', 'Invalid image file', 'Please upload a JPEG, PNG, or WebP photograph.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      notify('error', 'File too large', 'Please select an image smaller than 10 MB.');
      return;
    }

    try {
      setActiveSampleId(null);
      const dataUrl = await readFileAsDataUrl(file);
      setPreviewUrl(dataUrl);
      const base64 = dataUrl.split(',')[1] ?? '';
      await runAnalysis(base64, file.type, 'upload');
    } catch (err) {
      notify('error', 'Upload error', err instanceof Error ? err.message : 'Could not read image.');
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFileSelected(file);
    }
  };

  const handleCapturePhoto = async () => {
    const video = videoRef.current;
    if (!video || !cameraActive) return;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const base64 = dataUrl.split(',')[1] ?? '';
    setActiveSampleId(null);
    setPreviewUrl(dataUrl);
    stopCamera();
    await runAnalysis(base64, 'image/jpeg', 'camera');
  };

  const handleSampleClick = async (sample: SampleTestImage) => {
    stopCamera();
    setInputMode('upload');
    setActiveSampleId(sample.id);
    setPreviewUrl(sample.imageUrl);
    try {
      const { base64, mimeType } = await fetchImageUrlAsBase64(sample.imageUrl);
      await runAnalysis(base64, mimeType, 'sample');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load sample test image.';
      setAnalysisError(msg);
      notify('error', 'Sample load failed', msg);
    }
  };

  const handleOverrideBin = (tempId: string, newBin: BinColor) => {
    setResults((prev) =>
      prev.map((r) => {
        if (r.tempId !== tempId) return r;
        const newCategory: WasteCategory = BIN_TO_CATEGORY[newBin];
        return {
          ...r,
          selectedBin: newBin,
          wasOverridden: newBin !== r.item.bin_color,
          item: {
            ...r.item,
            bin_color: newBin,
            category: newCategory,
          },
        };
      })
    );
  };

  const handleLogSingle = async (entry: AnalyzedItemState) => {
    if (entry.logged || loggingIds[entry.tempId]) return;
    setLoggingIds((prev) => ({ ...prev, [entry.tempId]: true }));
    try {
      await onLogItems([
        {
          item: {
            ...entry.item,
            bin_color: entry.selectedBin,
            category: BIN_TO_CATEGORY[entry.selectedBin],
          },
          wasOverridden: entry.wasOverridden,
          source: entry.source,
        },
      ]);
      setResults((prev) =>
        prev.map((r) => (r.tempId === entry.tempId ? { ...r, logged: true } : r))
      );
    } finally {
      setLoggingIds((prev) => ({ ...prev, [entry.tempId]: false }));
    }
  };

  const handleLogAll = async () => {
    const unlogged = results.filter((r) => !r.logged);
    if (unlogged.length === 0) return;

    const busyMap: Record<string, boolean> = {};
    unlogged.forEach((r) => {
      busyMap[r.tempId] = true;
    });
    setLoggingIds((prev) => ({ ...prev, ...busyMap }));

    try {
      await onLogItems(
        unlogged.map((entry) => ({
          item: {
            ...entry.item,
            bin_color: entry.selectedBin,
            category: BIN_TO_CATEGORY[entry.selectedBin],
          },
          wasOverridden: entry.wasOverridden,
          source: entry.source,
        }))
      );
      setResults((prev) => prev.map((r) => ({ ...r, logged: true })));
    } finally {
      setLoggingIds({});
    }
  };

  const handleClearScanner = () => {
    stopCamera();
    setPreviewUrl(null);
    setActiveSampleId(null);
    setResults([]);
    setAnalysisError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const unloggedCount = results.filter((r) => !r.logged).length;

  return (
    <div className="space-y-8">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
            Waste Vision Scanner
          </h1>
          <p className="text-sm sm:text-base text-slate-600 max-w-2xl">
            Upload a photo or capture live from your camera to detect multiple waste items, spot
            recycling contamination, and route each item to the right virtual smart bin.
          </p>
        </div>

        {/* Auto-Log Toggle */}
        <label className="inline-flex items-center gap-3 self-start sm:self-auto px-3.5 py-2 bg-white border border-slate-200 rounded-lg cursor-pointer select-none">
          <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
            Auto-Log Scans
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={autoLog}
            onClick={() => setAutoLog((v) => !v)}
            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${
              autoLog ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transform transition-transform mt-0.5 ${
                autoLog ? 'translate-x-4.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </label>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Capture & Sample Strip */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            {/* Segmented Mode Switcher */}
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setInputMode('upload');
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    inputMode === 'upload'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Image
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('camera')}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    inputMode === 'camera'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  Live Camera
                </button>
              </div>

              {(previewUrl || cameraActive) && (
                <button
                  type="button"
                  onClick={handleClearScanner}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>

            {/* Upload Mode Surface */}
            {inputMode === 'upload' && (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileSelected(file);
                  }}
                />

                {previewUrl ? (
                  <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3]">
                    <img
                      src={previewUrl}
                      alt="Selected waste item preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {isAnalyzing && (
                      <div className="absolute inset-0 bg-slate-900/55 backdrop-blur-[2px] flex flex-col items-center justify-center gap-3 text-white p-4">
                        <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
                        <p className="text-sm font-semibold">Analyzing materials & contamination…</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    className={`aspect-[4/3] rounded-lg border-2 border-dashed flex flex-col items-center justify-center gap-3 p-6 text-center cursor-pointer transition-colors ${
                      isDragging
                        ? 'border-emerald-500 bg-emerald-50/70'
                        : 'border-slate-300 bg-slate-50/70 hover:border-emerald-500 hover:bg-emerald-50/40'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-emerald-600">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        Drop a waste photo here or click to browse
                      </p>
                      <p className="text-xs text-slate-500">
                        JPEG, PNG, or WebP up to 10 MB · Multi-item scenes supported
                      </p>
                    </div>
                  </div>
                )}

                {previewUrl && !isAnalyzing && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4" />
                    Upload Another Photo
                  </button>
                )}
              </div>
            )}

            {/* Live Camera Mode Surface */}
            {inputMode === 'camera' && (
              <div className="space-y-3">
                <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-900 aspect-[4/3] flex items-center justify-center">
                  {cameraActive ? (
                    <>
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                      <div className="pointer-events-none absolute inset-4 border border-white/30 rounded-lg" />
                    </>
                  ) : previewUrl ? (
                    <img
                      src={previewUrl}
                      alt="Captured frame preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-6 space-y-2.5">
                      <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center mx-auto text-emerald-400">
                        <Camera className="w-5 h-5" />
                      </div>
                      <p className="text-sm font-medium text-white">Camera Ready</p>
                      <p className="text-xs text-slate-400 max-w-xs mx-auto">
                        Start your webcam or phone camera to snap and classify items in real time.
                      </p>
                    </div>
                  )}

                  {isAnalyzing && (
                    <div className="absolute inset-0 bg-slate-900/65 backdrop-blur-[2px] flex flex-col items-center justify-center gap-3 text-white p-4">
                      <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
                      <p className="text-sm font-semibold">Analyzing captured frame…</p>
                    </div>
                  )}
                </div>

                {cameraError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <span>{cameraError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  {!cameraActive ? (
                    <button
                      type="button"
                      onClick={() => void startCamera(facingMode)}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Camera className="w-4 h-4" />
                      Start Camera
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isAnalyzing}
                        onClick={() => void handleCapturePhoto()}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <ScanLine className="w-4 h-4" />
                        Capture & Analyze
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSwitchCamera()}
                        className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                        title="Switch between front and rear camera"
                      >
                        <SwitchCamera className="w-4 h-4" />
                        Switch Camera
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Sample Test Images */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Sample Test Images</h2>
              <span className="text-xs text-slate-500">Click to analyze immediately</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {SAMPLE_TEST_IMAGES.map((sample) => {
                const isSelected = activeSampleId === sample.id;
                const thumbFailed = failedThumbs[sample.id];
                return (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => void handleSampleClick(sample)}
                    className={`group text-left rounded-lg border overflow-hidden transition-all focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:opacity-60 ${
                      isSelected
                        ? 'border-emerald-600 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="aspect-[4/3] bg-slate-100 overflow-hidden relative">
                      {!thumbFailed ? (
                        <img
                          src={sample.imageUrl}
                          alt={sample.label}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedThumbs((prev) => ({ ...prev, [sample.id]: true }))
                          }
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-slate-100 to-slate-200 flex flex-col items-center justify-center p-2 text-center">
                          <Leaf className="w-5 h-5 text-emerald-600 mb-1" />
                          <span className="text-[11px] font-medium text-slate-700">
                            {sample.label}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="p-2 bg-white">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {sample.label}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">{sample.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Structured Vision Analysis Results */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Classification Results
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {results.length > 0
                  ? `${results.length} item${results.length === 1 ? '' : 's'} detected in this scan`
                  : 'Results, contamination checks, and disposal steps appear here'}
              </p>
            </div>

            {results.length > 1 && unloggedCount > 0 && (
              <button
                type="button"
                onClick={() => void handleLogAll()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Log All ({unloggedCount}) to Smart Bins
              </button>
            )}
          </div>

          {/* Loading Skeleton */}
          {isAnalyzing && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 animate-pulse">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-5 w-48 bg-slate-200 rounded" />
                  <div className="h-3.5 w-32 bg-slate-100 rounded" />
                </div>
                <div className="h-8 w-36 bg-slate-200 rounded-lg" />
              </div>
              <div className="space-y-2">
                <div className="h-3 w-28 bg-slate-100 rounded" />
                <div className="h-2 w-full bg-slate-100 rounded-full" />
              </div>
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="h-3.5 w-3/4 bg-slate-100 rounded" />
                <div className="h-3.5 w-2/3 bg-slate-100 rounded" />
              </div>
            </div>
          )}

          {/* Error State */}
          {!isAnalyzing && analysisError && (
            <div className="bg-white border border-red-200 rounded-xl p-6 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-red-50 flex items-center justify-center text-red-600 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Could not classify image
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{analysisError}</p>
                </div>
              </div>
            </div>
          )}

          {/* Empty State */}
          {!isAnalyzing && !analysisError && results.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto text-emerald-600">
                <ScanLine className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-base font-semibold text-slate-900">
                  Ready to classify waste items
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Upload any photo, capture a live frame, or pick one of the sample test images on
                  the left to inspect how EcoSort AI separates clean recyclables, organics, e-waste,
                  and contaminated packaging.
                </p>
              </div>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                <span>Multi-item detection</span>
                <span aria-hidden="true">·</span>
                <span>Grease & contamination alerts</span>
                <span aria-hidden="true">·</span>
                <span>CO₂ impact tracking</span>
              </div>
            </div>
          )}

          {/* Result Cards */}
          {!isAnalyzing && results.length > 0 && (
            <div className="space-y-4">
              {results.map((entry) => {
                const { item, selectedBin, logged, tempId } = entry;
                const binMeta = BIN_META[selectedBin];
                const isLowConfidence = item.confidence < 70;
                const isBusy = Boolean(loggingIds[tempId]);

                return (
                  <article
                    key={tempId}
                    className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
                  >
                    {/* Header Row: Item Name + Color-Coded Bin Badge */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-lg font-bold text-slate-900 leading-snug">
                          {item.item_name}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>Material: {item.material}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-emerald-700 font-medium">
                            {formatCo2(item.estimated_co2_saved_grams)} CO₂e saved
                          </span>
                          {entry.wasOverridden && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 font-medium">Manually overridden</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Prominent Color-Coded Bin Badge */}
                      <div
                        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg shrink-0 ${binMeta.badgeBg} ${binMeta.badgeText}`}
                      >
                        <span className="text-xs font-bold tracking-tight whitespace-nowrap">
                          {binMeta.name}
                        </span>
                        <span className="text-xs opacity-85 whitespace-nowrap">
                          · {binMeta.category}
                        </span>
                      </div>
                    </div>

                    {/* Confidence Progress Bar */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-600">AI Classification Confidence</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900">
                          {item.confidence}%
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isLowConfidence ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.max(4, Math.min(100, item.confidence))}%` }}
                        />
                      </div>
                    </div>

                    {/* Low Confidence Warning & Manual Override */}
                    {isLowConfidence && (
                      <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 space-y-3">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="text-xs font-bold text-amber-900">
                              Uncertain – Please Verify Manually
                            </p>
                            <p className="text-xs text-amber-800 leading-relaxed">
                              Confidence is below 70%. Confirm or override the target smart bin
                              before logging this item.
                            </p>
                          </div>
                        </div>
                        {!logged && (
                          <div className="flex flex-wrap items-center gap-2">
                            {BIN_ORDER.map((color) => {
                              const active = selectedBin === color;
                              return (
                                <button
                                  key={color}
                                  type="button"
                                  onClick={() => handleOverrideBin(tempId, color)}
                                  className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                                    active
                                      ? `${BIN_META[color].badgeBg} ${BIN_META[color].badgeText} border-transparent`
                                      : 'bg-white text-slate-700 border-amber-300 hover:bg-amber-100/60'
                                  }`}
                                >
                                  {color} ({BIN_META[color].shortLabel})
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Contamination Warning Banner */}
                    {item.is_contaminated && (
                      <div className="p-4 rounded-lg bg-red-50 border border-red-200 flex items-start gap-3">
                        <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-red-900">
                            Contamination Detected — Cannot Recycle Normally
                          </p>
                          <p className="text-xs text-red-800 leading-relaxed">
                            {item.contamination_warning ||
                              'Food residue, oil, or liquid contamination prevents this item from being accepted in standard recycling streams.'}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Practical Preparation & Disposal Steps */}
                    <div className="pt-4 border-t border-slate-100 space-y-2.5">
                      <p className="text-xs font-semibold text-slate-700">
                        Preparation Steps Before Disposal
                      </p>
                      <ol className="space-y-2">
                        {item.disposal_steps.map((step, i) => (
                          <li key={i} className="flex items-start gap-2.5 text-sm text-slate-700">
                            <span className="w-5 h-5 rounded-md bg-slate-100 text-slate-700 font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                              {i + 1}
                            </span>
                            <span className="leading-relaxed">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {/* Action Footer: Manual Bin Override Dropdown + Log Button */}
                    <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {!logged && !isLowConfidence ? (
                        <div className="flex items-center gap-2 text-xs text-slate-600">
                          <label htmlFor={`override-${tempId}`} className="whitespace-nowrap">
                            Override bin:
                          </label>
                          <select
                            id={`override-${tempId}`}
                            value={selectedBin}
                            onChange={(e) =>
                              handleOverrideBin(tempId, e.target.value as BinColor)
                            }
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-emerald-600"
                          >
                            {BIN_ORDER.map((color) => (
                              <option key={color} value={color}>
                                {color} — {BIN_META[color].category}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500">
                          {logged
                            ? `Added to ${binMeta.name} (+10% virtual fill)`
                            : 'Select the verified bin above before logging'}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={logged || isBusy}
                        onClick={() => void handleLogSingle(entry)}
                        className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          logged
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-default'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60'
                        }`}
                      >
                        {isBusy ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Logging…
                          </>
                        ) : logged ? (
                          <>
                            <Check className="w-4 h-4" />
                            Logged to {binMeta.name}
                          </>
                        ) : (
                          <>
                            <RefreshCw className="w-4 h-4" />
                            Log to Smart Bin
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
