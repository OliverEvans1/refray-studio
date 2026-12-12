import { contactProjectTypes } from './content/site-content';

const STORAGE_KEY = 'refray.selected-project-type';
const EVENT_NAME = 'refray:pricing-selected';

function readStoredSelection() {
  try {
    const value = sessionStorage.getItem(STORAGE_KEY);
    return value && contactProjectTypes.includes(value) ? value : null;
  } catch {
    return null;
  }
}

let selectedProjectType: string | null = readStoredSelection();

export const pricingSelection = {
  get() { return selectedProjectType; },
  set(value: string | null, source: 'pricing' | 'contact' = 'pricing') {
    if (value !== null && !contactProjectTypes.includes(value)) return;
    selectedProjectType = value;
    try {
      if (value) sessionStorage.setItem(STORAGE_KEY, value);
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch { /* Storage can be disabled. */ }
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { projectType: value, source } }));
  },
  eventName: EVENT_NAME,
};
