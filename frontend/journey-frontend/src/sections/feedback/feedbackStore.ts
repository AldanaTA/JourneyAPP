import { create } from "zustand";

/**
 * Whether the "Report a bug or give feedback" dialog is open. Any page can open it (the app menu, the bug
 * buttons in the headers, a save error), and the app shows it once, over everything.
 */
export const useFeedbackStore = create<{ open: boolean; show: () => void; hide: () => void }>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}));
