import { processSteps, sectionCopy } from '../content/site-content';
import { createSectionShell, textElement } from './shared';

export function renderProcessSection() {
  const copy = sectionCopy.process;
  const { section, content, heading } = createSectionShell({
    id: 'process', scene: 3, label: copy.label, title: copy.heading,
    footerLabel: copy.footer,
  });
  heading.setAttribute('aria-label', 'OUR APPROACH.');
  heading.replaceChildren(textElement('span', '', 'OUR'), document.createElement('br'), textElement('span', '', 'APPROACH.'));
  const supporting = textElement('p', 'section-lead', '');
  supporting.append('A clear process. Shared decisions.', document.createElement('br'), 'A digital product built around your ambitions.');
  content.append(supporting);

  const track = document.createElement('div');
  track.className = 'process-track';
  track.setAttribute('aria-hidden', 'true');
  const line = document.createElement('span');
  line.className = 'process-track-line';
  const indicator = document.createElement('span');
  indicator.className = 'process-active-indicator';
  track.append(line, indicator);

  const list = document.createElement('ol');
  list.className = 'process-list';
  processSteps.forEach((step, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'process-step';
    button.type = 'button';
    button.dataset.processStep = String(index);
    button.setAttribute('aria-pressed', String(index === 0));
    button.setAttribute('aria-label', `${step.number} ${step.name}: ${step.description}`);
    button.append(
      textElement('span', 'section-item-number', step.number),
      textElement('h3', 'process-step-name', step.name),
      textElement('p', 'section-item-description', step.description),
    );
    item.append(button);
    list.append(item);
  });
  content.append(track, list);
  return section;
}
