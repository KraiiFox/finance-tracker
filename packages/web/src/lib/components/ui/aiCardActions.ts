import { getContext, setContext } from 'svelte';

/** Things an assistant card can ask the page to do (open a transaction, refresh after a change). */
export interface AiCardActions {
  openTransaction: (id: string) => void;
}

const KEY = Symbol('ai-card-actions');

export function setAiCardActions(actions: AiCardActions) {
  setContext(KEY, actions);
}

export function getAiCardActions(): AiCardActions | undefined {
  return getContext<AiCardActions | undefined>(KEY);
}
