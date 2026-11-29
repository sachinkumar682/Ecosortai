import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from '../lib/firebase';
import {
  BIN_ORDER,
  BIN_TO_CATEGORY,
  CATEGORY_TO_BIN,
  createInitialEmptyBins,
  createSeedData,
  type BinColor,
  type DetectedWasteItem,
  type ScanLogRecord,
  type ScanSource,
  type SmartBinState,
} from '../types/waste';

const LOCAL_SCANS_KEY = 'ecosort_scans_v1';
const LOCAL_BINS_KEY = 'ecosort_bins_v1';
const LOCAL_SEEDED_KEY = 'ecosort_seeded_v1';
const CLOUD_CLEARED_PREFIX = 'ecosort_cloud_cleared_';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampString(val: string, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function loadLocalData(): {
  scans: ScanLogRecord[];
  bins: Record<BinColor, SmartBinState>;
} {
  try {
    const seededFlag = localStorage.getItem(LOCAL_SEEDED_KEY);
    const rawScans = localStorage.getItem(LOCAL_SCANS_KEY);
    const rawBins = localStorage.getItem(LOCAL_BINS_KEY);

    if (!seededFlag && !rawScans && !rawBins) {
      const seed = createSeedData('local');
      localStorage.setItem(LOCAL_SCANS_KEY, JSON.stringify(seed.scans));
      localStorage.setItem(LOCAL_BINS_KEY, JSON.stringify(seed.bins));
      localStorage.setItem(LOCAL_SEEDED_KEY, 'true');
      return seed;
    }

    const scans: ScanLogRecord[] = rawScans ? (JSON.parse(rawScans) as ScanLogRecord[]) : [];
    const parsedBins: Partial<Record<BinColor, SmartBinState>> = rawBins
      ? (JSON.parse(rawBins) as Partial<Record<BinColor, SmartBinState>>)
      : {};
    const baseBins = createInitialEmptyBins();
    for (const color of BIN_ORDER) {
      if (parsedBins[color]) {
        baseBins[color] = {
          ...baseBins[color],
          ...parsedBins[color],
          bin_color: color,
          category: BIN_TO_CATEGORY[color],
        };
      }
    }
    return { scans, bins: baseBins };
  } catch {
    return createSeedData('local');
  }
}

function saveLocalData(scans: ScanLogRecord[], bins: Record<BinColor, SmartBinState>): void {
  try {
    localStorage.setItem(LOCAL_SCANS_KEY, JSON.stringify(scans));
    localStorage.setItem(LOCAL_BINS_KEY, JSON.stringify(bins));
    localStorage.setItem(LOCAL_SEEDED_KEY, 'true');
  } catch {
    // Ignore storage quota issues in restricted iframes
  }
}

export interface UseEcoSortStoreResult {
  user: User | null;
  authReady: boolean;
  storageMode: 'firestore' | 'local';
  isSyncing: boolean;
  scans: ScanLogRecord[];
  bins: Record<BinColor, SmartBinState>;
  alertBins: SmartBinState[];
  hasDemoData: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  logDetectedItems: (
    items: Array<{
      item: DetectedWasteItem;
      wasOverridden: boolean;
      source: ScanSource;
    }>
  ) => Promise<void>;
  emptyBin: (binColor: BinColor) => Promise<void>;
  resetAllBins: () => Promise<void>;
  clearDemoData: () => Promise<void>;
  restoreDemoData: () => Promise<void>;
}

export function useEcoSortStore(
  notify: (type: 'success' | 'error' | 'warning' | 'info', title: string, description?: string) => void
): UseEcoSortStoreResult {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(!isFirebaseConfigured);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const initialLocal = useMemo(() => loadLocalData(), []);
  const [scans, setScans] = useState<ScanLogRecord[]>(initialLocal.scans);
  const [bins, setBins] = useState<Record<BinColor, SmartBinState>>(initialLocal.bins);
  const cloudSeedCheckedRef = useRef<string | null>(null);

  const storageMode: 'firestore' | 'local' =
    isFirebaseConfigured && user && user.emailVerified ? 'firestore' : 'local';

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }

    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        const local = loadLocalData();
        setScans(local.scans);
        setBins(local.bins);
        cloudSeedCheckedRef.current = null;
      }
    });

    return () => unsub();
  }, []);

  // Seed Firestore once if user signs in and has zero bins/scans
  const ensureCloudInitialized = useCallback(async (uid: string) => {
    if (cloudSeedCheckedRef.current === uid) return;
    cloudSeedCheckedRef.current = uid;

    try {
      const binsQuery = query(collection(db, 'bins'), where('ownerId', '==', uid));
      const scansQuery = query(collection(db, 'scans'), where('ownerId', '==', uid));

      const [binsSnap, scansSnap] = await Promise.all([
        getDocs(binsQuery),
        getDocs(scansQuery),
      ]);

      const alreadyClearedDemo = localStorage.getItem(`${CLOUD_CLEARED_PREFIX}${uid}`) === 'true';

      if (binsSnap.empty && scansSnap.empty && !alreadyClearedDemo) {
        const seed = createSeedData(uid);
        const batch = writeBatch(db);

        for (const color of BIN_ORDER) {
          const bin = seed.bins[color];
          const binDocRef = doc(db, 'bins', `${uid}_${color}`);
          batch.set(binDocRef, {
            ownerId: uid,
            bin_color: color,
            category: BIN_TO_CATEGORY[color],
            fill_level: bin.fill_level,
            item_count: bin.item_count,
            last_emptied_at: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        for (const s of seed.scans) {
          const scanDocId = makeSafeId('seed');
          const scanDocRef = doc(db, 'scans', scanDocId);
          batch.set(scanDocRef, {
            ownerId: uid,
            item_name: clampString(s.item_name, 140),
            material: clampString(s.material, 100),
            category: s.category,
            bin_color: s.bin_color,
            confidence: s.confidence,
            is_contaminated: s.is_contaminated,
            contamination_warning: clampString(s.contamination_warning, 500),
            disposal_steps: s.disposal_steps.slice(0, 4).map((st) => clampString(st, 220)),
            estimated_co2_saved_grams: s.estimated_co2_saved_grams,
            was_overridden: false,
            is_demo: true,
            source: 'seed',
            scannedAtIso: clampString(s.scannedAtIso, 40),
            createdAt: serverTimestamp(),
          });
        }

        await batch.commit();
      } else if (binsSnap.size < 4) {
        // Ensure all 4 bin docs exist
        const existingColors = new Set(binsSnap.docs.map((d) => d.data().bin_color as BinColor));
        const batch = writeBatch(db);
        for (const color of BIN_ORDER) {
          if (!existingColors.has(color)) {
            const binDocRef = doc(db, 'bins', `${uid}_${color}`);
            batch.set(binDocRef, {
              ownerId: uid,
              bin_color: color,
              category: BIN_TO_CATEGORY[color],
              fill_level: 0,
              item_count: 0,
              last_emptied_at: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'bins');
    }
  }, []);

  // Attach real-time Firestore listeners when authenticated
  useEffect(() => {
    if (storageMode !== 'firestore' || !user) return;

    setIsSyncing(true);
    void ensureCloudInitialized(user.uid);

    const scansQuery = query(collection(db, 'scans'), where('ownerId', '==', user.uid));
    const binsQuery = query(collection(db, 'bins'), where('ownerId', '==', user.uid));

    const unsubScans = onSnapshot(
      scansQuery,
      (snapshot) => {
        const nextScans: ScanLogRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          const binColor = (data.bin_color as BinColor) ?? 'Black';
          return {
            id: d.id,
            ownerId: String(data.ownerId ?? user.uid),
            item_name: String(data.item_name ?? 'Waste Item'),
            material: String(data.material ?? 'Unknown'),
            category: BIN_TO_CATEGORY[binColor] ?? 'General / Non-Recyclable',
            bin_color: binColor,
            confidence: Number(data.confidence ?? 0),
            is_contaminated: Boolean(data.is_contaminated),
            contamination_warning: String(data.contamination_warning ?? ''),
            disposal_steps: Array.isArray(data.disposal_steps)
              ? data.disposal_steps.map(String)
              : [],
            estimated_co2_saved_grams: Number(data.estimated_co2_saved_grams ?? 0),
            was_overridden: Boolean(data.was_overridden),
            is_demo: Boolean(data.is_demo),
            source: (data.source as ScanSource) ?? 'upload',
            scannedAtIso: String(data.scannedAtIso ?? new Date().toISOString()),
          };
        });

        nextScans.sort((a, b) => b.scannedAtIso.localeCompare(a.scannedAtIso));
        setScans(nextScans);
        setIsSyncing(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'scans');
      }
    );

    const unsubBins = onSnapshot(
      binsQuery,
      (snapshot) => {
        const nextBins = createInitialEmptyBins();
        snapshot.docs.forEach((d) => {
          const data = d.data();
          const color = data.bin_color as BinColor;
          if (color && nextBins[color]) {
            nextBins[color] = {
              bin_color: color,
              category: BIN_TO_CATEGORY[color],
              fill_level: Math.max(0, Math.min(100, Number(data.fill_level ?? 0))),
              item_count: Math.max(0, Number(data.item_count ?? 0)),
              last_emptied_at: String(data.last_emptied_at ?? ''),
            };
          }
        });
        setBins(nextBins);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'bins');
      }
    );

    return () => {
      unsubScans();
      unsubBins();
    };
  }, [storageMode, user, ensureCloudInitialized]);

  const signInWithGoogle = useCallback(async () => {
    if (!isFirebaseConfigured) {
      notify('warning', 'Firebase unavailable', 'Running in local browser storage mode.');
      return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
      notify('success', 'Signed in with Google', 'Scans and virtual smart bins are now synced to Cloud Firestore.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in was cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        notify('error', 'Sign-in failed', msg);
      }
    }
  }, [notify]);

  const signOutUser = useCallback(async () => {
    try {
      await signOut(auth);
      notify('info', 'Signed out', 'Switched back to local browser storage.');
    } catch (error) {
      notify('error', 'Sign-out failed', error instanceof Error ? error.message : 'Please try again.');
    }
  }, [notify]);

  const logDetectedItems = useCallback(
    async (
      entries: Array<{
        item: DetectedWasteItem;
        wasOverridden: boolean;
        source: ScanSource;
      }>
    ) => {
      if (entries.length === 0) return;
      const nowIso = new Date().toISOString();

      // Calculate new bin totals per color (+10% fill per item, capped at 100%)
      const binDeltas: Record<BinColor, number> = { Green: 0, Blue: 0, Red: 0, Black: 0 };
      const sanitizedRecords = entries.map(({ item, wasOverridden, source }) => {
        const binColor = CATEGORY_TO_BIN[item.category] ?? item.bin_color ?? 'Black';
        const category = BIN_TO_CATEGORY[binColor];
        binDeltas[binColor] += 1;

        return {
          id: makeSafeId('scan'),
          ownerId: user?.uid ?? 'local',
          item_name: clampString(item.item_name || 'Waste Item', 140),
          material: clampString(item.material || 'Mixed Material', 100),
          category,
          bin_color: binColor,
          confidence: Math.max(0, Math.min(100, Math.round(Number(item.confidence) || 0))),
          is_contaminated: Boolean(item.is_contaminated),
          contamination_warning: item.is_contaminated
            ? clampString(item.contamination_warning || '', 500)
            : '',
          disposal_steps: (item.disposal_steps || [])
            .slice(0, 4)
            .map((step) => clampString(step, 220)),
          estimated_co2_saved_grams: Math.max(
            0,
            Math.min(50000, Math.round(Number(item.estimated_co2_saved_grams) || 0))
          ),
          was_overridden: Boolean(wasOverridden),
          is_demo: false,
          source,
          scannedAtIso: nowIso,
        } satisfies ScanLogRecord;
      });

      if (storageMode === 'firestore' && user) {
        try {
          const batch = writeBatch(db);
          for (const rec of sanitizedRecords) {
            const scanRef = doc(db, 'scans', rec.id);
            batch.set(scanRef, {
              ...rec,
              ownerId: user.uid,
              createdAt: serverTimestamp(),
            });
          }

          for (const color of BIN_ORDER) {
            const addedCount = binDeltas[color];
            if (addedCount > 0) {
              const current = bins[color];
              const nextFill = Math.min(100, current.fill_level + addedCount * 10);
              const nextCount = current.item_count + addedCount;
              const binRef = doc(db, 'bins', `${user.uid}_${color}`);
              batch.update(binRef, {
                fill_level: nextFill,
                item_count: nextCount,
                updatedAt: serverTimestamp(),
              });
            }
          }

          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, 'scans');
        }
      } else {
        const nextScans = [...sanitizedRecords, ...scans];
        const nextBins: Record<BinColor, SmartBinState> = { ...bins };
        for (const color of BIN_ORDER) {
          const addedCount = binDeltas[color];
          if (addedCount > 0) {
            nextBins[color] = {
              ...nextBins[color],
              fill_level: Math.min(100, nextBins[color].fill_level + addedCount * 10),
              item_count: nextBins[color].item_count + addedCount,
            };
          }
        }
        setScans(nextScans);
        setBins(nextBins);
        saveLocalData(nextScans, nextBins);
      }

      // Check if any touched bin crossed >= 80%
      const newlyFullBins = BIN_ORDER.filter((color) => {
        const added = binDeltas[color];
        if (added === 0) return false;
        const nextFill = Math.min(100, bins[color].fill_level + added * 10);
        return nextFill >= 80;
      });

      if (newlyFullBins.length > 0) {
        notify(
          'warning',
          `Bin Alert: ${newlyFullBins.join(', ')} Bin Needs Emptying`,
          'Fill level reached 80% or higher. Visit Smart Bins to empty.'
        );
      } else {
        notify(
          'success',
          sanitizedRecords.length === 1
            ? `Logged to ${sanitizedRecords[0].bin_color} Bin`
            : `Logged ${sanitizedRecords.length} items to Smart Bins`,
          sanitizedRecords.length === 1
            ? `${sanitizedRecords[0].item_name} added (+10% fill).`
            : 'Virtual smart bin fill levels and analytics updated.'
        );
      }
    },
    [bins, notify, scans, storageMode, user]
  );

  const emptyBin = useCallback(
    async (binColor: BinColor) => {
      const nowIso = new Date().toISOString();
      if (storageMode === 'firestore' && user) {
        try {
          const batch = writeBatch(db);
          const binRef = doc(db, 'bins', `${user.uid}_${binColor}`);
          batch.update(binRef, {
            fill_level: 0,
            item_count: 0,
            last_emptied_at: nowIso,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `bins/${user.uid}_${binColor}`);
        }
      } else {
        const nextBins: Record<BinColor, SmartBinState> = {
          ...bins,
          [binColor]: {
            ...bins[binColor],
            fill_level: 0,
            item_count: 0,
            last_emptied_at: nowIso,
          },
        };
        setBins(nextBins);
        saveLocalData(scans, nextBins);
      }
      notify('success', `${binColor} Bin emptied`, 'Fill level reset to 0%.');
    },
    [bins, notify, scans, storageMode, user]
  );

  const resetAllBins = useCallback(async () => {
    const nowIso = new Date().toISOString();
    if (storageMode === 'firestore' && user) {
      try {
        const batch = writeBatch(db);
        for (const color of BIN_ORDER) {
          const binRef = doc(db, 'bins', `${user.uid}_${color}`);
          batch.update(binRef, {
            fill_level: 0,
            item_count: 0,
            last_emptied_at: nowIso,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, 'bins');
      }
    } else {
      const nextBins = createInitialEmptyBins();
      for (const color of BIN_ORDER) {
        nextBins[color].last_emptied_at = nowIso;
      }
      setBins(nextBins);
      saveLocalData(scans, nextBins);
    }
    notify('info', 'All Smart Bins reset', 'All four virtual bins are back at 0% capacity.');
  }, [notify, scans, storageMode, user]);

  const clearDemoData = useCallback(async () => {
    const demoScans = scans.filter((s) => s.is_demo);
    const remainingScans = scans.filter((s) => !s.is_demo);

    // Recalculate bin counts from remaining non-demo scans
    const recalculated = createInitialEmptyBins();
    for (const s of remainingScans) {
      const b = recalculated[s.bin_color];
      b.item_count += 1;
      b.fill_level = Math.min(100, b.fill_level + 10);
    }

    if (storageMode === 'firestore' && user) {
      try {
        const batch = writeBatch(db);
        for (const demo of demoScans) {
          batch.delete(doc(db, 'scans', demo.id));
        }
        for (const color of BIN_ORDER) {
          const binRef = doc(db, 'bins', `${user.uid}_${color}`);
          batch.update(binRef, {
            fill_level: recalculated[color].fill_level,
            item_count: recalculated[color].item_count,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        localStorage.setItem(`${CLOUD_CLEARED_PREFIX}${user.uid}`, 'true');
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, 'scans');
      }
    } else {
      setScans(remainingScans);
      setBins(recalculated);
      saveLocalData(remainingScans, recalculated);
    }

    notify(
      'info',
      'Demo data cleared',
      remainingScans.length > 0
        ? `Removed ${demoScans.length} sample scans while keeping your ${remainingScans.length} real scans.`
        : 'All pre-seeded sample scans have been removed.'
    );
  }, [notify, scans, storageMode, user]);

  const restoreDemoData = useCallback(async () => {
    const ownerId = user?.uid ?? 'local';
    const seed = createSeedData(ownerId);

    if (storageMode === 'firestore' && user) {
      try {
        const batch = writeBatch(db);
        for (const s of seed.scans) {
          const scanDocRef = doc(db, 'scans', makeSafeId('seed'));
          batch.set(scanDocRef, {
            ownerId: user.uid,
            item_name: clampString(s.item_name, 140),
            material: clampString(s.material, 100),
            category: s.category,
            bin_color: s.bin_color,
            confidence: s.confidence,
            is_contaminated: s.is_contaminated,
            contamination_warning: clampString(s.contamination_warning, 500),
            disposal_steps: s.disposal_steps.slice(0, 4).map((st) => clampString(st, 220)),
            estimated_co2_saved_grams: s.estimated_co2_saved_grams,
            was_overridden: false,
            is_demo: true,
            source: 'seed',
            scannedAtIso: clampString(s.scannedAtIso, 40),
            createdAt: serverTimestamp(),
          });
        }

        for (const color of BIN_ORDER) {
          const current = bins[color];
          const added = seed.bins[color].item_count;
          const binRef = doc(db, 'bins', `${user.uid}_${color}`);
          batch.update(binRef, {
            fill_level: Math.min(100, current.fill_level + added * 10),
            item_count: current.item_count + added,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        localStorage.removeItem(`${CLOUD_CLEARED_PREFIX}${user.uid}`);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'scans');
      }
    } else {
      const nextScans = [...scans, ...seed.scans].sort((a, b) =>
        b.scannedAtIso.localeCompare(a.scannedAtIso)
      );
      const nextBins = { ...bins };
      for (const color of BIN_ORDER) {
        const added = seed.bins[color].item_count;
        nextBins[color] = {
          ...nextBins[color],
          fill_level: Math.min(100, nextBins[color].fill_level + added * 10),
          item_count: nextBins[color].item_count + added,
        };
      }
      setScans(nextScans);
      setBins(nextBins);
      saveLocalData(nextScans, nextBins);
    }

    notify('success', 'Sample demo data loaded', 'Added 6 sample historical scans.');
  }, [bins, notify, scans, storageMode, user]);

  const alertBins = useMemo(
    () => BIN_ORDER.map((c) => bins[c]).filter((b) => b.fill_level >= 80),
    [bins]
  );

  const hasDemoData = useMemo(() => scans.some((s) => s.is_demo), [scans]);

  return {
    user,
    authReady,
    storageMode,
    isSyncing,
    scans,
    bins,
    alertBins,
    hasDemoData,
    signInWithGoogle,
    signOutUser,
    logDetectedItems,
    emptyBin,
    resetAllBins,
    clearDemoData,
    restoreDemoData,
  };
}
