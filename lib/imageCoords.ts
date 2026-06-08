export const DEFAULT_OFFSET_COUNT = 128;

export function selectRandomOffsets(
  fileLength: number,
  count: number = DEFAULT_OFFSET_COUNT,
): number[] {
  if (!Number.isFinite(fileLength) || fileLength <= 0) {
    throw new Error("fileLength must be a positive integer");
  }
  if (count < 0) {
    throw new Error("count must be non-negative");
  }
  // Each offset N must allow reading 4 bytes: N, N+1, N+2, N+3.
  const capacity = Math.max(0, Math.floor(fileLength) - 3);
  if (count > capacity) {
    throw new Error(
      `Cannot pick ${count} distinct offsets from a file of ${fileLength} bytes`,
    );
  }

  const offsets: number[] = [];
  const seen = new Set<number>();

  while (offsets.length < count) {
    const offset = Math.floor(Math.random() * capacity);
    if (seen.has(offset)) continue;
    seen.add(offset);
    offsets.push(offset);
  }

  return offsets;
}
