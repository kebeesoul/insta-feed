import { describe, expect, it } from "vitest";
import { containBox, coverCrop, coverElementStyle, evenCrop } from "@/lib/geometry";

describe("coverCrop", () => {
  it("crops a 16:9 source horizontally to fill 9:16", () => {
    const crop = coverCrop(1920, 1080, 1080, 1920);
    // full height kept, width cropped to 9:16 of the height
    expect(crop.cropH).toBeCloseTo(1080);
    expect(crop.cropW).toBeCloseTo(1080 * (1080 / 1920), 3);
    expect(crop.cropX).toBeCloseTo((1920 - crop.cropW) / 2);
    expect(crop.cropY).toBeCloseTo(0);
  });

  it("is a no-op window for a source that already matches the target", () => {
    const crop = coverCrop(1080, 1920, 1080, 1920);
    expect(crop).toEqual({ cropX: 0, cropY: 0, cropW: 1080, cropH: 1920 });
  });

  it("zoom shrinks the crop window around the center", () => {
    const base = coverCrop(1080, 1920, 1080, 1920);
    const zoomed = coverCrop(1080, 1920, 1080, 1920, 2);
    expect(zoomed.cropW).toBeCloseTo(base.cropW / 2);
    expect(zoomed.cropH).toBeCloseTo(base.cropH / 2);
    expect(zoomed.cropX).toBeCloseTo(1080 / 4);
  });

  it("offset pans within head-room and clamps at edges", () => {
    const left = coverCrop(1920, 1080, 1080, 1920, 1, -1, 0);
    expect(left.cropX).toBe(0);
    const right = coverCrop(1920, 1080, 1080, 1920, 1, 1, 0);
    expect(right.cropX + right.cropW).toBeCloseTo(1920);
  });

  it("crop window never exceeds the source", () => {
    const crop = coverCrop(640, 480, 1080, 1920, 1, 0.5, -0.3);
    expect(crop.cropW).toBeLessThanOrEqual(640);
    expect(crop.cropH).toBeLessThanOrEqual(480);
    expect(crop.cropX).toBeGreaterThanOrEqual(0);
    expect(crop.cropY).toBeGreaterThanOrEqual(0);
  });
});

describe("containBox", () => {
  it("letterboxes a 16:9 source inside 9:16", () => {
    const box = containBox(1920, 1080, 1080, 1920);
    expect(box.w).toBeCloseTo(1080);
    expect(box.h).toBeCloseTo(1080 * (1080 / 1920), 3);
    expect(box.x).toBeCloseTo(0);
    expect(box.y).toBeCloseTo((1920 - box.h) / 2);
  });
});

describe("evenCrop", () => {
  it("rounds down to even dimensions and integer offsets", () => {
    const crop = evenCrop({ cropX: 10.7, cropY: 3.2, cropW: 607.9, cropH: 1079.5 });
    expect(crop.cropW % 2).toBe(0);
    expect(crop.cropH % 2).toBe(0);
    expect(Number.isInteger(crop.cropX)).toBe(true);
    expect(Number.isInteger(crop.cropY)).toBe(true);
  });
});

describe("coverElementStyle", () => {
  it("positions the element so the crop window aligns with the box", () => {
    const s = coverElementStyle(1920, 1080, 540, 960, { zoom: 1, offsetX: 0, offsetY: 0 });
    // element height should equal box height (16:9 in 9:16 → height-bound)
    expect(s.height).toBeCloseTo(960);
    expect(s.top).toBeCloseTo(0);
    // horizontally centered: left offset centers the overflow
    expect(s.left).toBeCloseTo((540 - s.width) / 2, 1);
  });
});
