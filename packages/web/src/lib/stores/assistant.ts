import { writable, get } from 'svelte/store';
import { goto } from '$app/navigation';

/** What a page hands to the assistant when the user presses "Ask AI" on something */
export interface AssistantAsk {
  /** Short label shown on the context chip, e.g. "Lunch at Subway · −RM 12.50" */
  label?: string;
  /** How the item is described to the AI, e.g. 'my transaction "Lunch at Subway" on 2026-12-02 …' */
  context?: string;
  /** Questions offered as one-tap suggestions */
  suggestions?: string[];
  /** Send this question straight away instead of waiting for the user */
  send?: string;
}

/** Held in memory (not the URL) so item details never land in links or server logs */
export const pendingAsk = writable<AssistantAsk | null>(null);

export function askAssistant(ask: AssistantAsk) {
  pendingAsk.set(ask);
  goto('/ai');
}

/** Read and clear the pending ask (used by the assistant page) */
export function takePendingAsk(): AssistantAsk | null {
  const v = get(pendingAsk);
  pendingAsk.set(null);
  return v;
}

/** Opens the "Import from receipt or statement" dialog from anywhere in the app */
export const aiImportOpen = writable(false);
