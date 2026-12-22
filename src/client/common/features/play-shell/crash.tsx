// What stays usable after a render error (#489): the map's own boundary with its small card, while
// windows and launcher go on, and the page's last resort. The look is `ShellWindow`'s error state.
import { Component, createContext, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { reportClientError } from "../../lib/client-errors";

/**
 * Stops the map from inside the canvas. react-konva draws a Stage's children in a React root of its
 * own, and an error there never reaches a boundary around the canvas: `LayerGuard` catches it and
 * hands it over with this. Null outside a map.
 */
export const MapCrashContext = createContext<(() => void) | null>(null);

const reloadPage = () => globalThis.location?.reload();

export function MapStoppedCard({ onReloadMap }: { onReloadMap: () => void }) {
  return (
    <div className="flex h-full w-full items-center justify-center p-4">
      <div
        role="alert"
        data-testid="ui-map-stopped"
        className="flex flex-col items-center gap-3 rounded-lg border bg-card p-4 text-card-foreground shadow-lg"
      >
        <p className="text-sm text-destructive">The map stopped</p>
        <div className="flex gap-2">
          <Button size="sm" data-testid="ui-map-stopped-reload" onClick={onReloadMap}>
            Reload the map
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-testid="ui-map-stopped-reload-page"
            onClick={reloadPage}
          >
            Reload the page
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Around the base layer in both clients. Reload mounts the map anew: the card had replaced it. */
export class MapBoundary extends Component<{ children: ReactNode }, { stopped: boolean }> {
  override state = { stopped: false };
  static getDerivedStateFromError() {
    return { stopped: true };
  }
  override componentDidCatch(error: unknown) {
    reportClientError(error, "map");
  }
  private readonly stop = () => this.setState({ stopped: true });
  private readonly restart = () => this.setState({ stopped: false });
  override render() {
    if (this.state.stopped) return <MapStoppedCard onReloadMap={this.restart} />;
    return (
      <MapCrashContext.Provider value={this.stop}>{this.props.children}</MapCrashContext.Provider>
    );
  }
}

/** Around the whole page: whatever no other boundary caught. */
export class PageBoundary extends Component<{ children: ReactNode }, { stopped: boolean }> {
  override state = { stopped: false };
  static getDerivedStateFromError() {
    return { stopped: true };
  }
  override componentDidCatch(error: unknown) {
    reportClientError(error, "page");
  }
  override render() {
    if (!this.state.stopped) return this.props.children;
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-6">
        <div
          role="alert"
          data-testid="ui-page-stopped"
          className="flex flex-col items-center gap-3 rounded-lg border bg-card p-4 text-card-foreground shadow-lg"
        >
          <p className="text-sm text-destructive">Something went wrong and the page stopped</p>
          <Button size="sm" data-testid="ui-page-stopped-reload" onClick={reloadPage}>
            Reload the page
          </Button>
        </div>
      </main>
    );
  }
}
