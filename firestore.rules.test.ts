/**
 * Firestore Security Rules Specification Tests ("Dirty Dozen" Payloads)
 * Designed for @firebase/rules-unit-testing against firestore.rules.
 * Each test case verifies that adversarial payloads result in PERMISSION_DENIED.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on /scans',
    operation: 'get',
    path: '/scans/scan_01',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email write on /scans',
    operation: 'create',
    path: '/scans/scan_01',
    auth: { uid: 'user_a', email_verified: false },
    payload: { ownerId: 'user_a', item_name: 'Bottle' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity spoofing ownerId mismatch',
    operation: 'create',
    path: '/scans/scan_02',
    auth: { uid: 'attacker_uid', email_verified: true },
    payload: { ownerId: 'victim_uid', item_name: 'Plastic Bottle' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow ghost field injection (isAdmin)',
    operation: 'create',
    path: '/scans/scan_03',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      ownerId: 'user_a',
      item_name: 'PET Bottle',
      material: 'Plastic',
      category: 'Dry / Recyclable',
      bin_color: 'Blue',
      confidence: 95,
      is_contaminated: false,
      contamination_warning: '',
      disposal_steps: ['Rinse bottle', 'Flatten before recycling'],
      estimated_co2_saved_grams: 45,
      was_overridden: false,
      is_demo: false,
      source: 'upload',
      scannedAtIso: '2026-11-29T10:00:00.000Z',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'ID poisoning with oversized invalid scanId',
    operation: 'create',
    path: `/scans/${'a'.repeat(200)}$bad!`,
    auth: { uid: 'user_a', email_verified: true },
    payload: { ownerId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Client-forged createdAt timestamp',
    operation: 'create',
    path: '/scans/scan_04',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      ownerId: 'user_a',
      createdAt: '2020-01-01T00:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Array overflow and non-string element poisoning',
    operation: 'create',
    path: '/scans/scan_05',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      ownerId: 'user_a',
      disposal_steps: [123, 'step2', 'step3', 'step4', 'step5'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Mismatched bin_color and category',
    operation: 'create',
    path: '/scans/scan_06',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      ownerId: 'user_a',
      bin_color: 'Blue',
      category: 'Hazardous / E-Waste',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Update attempt on immutable /scans audit log',
    operation: 'update',
    path: '/scans/scan_01',
    auth: { uid: 'user_a', email_verified: true },
    payload: { confidence: 100 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Value poisoning fill_level > 100 on /bins',
    operation: 'update',
    path: '/bins/user_a_Blue',
    auth: { uid: 'user_a', email_verified: true },
    payload: { fill_level: 9999, item_count: 10 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Immortal field mutation (ownerId / bin_color) on /bins',
    operation: 'update',
    path: '/bins/user_a_Blue',
    auth: { uid: 'user_a', email_verified: true },
    payload: { ownerId: 'other_user', bin_color: 'Red' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unscoped collection list query on /scans',
    operation: 'list',
    path: '/scans',
    auth: { uid: 'user_a', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
