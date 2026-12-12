type ContactEvent =
  | 'contact_form_start'
  | 'contact_form_submit'
  | 'contact_form_success'
  | 'contact_form_error'
  | 'whatsapp_click'
  | 'pricing_format_selected';

/** Local integration point for consent-aware analytics; event details intentionally exclude PII. */
export function trackRefrayEvent(event: ContactEvent, detail: Record<string, string> = {}) {
  window.dispatchEvent(new CustomEvent('refray:analytics', { detail: { event, ...detail } }));
}
