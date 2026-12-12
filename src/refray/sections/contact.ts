import { projectTypePicker } from '../project-type-picker';
import { requiredElement } from '../required-element';
import { confirmedFooterLinks, contactProjectTypes, sectionCopy } from '../content/site-content';
import { trackRefrayEvent } from '../contact-analytics';
import { whatsappHref } from '../contact-config';
import { pricingSelection } from '../pricing-selection';
import { createSectionShell, createTextLink, textElement } from './shared';

const projectTypeOptions = [...contactProjectTypes, 'Not sure yet'];
const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;

function uniqueId(name: string) {
  return `contact-${name}`;
}

function addField(
  form: HTMLElement,
  labelText: string,
  name: string,
  type: string,
  required = false,
  placeholder = '',
) {
  const wrapper = document.createElement('label');
  wrapper.className = 'contact-field';
  const id = uniqueId(name);
  const label = textElement('span', 'contact-field-label', labelText);
  const control = type === 'textarea' ? document.createElement('textarea') : document.createElement('input');
  control.id = id;
  control.name = name;
  control.required = required;
  control.setAttribute('aria-required', String(required));
  if (control instanceof HTMLInputElement) {
    control.type = type;
    control.autocomplete = name === 'email' ? 'email' : name === 'name' ? 'name' : 'off';
  }
  if (placeholder) control.placeholder = placeholder;
  if (type === 'textarea') {
    (control as HTMLTextAreaElement).rows = 3;
    (control as HTMLTextAreaElement).maxLength = 4000;
  }
  const error = textElement('span', 'contact-field-error', '');
  error.id = `${id}-error`;
  error.setAttribute('aria-live', 'polite');
  control.setAttribute('aria-describedby', error.id);
  control.addEventListener('invalid', () => {
    error.textContent = control.validity.valueMissing
      ? 'This field is required.'
      : control.validity.typeMismatch ? 'Enter a valid email address.' : 'Please check this field.';
  });
  control.addEventListener('input', () => {
    if (control.validity.valid) error.textContent = '';
  });
  wrapper.append(label, control, error);
  form.append(wrapper);
  return control;
}

function cleanPageMetadata() {
  const current = new URL(window.location.href);
  const utm = new URLSearchParams();
  utmKeys.forEach((key) => {
    const value = current.searchParams.get(key)?.slice(0, 120);
    if (value) utm.set(key, value);
  });
  const query = utm.toString();
  return {
    pageUrl: `${current.origin}${current.pathname}${query ? `?${query}` : ''}`,
    referrer: document.referrer,
  };
}

