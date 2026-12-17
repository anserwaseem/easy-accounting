/**
 * platform-free mix into 32 hex chars (not a cryptographic hash — only needs
 * stable, low-collision ids across devices rebuilding the same buybacks).
 */
const stableHex32 = (input: string): string => {
  const bytes = new Array<number>(16).fill(0);
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    const j = i % 16;
    bytes[j] = (bytes[j] + c + i * 31) & 0xff;
    bytes[(j + 7) % 16] ^= (c * 17 + bytes[j]) & 0xff;
  }
  for (let round = 0; round < 3; round += 1) {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] =
        (bytes[i] ^ ((bytes[(i + 3) % 16] * (13 + round) + i + round) & 0xff)) &
        0xff;
    }
  }
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
};

/**
 * deterministic uuid for a rebuilt purchase / purchase_return movement so every
 * device that runs the heal migration lands on the same row identity and sync
 * does not duplicate buybacks.
 */
export const deterministicVendorStockMovementUuid = (parts: {
  invoiceUuid: string;
  vendorAccountId: number;
  headInventoryId: number;
  quantityDelta: number;
  date: string;
  movementType: 'purchase' | 'purchase_return';
  lineOrdinal: number;
}): string => {
  const payload = [
    parts.invoiceUuid,
    String(parts.vendorAccountId),
    String(parts.headInventoryId),
    String(parts.quantityDelta),
    parts.date,
    parts.movementType,
    String(parts.lineOrdinal),
  ].join('|');
  const hash = stableHex32(payload);
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `5${hash.slice(13, 16)}`,
    hash.slice(16, 20),
    hash.slice(20, 32),
  ].join('-');
};
