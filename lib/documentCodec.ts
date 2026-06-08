export type DocumentPayload = {
  filename: string;
  mime: string;
  bytes: Uint8Array;
};

export function encodeDocument(payload: DocumentPayload): Uint8Array {
  const headerJson = JSON.stringify({
    filename: payload.filename,
    mime: payload.mime,
  });
  const headerBytes = new TextEncoder().encode(headerJson);
  const out = new Uint8Array(4 + headerBytes.length + payload.bytes.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, headerBytes.length, false);
  out.set(headerBytes, 4);
  out.set(payload.bytes, 4 + headerBytes.length);
  return out;
}

export function parseDocumentBytes(bytes: Uint8Array): DocumentPayload | null {
  if (bytes.length < 4) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLen = view.getUint32(0, false);
  if (headerLen <= 0 || 4 + headerLen > bytes.length) return null;
  try {
    const headerJson = new TextDecoder("utf-8", { fatal: true }).decode(
      bytes.subarray(4, 4 + headerLen),
    );
    const header = JSON.parse(headerJson) as {
      filename?: unknown;
      mime?: unknown;
    };
    if (
      typeof header.filename !== "string" ||
      typeof header.mime !== "string"
    ) {
      return null;
    }
    return {
      filename: header.filename,
      mime: header.mime,
      bytes: bytes.subarray(4 + headerLen),
    };
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
