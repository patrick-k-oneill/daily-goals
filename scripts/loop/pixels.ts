import { inflateSync } from 'node:zlib';

const FAINT = 12;
const STRAY_PIXELS = 24;

type Picture = { width: number; height: number; channels: number; bytes: Buffer };

function nearest(left: number, up: number, corner: number): number {
  const guess = left + up - corner;
  const [toLeft, toUp, toCorner] = [left, up, corner].map((value) => Math.abs(guess - value)) as [
    number,
    number,
    number,
  ];
  if (toLeft <= toUp && toLeft <= toCorner) return left;
  return toUp <= toCorner ? up : corner;
}

export function readPng(file: Buffer): Picture {
  const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
  const channels = file[25] === 6 ? 4 : 3;
  const parts: Buffer[] = [];
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at);
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') {
      parts.push(file.subarray(at + 8, at + 8 + length));
    }
    at += length + 12;
  }
  const packed = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const bytes = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = packed[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const here = y * stride + x;
      const left = x >= channels ? bytes[here - channels]! : 0;
      const up = y > 0 ? bytes[here - stride]! : 0;
      const corner = x >= channels && y > 0 ? bytes[here - stride - channels]! : 0;
      const guess = [0, left, up, (left + up) >> 1, nearest(left, up, corner)][filter!]!;
      bytes[here] = packed[y * (stride + 1) + 1 + x]! + guess;
    }
  }
  return { width, height, channels, bytes };
}

export function looksSame(before: Buffer, after: Buffer): boolean {
  if (before.equals(after)) return true;
  const [a, b] = [readPng(before), readPng(after)];
  if (a.width !== b.width || a.height !== b.height || a.channels !== b.channels) return false;
  let strays = 0;
  for (let at = 0; at < a.bytes.length; at += a.channels) {
    const isFar = [0, 1, 2].some((c) => Math.abs(a.bytes[at + c]! - b.bytes[at + c]!) > FAINT);
    if (isFar) strays += 1;
    if (strays > STRAY_PIXELS) return false;
  }
  return true;
}
