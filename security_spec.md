# EcoSort AI — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Strict Ownership Isolation**: Every `/scans/{scanId}` and `/bins/{binId}` document MUST contain `ownerId == request.auth.uid`. No user may read, list, update, or delete another user's scans or smart bins.
2. **Verified Identity Gate**: All write operations (`create`, `update`, `delete`) MUST require `request.auth != null && request.auth.token.email_verified == true`.
3. **Deterministic Bin Keying**: A SmartBin document ID MUST strictly match `request.auth.uid + '_' + incoming().bin_color`, preventing duplicate or orphaned virtual bins.
4. **Category-Bin Color Consistency**: `bin_color` and `category` MUST always align (`Green` <-> `Wet / Biodegradable`, `Blue` <-> `Dry / Recyclable`, `Red` <-> `Hazardous / E-Waste`, `Black` <-> `General / Non-Recyclable`).
5. **Immutable Audit Logs**: `/scans/{scanId}` documents are append-only (`allow update: if false;`) and require `createdAt == request.time`.
6. **Bounded Payloads & Anti-DoW**: All strings, arrays, numbers, and document IDs are strictly bounded (`isValidId`, `.size()`, numeric ranges `0..100` for confidence and fill level).
7. **Zero PII Storage**: Neither `/scans` nor `/bins` stores email addresses, phone numbers, or physical addresses.
8. **Secure List Queries**: `allow list` strictly evaluates `resource.data.ownerId == request.auth.uid` with zero `get()` or `exists()` calls.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Adversarial Payload / Action | Expected Result |
|---|--------------|-------------|-----------------------------|-----------------|
| 1 | Unauthenticated Read | `/scans/scan_01` | `get` with `auth = null` | `PERMISSION_DENIED` |
| 2 | Unverified Email Write | `/scans/scan_01` | `create` with `email_verified: false` | `PERMISSION_DENIED` |
| 3 | Identity Spoofing | `/scans/scan_02` | `create` with `ownerId: "victim_uid"` while signed in as `"attacker_uid"` | `PERMISSION_DENIED` |
| 4 | Shadow / Ghost Field Injection | `/scans/scan_03` | `create` with valid fields + `isAdmin: true` | `PERMISSION_DENIED` |
| 5 | ID Poisoning (1.5KB Junk ID) | `/scans/aaa...1500chars` | `create` with invalid/oversized `scanId` | `PERMISSION_DENIED` |
| 6 | Timestamp Forgery | `/scans/scan_04` | `create` with client-supplied past `createdAt` instead of `request.time` | `PERMISSION_DENIED` |
| 7 | Array Overflow / Type Poisoning | `/scans/scan_05` | `create` with `disposal_steps: [123, "a", "b", "c", "d", "e"]` | `PERMISSION_DENIED` |
| 8 | Category/Bin Color Mismatch | `/scans/scan_06` | `create` with `bin_color: "Blue"` and `category: "Hazardous / E-Waste"` | `PERMISSION_DENIED` |
| 9 | Immutable Log Tampering | `/scans/scan_01` | `update` modifying `confidence` or `item_name` | `PERMISSION_DENIED` |
| 10 | Value Poisoning on Bin Update | `/bins/uid_Blue` | `update` setting `fill_level: 9999` or `fill_level: "full"` | `PERMISSION_DENIED` |
| 11 | Immortal Field Mutation | `/bins/uid_Blue` | `update` changing `ownerId` or `bin_color` or `createdAt` | `PERMISSION_DENIED` |
| 12 | Unscoped Collection Scraping | `/scans` | `list` query without `where('ownerId', '==', uid)` | `PERMISSION_DENIED` |
