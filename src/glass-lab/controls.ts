export function element<T extends HTMLElement>(id: string) {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing Glass Lab control ${id}`);
  return found as T;
}

export function paintRange(input: HTMLInputElement) {
  const progress = (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min));
  input.style.setProperty('--fill', `${progress * 100}%`);
}

export interface RangeSpec {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (value: number) => string;
  apply: (value: number) => void;
  commit?: boolean;
}

export function makeRange(parent: HTMLElement, spec: RangeSpec) {
  const label = document.createElement('label');
  label.className = 'range-row';
  label.htmlFor = spec.id;
  const header = document.createElement('span');
  header.className = 'range-head';
  const caption = document.createElement('span');
  caption.id = `${spec.id}-label`;
  caption.textContent = spec.label;
  const readout = document.createElement('output');
  readout.htmlFor.value = spec.id;
  const input = document.createElement('input');
  input.type = 'range';
  input.id = spec.id;
  input.setAttribute('aria-labelledby', caption.id);
  input.min = String(spec.min);
  input.max = String(spec.max);
  input.step = String(spec.step);
  const update = () => {
    paintRange(input);
    readout.value = spec.format(input.valueAsNumber);
    input.setAttribute('aria-valuetext', readout.value);
  };
  input.addEventListener('input', () => {
    update();
    if (!spec.commit) spec.apply(input.valueAsNumber);
  });
  if (spec.commit) input.addEventListener('change', () => spec.apply(input.valueAsNumber));
  const setValue = (value = spec.value) => {
    if (input.valueAsNumber === value && readout.value !== '') return;
    input.value = String(value);
    update();
  };
  setValue();
  header.append(caption, readout);
  label.append(header, input);
  parent.append(label);
  return setValue;
}

export function setupTabs() {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  function select(index: number, focus = false) {
    tabs.forEach((tab, i) => {
      tab.tabIndex = i === index ? 0 : -1;
      tab.setAttribute('aria-selected', String(i === index));
      element(tab.getAttribute('aria-controls')!).hidden = i !== index;
    });
    if (focus) tabs[index].focus();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(index));
    tab.addEventListener('keydown', (event) => {
      const positions: Record<string, number> = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      };
      if (!(event.key in positions)) return;
      event.preventDefault();
      select(positions[event.key], true);
    });
  });
}
