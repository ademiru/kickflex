import { createStore } from "../lib/store";

export type EditorPart = "pictures" | "about" | "panels";

/** The window in which streamers change their own channel page. */
export const channelEditor = createStore({ open: null as EditorPart | null });
export const editChannel = (part: EditorPart = "pictures") => channelEditor.set({ open: part });
