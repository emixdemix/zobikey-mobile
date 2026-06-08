// Steganography-style cipher. Each input nibble (4 bits) is encoded against
// 4 consecutive raw bytes of the cover file (sampled at the picked offsets,
// treated as if they were RGBA). The original RGB channels are decremented
// by amounts that sum to the nibble value, and the resulting modified pixel
// is stored as a packed RGBA number. The file itself is never modified, both
// encrypt and decrypt read the SAME source bytes; the decoder recovers the
// nibble by subtracting the modified value from the original.
//
// Output length is max(bytes.length * 2, captured.length). Short inputs are
// padded with 0xff "sentinel nibbles" so the output is at least
// captured.length entries; long inputs wrap around the captured array
// (slot i % captured.length for nibble i) and produce a longer output. The
// decoder skips sentinels and applies the same modulo wrap to recover the
// original bytes.

type RGBA = { r: number; g: number; b: number; a: number };

const SENTINEL = 0xff;

function encodeNibble(value: number, original: RGBA): RGBA {
  const min = Math.floor(value / 3);
  return {
    r: (original.r - min) & 0xff,
    g: (original.g - min) & 0xff,
    b: (original.b - (value - 2 * min)) & 0xff,
    a: original.a,
  };
}

function decodeNibble(original: RGBA, modified: RGBA): number {
  let dr = original.r - modified.r;
  let dg = original.g - modified.g;
  let db = original.b - modified.b;
  if (dr < 0) dr += 256;
  if (dg < 0) dg += 256;
  if (db < 0) db += 256;
  return dr + dg + db;
}

function packRGBA(p: RGBA): number {
  return ((p.r << 24) | (p.g << 16) | (p.b << 8) | p.a) >>> 0;
}

function unpackRGBA(rgba: number): RGBA {
  return {
    r: (rgba >>> 24) & 0xff,
    g: (rgba >>> 16) & 0xff,
    b: (rgba >>> 8) & 0xff,
    a: rgba & 0xff,
  };
}

/**
 * Read 4 raw bytes at each offset N, treating the slice as RGBA, and return
 * them packed as 32-bit numbers. The result is small (4 bytes per offset)
 * and can be persisted, so callers don't have to keep the full file in
 * memory between encrypt and decrypt.
 */
export function captureRGBAs(
  fileBytes: Uint8Array,
  offsets: number[],
): number[] {
  return offsets.map((offset) =>
    packRGBA({
      r: fileBytes[offset],
      g: fileBytes[offset + 1],
      b: fileBytes[offset + 2],
      a: fileBytes[offset + 3],
    }),
  );
}

export function encrypt(
  bytes: Uint8Array,
  capturedRGBAs: number[],
): number[] {
  if (capturedRGBAs.length === 0) {
    throw new Error("encrypt: capturedRGBAs must be non-empty");
  }

  const realNibbles = bytes.length * 2;
  const totalSlots = Math.max(realNibbles, capturedRGBAs.length);

  const holder = new Uint8Array(totalSlots);
  for (let i = 0; i < bytes.length; i++) {
    holder[i * 2] = (bytes[i] >> 4) & 0x0f;
    holder[i * 2 + 1] = bytes[i] & 0x0f;
  }
  for (let i = realNibbles; i < totalSlots; i++) {
    holder[i] = SENTINEL;
  }

  const out: number[] = new Array(totalSlots);
  for (let i = 0; i < totalSlots; i++) {
    const original = unpackRGBA(capturedRGBAs[i % capturedRGBAs.length]);
    out[i] = packRGBA(encodeNibble(holder[i], original));
  }
  return out;
}

export function decrypt(
  encrypted: number[],
  capturedRGBAs: number[],
): Uint8Array {
  if (capturedRGBAs.length === 0) {
    throw new Error("decrypt: capturedRGBAs must be non-empty");
  }

  const realNibbles: number[] = [];
  for (let i = 0; i < encrypted.length; i++) {
    const original = unpackRGBA(capturedRGBAs[i % capturedRGBAs.length]);
    const modified = unpackRGBA(encrypted[i]);
    const value = decodeNibble(original, modified);
    if (value === SENTINEL) continue;
    realNibbles.push(value);
  }

  if (realNibbles.length % 2 !== 0) {
    throw new Error("decrypt: recovered an odd number of nibbles");
  }

  const out = new Uint8Array(realNibbles.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = ((realNibbles[i * 2] & 0x0f) << 4) | (realNibbles[i * 2 + 1] & 0x0f);
  }
  return out;
}
