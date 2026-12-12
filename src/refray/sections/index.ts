import { renderCapabilitiesSection } from './capabilities';
import { renderContactSection } from './contact';
import { renderGrowthSupportSection } from './growth-support';
import { renderPortfolioSection } from './portfolio';
import { renderPricingSection } from './pricing';
import { renderProcessSection } from './process';

const sections = [
  ['capabilities-slot', renderCapabilitiesSection],
  ['process-slot', renderProcessSection],
  ['portfolio-slot', renderPortfolioSection],
  ['growth-support-slot', renderGrowthSupportSection],
  ['pricing-slot', renderPricingSection],
  ['contact-slot', renderContactSection],
] as const;

/** Mount the six content sections as direct siblings after the protected Hero and BI chapters. */
export function mountStudioSections() {
  sections.forEach(([slotId, render]) => {
    const slot = document.getElementById(slotId);
    if (!slot) throw new Error(`Missing REFRAY section mount point: #${slotId}`);
    slot.replaceWith(render());
  });
}
