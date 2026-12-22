// The map's and the page's error boundaries (#489), static renders (no DOM here). The browser path,
// a map layer that throws inside the canvas in both clients: e2e/map-crash.e2e.ts.
import { describe, expect, test } from "bun:test";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { canvasLayers } from "../scenes-map/canvas-layers";
import { MapBoundary, PageBoundary } from "./crash";

const caught = (B: typeof MapBoundary | typeof PageBoundary): ReactNode => {
  const b = new B({ children: <p>child</p> });
  b.state = B.getDerivedStateFromError();
  return b.render();
};

describe("render errors (#489)", () => {
  test("#489 the map card: The map stopped, Reload the map, Reload the page", () => {
    const html = renderToStaticMarkup(caught(MapBoundary));
    expect(html).toContain('data-testid="ui-map-stopped"');
    expect(html).toContain("The map stopped");
    expect(html).toMatch(/data-testid="ui-map-stopped-reload"[^>]*>Reload the map</);
    expect(html).toMatch(/data-testid="ui-map-stopped-reload-page"[^>]*>Reload the page</);
    expect(html).not.toContain("child");
    expect(renderToStaticMarkup(<MapBoundary>the map</MapBoundary>)).toBe("the map");
  });

  test("#489 the page's last resort offers the reload", () => {
    const html = renderToStaticMarkup(caught(PageBoundary));
    expect(html).toMatch(/data-testid="ui-page-stopped-reload"[^>]*>Reload the page</);
    expect(renderToStaticMarkup(<PageBoundary>the page</PageBoundary>)).toBe("the page");
  });

  test("#489 every map layer sits in a guard named by its id", () => {
    expect(canvasLayers.length).toBeGreaterThan(10);
    for (const l of canvasLayers) {
      const el = l.component({}) as ReactElement<{ id: string }>;
      expect(isValidElement(el)).toBe(true);
      expect((el.type as { name?: string }).name).toBe("LayerGuard");
      expect(el.props.id).toBe(l.id);
    }
  });
});
