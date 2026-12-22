// FR-TLINE-04: is this tab's body in view? A tab stays mounted while another shows (FR-PARTY-50),
// so the frame tells each one whether it is the chosen tab (`TabChosen`); in view = chosen and the
// window isn't minimised. Party Manager's Board provides it; the Stronghold window can do the same.
import { createContext, useContext } from "react";
import { useWindowShown } from "../play-shell/ShellWindow";

/** Whether the surrounding tab is the chosen one; outside a tab: true. */
export const TabChosen = createContext(true);

export function useInView(): boolean {
  const chosen = useContext(TabChosen);
  return useWindowShown() && chosen;
}
