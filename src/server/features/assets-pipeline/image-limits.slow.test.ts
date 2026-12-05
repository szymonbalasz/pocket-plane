// FR-ASSET-02 with real pixels: a raster over the old 100 MP limit is accepted and kept as
// uploaded; players get the 8192 px display copy. Slow set: it decodes 110 MP.
import { describe, expect, test } from "bun:test";
import { DISPLAY_EDGE, THUMB_EDGE } from "@shared/assets-pipeline/schemas";
import sharp from "sharp";
import { processImage } from "./image";

describe("pixel limit (FR-ASSET-02)", () => {
  test("FR-ASSET-02 a 110 MP JPEG is accepted, the original kept as uploaded", async () => {
    const bytes = await sharp({
      create: { width: 11_000, height: 10_000, channels: 3, background: "#336699" },
    })
      .jpeg()
      .toBuffer();
    const out = await processImage(new Uint8Array(bytes));
    expect([out.width, out.height]).toEqual([11_000, 10_000]);
    expect(out.mime).toBe("image/jpeg");
    expect(Buffer.from(out.original).equals(bytes)).toBe(true);
    expect([out.display.width, out.display.height]).toEqual([DISPLAY_EDGE, 7447]);
    expect(Math.max(out.thumb.width, out.thumb.height)).toBe(THUMB_EDGE);
  });
});
