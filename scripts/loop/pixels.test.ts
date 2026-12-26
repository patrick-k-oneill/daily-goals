import { deflateSync } from 'node:zlib';
import { looksSame, readPng } from './pixels.ts';

const SIDE = 20;

function chunk(name: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, Buffer.from(name, 'latin1'), data, Buffer.alloc(4)]);
}

function png(shade: (x: number, y: number) => number, filter: 0 | 1 = 0): Buffer {
  const header = Buffer.from([0, 0, 0, SIDE, 0, 0, 0, SIDE, 8, 2, 0, 0, 0]);
  const rows = Array.from({ length: SIDE }, (_row, y) => {
    const line = Array.from({ length: SIDE }, (_pixel, x) => shade(x, y));
    const stored = filter === 0 ? line : line.map((value, x) => value - (line[x - 1] ?? 0));
    return [filter, ...stored.flatMap((value) => [value & 255, value & 255, value & 255])];
  });
  const pixels = chunk('IDAT', deflateSync(Buffer.from(rows.flat())));
  return Buffer.concat([Buffer.alloc(8), chunk('IHDR', header), pixels]);
}

describe('looksSame', () => {
  const plain = png(() => 200);

  it('reads a filtered picture back to the same pixels', () => {
    const slope = (x: number, y: number) => x * 3 + y;
    expect(readPng(png(slope, 1)).bytes.equals(readPng(png(slope)).bytes)).toBe(true);
  });

  it('forgives a shade and a few stray pixels', () => {
    expect(
      looksSame(
        plain,
        png(() => 201),
      ),
    ).toBe(true);
    expect(
      looksSame(
        plain,
        png((x, y) => (x === 3 && y < 4 ? 0 : 200)),
      ),
    ).toBe(true);
  });

  it('sees a small thing that moved or changed color', () => {
    expect(
      looksSame(
        plain,
        png((x, y) => (x < 6 && y < 6 ? 120 : 200)),
      ),
    ).toBe(false);
  });
});