function createRequestId() {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function renderContactSection() {
  const copy = sectionCopy.contact;
  const fields = copy.fields;
  const { section, content, heading } = createSectionShell({
    id: 'contact', scene: 7, label: copy.label, title: copy.heading,
    footerLabel: copy.footer,
  });
  heading.id = 'contact-heading';
  heading.classList.add('contact-display');
  heading.replaceChildren(document.createTextNode("LET'S"), document.createElement('br'), document.createTextNode('TALK.'));
  content.classList.add('contact-content');

  const introduction = document.createElement('div');
  introduction.className = 'contact-introduction';
  introduction.append(textElement('p', 'section-lead contact-lead', copy.supporting));
  content.append(introduction);

  const form = document.createElement('form');
  form.className = 'contact-form';
  form.action = '/api/contact';
  form.method = 'post';
  form.noValidate = false;
  form.setAttribute('aria-label', 'Project inquiry');

  const fieldset = document.createElement('fieldset');
  fieldset.className = 'contact-fields';
  addField(fieldset, fields.name, 'name', 'text', true);
  addField(fieldset, fields.email, 'email', 'email', true);

  const projectField = document.createElement('div');
  projectField.className = 'contact-field';
  const projectTypeLabel = document.createElement('label');
  projectTypeLabel.className = 'contact-field-label';
  projectTypeLabel.htmlFor = uniqueId('projectType');
  projectTypeLabel.textContent = fields.projectType;
  const projectType = document.createElement('select');
  projectType.id = uniqueId('projectType');
  projectType.name = 'projectType';
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = '';
  projectType.append(placeholder);
  projectTypeOptions.forEach((value) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    projectType.append(option);
  });
  projectField.append(projectTypeLabel, projectType);
  const refreshPicker = projectTypePicker(projectType, projectTypeLabel);
  const syncSelectedFormat = (event?: Event) => {
    if (event instanceof CustomEvent && event.detail?.source === 'contact') return;
    const selected = pricingSelection.get();
    projectType.value = selected && projectTypeOptions.includes(selected) ? selected : '';
    refreshPicker();
  };
  syncSelectedFormat();
  window.addEventListener(pricingSelection.eventName, syncSelectedFormat);
  projectType.addEventListener('change', () => {
    const value = projectType.value;
    pricingSelection.set(contactProjectTypes.includes(value) ? value : null, 'contact');
  });
  const projectTypeError = textElement('span', 'contact-field-error', '');
  projectTypeError.id = `${projectType.id}-error`;
  projectTypeError.setAttribute('aria-live', 'polite');
  projectType.setAttribute('aria-describedby', projectTypeError.id);
  projectField.append(projectTypeError);
  fieldset.append(projectField);

  const description = addField(fieldset, fields.brief, 'description', 'textarea', true, fields.briefPlaceholder);
  description.setAttribute('aria-label', fields.brief);

  const honeypotLabel = document.createElement('label');
  honeypotLabel.className = 'contact-honeypot';
  honeypotLabel.setAttribute('aria-hidden', 'true');
  honeypotLabel.tabIndex = -1;
  honeypotLabel.append(textElement('span', '', 'Leave this field empty'));
  const honeypot = document.createElement('input');
  honeypot.type = 'text';
  honeypot.name = 'website';
  honeypot.autocomplete = 'off';
  honeypot.tabIndex = -1;
  honeypotLabel.append(honeypot);
  fieldset.append(honeypotLabel);
  form.append(fieldset);

  const actions = document.createElement('div');
  actions.className = 'contact-actions';
  const submit = document.createElement('button');
  submit.className = 'contact-submit';
  submit.type = 'submit';
  const submitText = textElement('span', 'contact-submit-label', copy.submitAction);
  const arrow = textElement('span', 'contact-submit-arrow', '→');
  arrow.setAttribute('aria-hidden', 'true');
  submit.append(submitText, arrow);
  actions.append(submit);
  const status = textElement('p', 'contact-status', '');
  status.id = 'contact-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  actions.append(status);
  form.append(actions);

  const success = document.createElement('div');
  success.className = 'contact-success';
  success.hidden = true;
  success.setAttribute('role', 'status');
  success.append(textElement('h3', '', 'Thank you.\nLet’s build something meaningful.'));
  success.append(textElement('p', '', "Your inquiry has been received. We'll be in touch."));
  form.append(success);
  const enquiry = document.createElement('div');
  enquiry.className = 'contact-enquiry';
  enquiry.append(form);
  content.append(enquiry);

  let started = false;
  let submissionId = createRequestId();
  form.addEventListener('focusin', () => {
    if (started) return;
    started = true;
    trackRefrayEvent('contact_form_start');
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || submit.disabled) return;

    const formData = new FormData(form);
    const metadata = cleanPageMetadata();
    const payload = {
      name: String(formData.get('name') ?? ''),
      email: String(formData.get('email') ?? ''),
      projectType: String(formData.get('projectType') ?? ''),
      description: String(formData.get('description') ?? ''),
      website: String(formData.get('website') ?? ''),
      submissionId,
      ...metadata,
    };
    status.textContent = '';
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
    submitText.textContent = 'Sending...';
    trackRefrayEvent('contact_form_submit', { projectType: payload.projectType || 'unspecified' });

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => null) as { ok?: boolean; detail?: string } | null;
      if (!response.ok || !result?.ok) {
        throw new Error(result?.detail || (response.status === 429 ? 'Please wait a few minutes before trying again.' : 'The inquiry could not be sent.'));
      }

      fieldset.hidden = true;
      actions.hidden = true;
      success.hidden = false;
      trackRefrayEvent('contact_form_success', { projectType: payload.projectType || 'unspecified' });
      submissionId = createRequestId();
    } catch (error) {
      status.textContent = error instanceof DOMException && error.name === 'AbortError'
        ? 'The request timed out. Your details are still here; please try again.'
        : error instanceof Error && error.message !== 'Failed to fetch'
          ? error.message
          : "Something went wrong. Please try again or reach us on WhatsApp.";
      status.dataset.state = 'error';
      trackRefrayEvent('contact_form_error', { reason: error instanceof DOMException ? error.name : 'request-failed' });
    } finally {
      window.clearTimeout(timeout);
      if (success.hidden) {
        submit.disabled = false;
        submit.removeAttribute('aria-busy');
        submitText.textContent = copy.submitAction;
      }
    }
  });

  const whatsapp = document.createElement('div');
  whatsapp.className = 'contact-whatsapp';
  whatsapp.append(textElement('span', 'contact-whatsapp-prompt', 'Prefer a direct conversation?'));
  const whatsappHrefValue = whatsappHref(pricingSelection.get());
  const whatsappAction = document.createElement(whatsappHrefValue ? 'a' : 'span');
  whatsappAction.className = 'contact-whatsapp-link';
  whatsappAction.append(createWhatsAppIcon());
  whatsappAction.append(textElement('span', '', 'Chat on WhatsApp'));
  if (whatsappHrefValue && whatsappAction instanceof HTMLAnchorElement) {
    whatsappAction.href = whatsappHrefValue;
    whatsappAction.target = '_blank';
    whatsappAction.rel = 'noopener noreferrer';
    window.addEventListener(pricingSelection.eventName, () => {
      const nextHref = whatsappHref(pricingSelection.get());
      if (nextHref) whatsappAction.href = nextHref;
      else whatsappAction.removeAttribute('href');
    });
    whatsappAction.addEventListener('click', () => {
      trackRefrayEvent('whatsapp_click', { projectType: pricingSelection.get() ?? 'unspecified' });
    });
  } else {
    whatsappAction.setAttribute('aria-disabled', 'true');
    whatsappAction.setAttribute('title', 'Set VITE_REFRAY_WHATSAPP_NUMBER to enable this link.');
  }
  whatsapp.append(whatsappAction);
  enquiry.append(whatsapp);

  const footerLinks = document.createElement('nav');
  footerLinks.className = 'contact-legal-links';
  footerLinks.setAttribute('aria-label', 'Legal links');
  confirmedFooterLinks.forEach(({ label, href }) => { footerLinks.append(createTextLink(label, href, true)); });
  const policyLabel = textElement('span', 'contact-policy-pending', 'Privacy Policy');
  policyLabel.setAttribute('aria-disabled', 'true');
  policyLabel.setAttribute('title', 'A verified privacy policy page is required before publication.');
  footerLinks.append(policyLabel);
  const bottom = document.createElement('div');
  bottom.className = 'contact-bottom';
  bottom.append(textElement('span', 'contact-bottom-brand', `REFRAY® · Independent Digital Studio · © ${new Date().getFullYear()}`));
  bottom.append(footerLinks);
  bottom.append(textElement('span', 'contact-bottom-rule', ''));
  bottom.append(textElement('span', 'contact-bottom-index', '08 / 08'));
  requiredElement(section, '.chapter-foot').hidden = true;
  content.append(bottom);

  return section;
}

