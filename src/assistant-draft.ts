import { createContext } from "react";

// Keep unsent text in this tab's React tree. Never put a prompt in the URL,
// browser history state, storage, analytics or an authentication request.
export const AssistantDraft = createContext<{
  draft: string;
  setDraft: (text: string) => void;
}>({ draft: "", setDraft: () => {} });
