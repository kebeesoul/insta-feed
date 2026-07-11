import { describe, expect, it } from "vitest";
import { projectSchema, renderRequestSchema } from "@/lib/schemas";
import { defaultProject } from "@/lib/templates";
import { isSafeId } from "@/lib/id";

describe("projectSchema", () => {
  it("accepts the default template for both presets", () => {
    expect(projectSchema.safeParse(defaultProject("story-9x16")).success).toBe(true);
    expect(projectSchema.safeParse(defaultProject("feed-4x5")).success).toBe(true);
  });

  it("rejects unknown presets and bad colors", () => {
    const p = defaultProject();
    expect(projectSchema.safeParse({ ...p, preset: "square-1x1" }).success).toBe(false);
    const layer = p.layers[0];
    expect(layer).toBeDefined();
    if (layer && layer.type === "text") {
      const bad = { ...p, layers: [{ ...layer, color: "red" }] };
      expect(projectSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("renderRequestSchema", () => {
  const base = {
    assetId: "asset_123",
    preset: "story-9x16",
    scale: 1,
    background: defaultProject().background,
    overlayPng: "data:image/png;base64,iVBORw0KGgo=",
    mode: "fast",
  };

  it("accepts a valid request", () => {
    expect(renderRequestSchema.safeParse(base).success).toBe(true);
  });

  it("rejects non-png overlays and bad scales", () => {
    expect(renderRequestSchema.safeParse({ ...base, overlayPng: "data:image/jpeg;base64,xx" }).success).toBe(false);
    expect(renderRequestSchema.safeParse({ ...base, scale: 3 }).success).toBe(false);
  });
});

describe("isSafeId", () => {
  it("accepts generated-style ids and rejects traversal", () => {
    expect(isSafeId("asset_m1abc23f0e9d8c7b6a5f")).toBe(true);
    expect(isSafeId("../../etc/passwd")).toBe(false);
    expect(isSafeId("a/b")).toBe(false);
    expect(isSafeId("")).toBe(false);
  });
});
