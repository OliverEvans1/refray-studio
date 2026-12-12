import { capabilities, sectionCopy } from '../content/site-content';
import { createSectionShell, textElement } from './shared';

const capabilityIds = ['strategy', 'design', 'development', 'motion'] as const;

export function renderCapabilitiesSection() {
  const copy = sectionCopy.capabilities;
  const { section, content, heading } = createSectionShell({
    id: 'capabilities', scene: 2, label: copy.label, title: copy.heading,
    footerLabel: copy.footer,
  });
  heading.setAttribute('aria-label', 'BUILT WITH PURPOSE.');
  heading.replaceChildren();
  const firstLine = textElement('span', '', 'BUILT WITH');
  const secondLine = textElement('span', '', 'PURPOSE.');
  heading.append(firstLine, document.createElement('br'), secondLine);
  content.append(textElement('p', 'section-lead', copy.supporting));

  const tabs = document.createElement('div');
  tabs.className = 'capability-nav';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Explore REFRAY capabilities');
  tabs.dataset.capabilityNav = '';

  const panels = document.createElement('div');
  panels.className = 'capability-panels visually-hidden';
  capabilities.forEach((capability, index) => {
    const id = capabilityIds[index];
    const button = document.createElement('button');
    button.className = 'capability-tab';
    button.type = 'button';
    button.id = `capability-tab-${id}`;
    button.dataset.capability = id;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `capability-panel-${id}`);
    button.setAttribute('aria-selected', String(index === 0));
    button.tabIndex = index === 0 ? 0 : -1;

    const number = textElement('span', 'capability-number', capability.number);
    const name = textElement('span', 'capability-name', capability.name);
    const description = textElement('span', 'capability-description', capability.description);
    button.append(number, name, description);
    tabs.append(button);

    const panel = document.createElement('article');
    panel.className = 'capability-panel';
    panel.id = `capability-panel-${id}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    panel.tabIndex = 0;
    panel.hidden = index !== 0;
    panel.append(textElement('h3', '', capability.name), textElement('p', '', capability.description));
    panels.append(panel);
  });

  const status = textElement('p', 'capability-status visually-hidden', 'Strategy selected.');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  content.append(tabs, panels, status);
  return section;
}
