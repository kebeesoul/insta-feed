import { describe, expect, it } from "vitest";
import { buildBackgroundFilter, buildRenderArgs, type EncoderChoice } from "@/lib/server/ffmpeg";
import type { Background } from "@/lib/schemas";

const bg = (patch: Partial<Background> = {}): Background => ({
  assetId: "asset_x",
  fit: "cover",
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  color: "#000000",
  ...patch,
});

const libx264: EncoderChoice = {
  name: "libx264",
  videoArgs: ({ mode }) => ["-c:v", "libx264", "-preset", mode === "quality" ? "medium" : "veryfast"],
};

describe("buildBackgroundFilter", () => {
  it("skips crop and scale entirely when source matches target (no-op fast path)", () => {
    const filter = buildBackgroundFilter({ srcW: 1080, srcH: 1920, outW: 1080, outH: 1920, background: bg() });
    expect(filter).toBe("[0:v]null[bg]");
  });

  it("crops before scaling for cover fit (fewer pixels through the scaler)", () => {
    const filter = buildBackgroundFilter({ srcW: 3840, srcH: 2160, outW: 1080, outH: 1920, background: bg() });
    const cropIdx = filter.indexOf("crop=");
    const scaleIdx = filter.indexOf("scale=");
    expect(cropIdx).toBeGreaterThan(-1);
    expect(scaleIdx).toBeGreaterThan(cropIdx);
    expect(filter).toContain("scale=1080:1920:flags=lanczos");
  });

  it("produces even crop dimensions", () => {
    const filter = buildBackgroundFilter({ srcW: 1919, srcH: 1079, outW: 1080, outH: 1920, background: bg() });
    const m = /crop=(\d+):(\d+):/.exec(filter);
    expect(m).not.toBeNull();
    if (m) {
      expect(Number(m[1]) % 2).toBe(0);
      expect(Number(m[2]) % 2).toBe(0);
    }
  });

  it("pads with the chosen color for contain-color", () => {
    const filter = buildBackgroundFilter({
      srcW: 1920, srcH: 1080, outW: 1080, outH: 1350,
      background: bg({ fit: "contain-color", color: "#112233" }),
    });
    expect(filter).toContain("pad=1080:1350");
    expect(filter).toContain("color=0x112233");
  });

  it("builds the split/blur graph for contain-blur", () => {
    const filter = buildBackgroundFilter({
      srcW: 1920, srcH: 1080, outW: 1080, outH: 1920,
      background: bg({ fit: "contain-blur" }),
    });
    expect(filter).toContain("split=2");
    expect(filter).toContain("gblur");
    expect(filter).toContain("overlay=(W-w)/2:(H-h)/2[bg]");
  });
});

describe("buildRenderArgs", () => {
  const baseInput = {
    srcPath: "/x/in.mp4",
    overlayPath: "/x/overlay.png",
    outPath: "/x/out.mp4",
    asset: { width: 1920, height: 1080, bitrate: 4_000_000, hasAudio: true, audioCodec: "aac" },
    background: bg(),
    outW: 1080,
    outH: 1920,
    mode: "fast" as const,
    encoder: libx264,
  };

  it("copies mp4-compatible audio without re-encoding", () => {
    const args = buildRenderArgs(baseInput);
    const idx = args.indexOf("-c:a");
    expect(idx).toBeGreaterThan(-1);
    expect(args[idx + 1]).toBe("copy");
  });

  it("re-encodes exotic audio codecs to aac", () => {
    const args = buildRenderArgs({
      ...baseInput,
      asset: { ...baseInput.asset, audioCodec: "opus" },
    });
    const idx = args.indexOf("-c:a");
    expect(args[idx + 1]).toBe("aac");
  });

  it("omits audio mapping when the source has none", () => {
    const args = buildRenderArgs({
      ...baseInput,
      asset: { ...baseInput.asset, hasAudio: false, audioCodec: null },
    });
    expect(args).not.toContain("-c:a");
    expect(args.filter((a) => a === "-map")).toHaveLength(1);
  });

  it("includes overlay composition, faststart and progress reporting", () => {
    const args = buildRenderArgs(baseInput);
    const filter = args[args.indexOf("-filter_complex") + 1];
    expect(filter).toContain("[bg][1:v]overlay=0:0");
    expect(args).toContain("+faststart");
    expect(args).toContain("-progress");
  });
});
