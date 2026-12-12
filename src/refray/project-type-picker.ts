/** Preserve the native select as the single source for form data and pricing.
 * The popover escapes the contact form's scroll container on short screens. */
export function projectTypePicker(select: HTMLSelectElement, label: HTMLLabelElement) {
  if (!('showPopover' in HTMLElement.prototype)) return () => {};

  const trigger = document.createElement('button');
  trigger.id = select.id + '-trigger';
  trigger.type = 'button';
  trigger.className = 'project-trigger';
  trigger.setAttribute('role', 'combobox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-haspopup', 'listbox');
  label.htmlFor = trigger.id;
  label.id = select.id + '-label';
  trigger.setAttribute('aria-labelledby', label.id);
  select.hidden = true;
  select.after(trigger);

  const menu = document.createElement('div');
  menu.className = 'project-options';
  menu.id = select.id + '-options';
  menu.popover = 'auto';
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-labelledby', label.id);
  trigger.setAttribute('aria-controls', menu.id);
  trigger.after(menu);

  let active = 0;
  let prefix = '';
  let lastKey = 0;
  const opened = () => menu.matches(':popover-open');
  function choose(index: number) {
    select.selectedIndex = index;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    menu.hidePopover();
    trigger.focus({ preventScroll: true });
  }
  const options = Array.from(select.options, (option, i) => {
    const row = document.createElement('div');
    row.id = menu.id + '-' + i;
    row.setAttribute('role', 'option');
    row.textContent = option.text || 'Select a project type';
    row.addEventListener('click', () => choose(i));
    row.addEventListener('pointermove', () => { if (i !== active) highlight(i); });
    menu.append(row);
    return row;
  });
  function sync() {
    trigger.textContent = select.selectedOptions[0]?.text || 'Select a project type';
    trigger.classList.toggle('is-empty', !select.value);
    options.forEach((row, i) => { row.setAttribute('aria-selected', String(i === select.selectedIndex)); });
  }
  function highlight(index: number) {
    options[active].classList.remove('is-active');
    active = Math.max(0, Math.min(options.length - 1, index));
    const row = options[active];
    row.classList.add('is-active');
    trigger.setAttribute('aria-activedescendant', row.id);
    row.scrollIntoView({ block: 'nearest' });
  }
  function open() {
    const box = trigger.getBoundingClientRect();
    const below = window.innerHeight - box.bottom;
    const upwards = below < options.length * 44 + 36 && box.top > below;
    menu.style.left = box.left + 'px';
    menu.style.width = box.width + 'px';
    menu.style.top = upwards ? 'auto' : box.bottom + 8 + 'px';
    menu.style.bottom = upwards ? window.innerHeight - box.top + 8 + 'px' : 'auto';
    menu.style.maxHeight = Math.max(44, (upwards ? box.top : below) - 20) + 'px';
    menu.style.transformOrigin = upwards ? 'bottom' : 'top';
    menu.showPopover();
    trigger.setAttribute('aria-expanded', 'true');
    highlight(select.selectedIndex);
    const listeners = new AbortController();
    const signal = listeners.signal;
    const close = () => menu.hidePopover();
    window.addEventListener('resize', close, { signal });
    window.addEventListener('scroll', event => {
      if (event.target !== menu) close();
    }, { capture: true, signal });
    menu.addEventListener('beforetoggle', () => {
      listeners.abort();
      trigger.setAttribute('aria-expanded', 'false');
      trigger.removeAttribute('aria-activedescendant');
      prefix = '';
    }, { once: true });
  }
  // Associate the trigger with its popover so light-dismiss doesn't reopen it.
  trigger.popoverTargetElement = menu;
  trigger.addEventListener('click', event => {
    event.preventDefault();
    if (opened()) menu.hidePopover();
    else open();
  });
  trigger.addEventListener('keydown', event => {
    if (event.key === 'Tab' || event.key === 'Escape') {
      if (opened()) menu.hidePopover();
      return;
    }
    const key = event.key;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (opened()) choose(active);
      else open();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key) && key.length !== 1) return;
    event.preventDefault();
    if (!opened()) open();
    if (key === 'ArrowDown') highlight(active + 1);
    else if (key === 'ArrowUp') highlight(active - 1);
    else if (key === 'Home') highlight(0);
    else if (key === 'End') highlight(options.length - 1);
    else {
      prefix = (event.timeStamp - lastKey < 600 ? prefix : '') + key.toLowerCase();
      lastKey = event.timeStamp;
      const match = options.findIndex(row => row.textContent?.toLowerCase().startsWith(prefix));
      if (match >= 0) highlight(match);
    }
  });
  select.addEventListener('change', sync);
  sync();
  return sync;
}
