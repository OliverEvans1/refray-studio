import { growthServices, sectionCopy } from '../content/site-content';
import { createSectionShell, textElement } from './shared';

export function renderGrowthSupportSection() {
  const copy = sectionCopy.growthSupport;
  const { section, content } = createSectionShell({
    id: 'growth-support', scene: 5, label: copy.label, title: copy.heading,
    footerLabel: copy.footer,
  });
  const heading = content.querySelector('h2')!;
  heading.classList.add('growth-display');
  heading.replaceChildren('BEYOND', document.createElement('br'), 'THE LAUNCH.');
  content.append(textElement('p', 'section-lead', copy.supporting));
  content.append(textElement('p', 'growth-detail', copy.detail));

  const list = document.createElement('ol');
  list.className = 'growth-list';
  growthServices.forEach((service) => {
    const item = document.createElement('li');
    item.append(textElement('span', 'section-item-number', service.number));
    const detail = document.createElement('div');
    detail.append(textElement('h3', '', service.name), textElement('p', 'section-item-description', service.description));
    item.append(detail);
    list.append(item);
  });
  content.append(list);

  const pricingLink = document.createElement('a');
  pricingLink.className = 'growth-pricing-link';
  pricingLink.href = '#pricing';
  pricingLink.append(textElement('span', '', 'EXPLORE PRICING'));
  const arrow = textElement('span', 'growth-pricing-arrow', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  pricingLink.append(arrow);
  pricingLink.setAttribute('aria-label', 'Explore pricing');
  content.append(pricingLink);
  return section;
}
