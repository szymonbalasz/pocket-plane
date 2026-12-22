// The Calendar window's client state outside its component (eager, tiny): Settings' "Edit
// calendar…" asks the window to open the form. It names the campaign it was asked in, so a switch
// in between opens nothing in the other one (FR-CAL-02). Everything else lives in the body, which
// a close unmounts and a campaign switch replaces.
import { createStore } from "zustand";

export interface CalendarUi {
  /** The campaign whose calendar to edit, or null. */
  editFor: string | null;
  requestEdit(campaignId: string): void;
  reset(): void;
}

export const calendarUi = createStore<CalendarUi>()((set) => ({
  editFor: null,
  requestEdit: (campaignId) => set({ editFor: campaignId }),
  reset: () => set({ editFor: null }),
}));
