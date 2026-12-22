// An error boundary inside the canvas (#489). react-konva renders a Stage's children in its own
// React root, which only logs an uncaught error and empties the canvas; no boundary around the
// canvas sees it. The guard reports the error and stops the map, so the card shows.
import { Component, type ComponentType, createElement, type ReactNode, useContext } from "react";
import { reportClientError } from "../../lib/client-errors";
import { MapCrashContext } from "../play-shell/crash";
import type { LayerDef } from "./layers";

class Guard extends Component<
  { id: string; stopMap: (() => void) | null; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    reportClientError(error, `map layer ${this.props.id}`);
    this.props.stopMap?.();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Around anything drawn inside a Konva Stage. */
export function LayerGuard({ id, children }: { id: string; children: ReactNode }) {
  return (
    <Guard id={id} stopMap={useContext(MapCrashContext)}>
      {children}
    </Guard>
  );
}

/** Every entry of a layer registry, each in a guard of its own. */
export function guardLayers(layers: readonly LayerDef<object>[]): LayerDef<object>[] {
  return layers.map((l) => {
    const Inner = l.component as ComponentType<object>;
    const component = (props: object) => (
      <LayerGuard id={l.id}>{createElement(Inner, props)}</LayerGuard>
    );
    return { ...l, component };
  });
}