/*! Bootstrap Icons v1.13.1 · whatsapp.svg
The MIT License (MIT)

Copyright (c) 2019-2024 The Bootstrap Authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
function createWhatsAppIcon() {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 16 16');
  icon.setAttribute('aria-hidden', 'true');
  icon.classList.add('contact-whatsapp-icon');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('d', 'M13.601 2.326A7.85 7.85 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.9 7.9 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93A7.9 7.9 0 0 0 13.6 2.326zM7.994 14.521a6.6 6.6 0 0 1-3.356-.92l-.24-.144-2.494.654.666-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.505c0-3.626 2.957-6.584 6.591-6.584a6.56 6.56 0 0 1 4.66 1.931 6.56 6.56 0 0 1 1.928 4.66c-.004 3.639-2.961 6.592-6.592 6.592m3.615-4.934c-.197-.099-1.17-.578-1.353-.646-.182-.065-.315-.099-.445.099-.133.197-.513.646-.627.775-.114.133-.232.148-.43.05-.197-.1-.836-.308-1.592-.985-.59-.525-.985-1.175-1.103-1.372-.114-.198-.011-.304.088-.403.087-.088.197-.232.296-.346.1-.114.133-.198.198-.33.065-.134.034-.248-.015-.347-.05-.099-.445-1.076-.612-1.47-.16-.389-.323-.335-.445-.34-.114-.007-.247-.007-.38-.007a.73.73 0 0 0-.529.247c-.182.198-.691.677-.691 1.654s.71 1.916.81 2.049c.098.133 1.394 2.132 3.383 2.992.47.205.84.326 1.129.418.475.152.904.129 1.246.08.38-.058 1.171-.48 1.338-.943.164-.464.164-.86.114-.943-.049-.084-.182-.133-.38-.232');
  icon.append(path);
  return icon;
}
