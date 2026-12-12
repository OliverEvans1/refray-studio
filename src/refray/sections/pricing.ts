import { priceFormats, sectionCopy } from '../content/site-content';
import { pricingSelection } from '../pricing-selection';
import { createSectionShell, textElement } from './shared';

export function renderPricingSection() {
  const copy = sectionCopy.pricing;
  const { section, content, heading } = createSectionShell({
    id: 'pricing', scene: 6, label: copy.label, title: copy.heading,
    footerLabel: copy.footer,
  });
  heading.id = 'pricing-heading';

  const introduction = document.createElement('div');
  introduction.className = 'pricing-introduction';
  introduction.append(textElement('span', 'pricing-heading-rule', ''));
  introduction.append(textElement('p', 'section-lead pricing-lead', copy.supporting));
  content.append(introduction);

  const list = document.createElement('ol');
  list.className = 'pricing-list';
  priceFormats.forEach((format) => {
    const item = document.createElement('li');
    item.className = 'pricing-card';
    item.dataset.projectType = format.name;

    const select = document.createElement('button');
    select.className = 'pricing-select';
    select.type = 'button';
    select.setAttribute('aria-expanded', String(pricingSelection.get() === format.name));
    select.setAttribute('aria-label', `Select ${format.name}, ${format.price}`);
    select.append(textElement('span', 'pricing-card-name', format.name));
    select.append(textElement('span', 'pricing-card-price', format.price));

    const contact = document.createElement('a');
    contact.className = 'pricing-contact';
    contact.href = '#contact';
    contact.setAttribute('aria-label', `Discuss ${format.name} in Contact`);
    contact.append(textElement('span', 'pricing-card-arrow', '→'));

    const detail = document.createElement('div');
    detail.className = 'pricing-card-detail';
    detail.hidden = pricingSelection.get() !== format.name;
    detail.append(textElement('p', 'pricing-description', format.description));
    detail.append(textElement('p', 'pricing-features', format.deliverables.join(' · ')));

    item.append(select, contact, detail);
    list.append(item);
  });
  content.append(list);
  content.append(textElement('p', 'pricing-disclaimer', copy.disclaimer));
  return section;
}
