import * as fs from "node:fs/promises";

export interface FlacSeekPoint {
  sample: number;
  offset: number;
  frames: number;
}

export interface FlacSeekInfo {
  sampleRate: number;
  metadataEnd: number;
  points: FlacSeekPoint[];
}

/** Read only the FLAC metadata needed for byte-range seeking. */
export async function readFlacSeekInfo(filePath: string): Promise<FlacSeekInfo | null> {
  const handle = await fs.open(filePath, "r").catch(() => null);
  if (!handle) return null;
  try {
    const head = Buffer.alloc(65536);
    const { bytesRead } = await handle.read(head, 0, head.length, 0);
    if (bytesRead < 8 || head.toString("ascii", 0, 4) !== "fLaC") return null;
    let pos = 4;
    let sampleRate = 0;
    let metadataEnd = 0;
    const points: FlacSeekPoint[] = [];
    while (pos + 4 <= bytesRead) {
      const header = head[pos];
      const last = (header & 0x80) !== 0;
      const type = header & 0x7f;
      const length = head.readUIntBE(pos + 1, 3);
      const body = pos + 4;
      if (body + length > bytesRead) break;
      if (type === 0 && length >= 18) {
        const sampleRateBits = head.readUIntBE(body + 10, 3);
        sampleRate = sampleRateBits >>> 4;
      }
      if (type === 3) {
        for (let i = 0; i + 18 <= length; i += 18) {
          const p = body + i;
          const sample = Number(head.readBigUInt64BE(p));
          const offset = Number(head.readBigUInt64BE(p + 8));
          const frames = head.readUInt16BE(p + 16);
          if (sample !== 0xffffffffffffffff) points.push({ sample, offset, frames });
        }
      }
      pos = body + length;
      metadataEnd = pos;
      if (last) break;
    }
    if (!sampleRate || !metadataEnd) return null;
    return { sampleRate, metadataEnd, points };
  } finally {
    await handle.close().catch(() => undefined);
  }
}
