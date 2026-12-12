export interface Capability {
  number: string;
  name: string;
  description: string;
}

export interface ProcessStep {
  number: string;
  name: string;
  description: string;
}

export interface PortfolioProject {
  projectName: string;
  industry?: string;
  location?: string;
  year?: string;
  projectType?: string;
  challenge?: string;
  solution?: string;
  services?: string[];
  results?: string;
  projectPreview: string;
  /** Section 05 metadata and temporary preview media, replaceable by approved showreels. */
  showcaseMetadata?: string;
  demoVideo?: string;
  liveWebsiteUrl?: string;
  caseStudyUrl?: string;
}

export interface PriceFormat {
  number: string;
  name: string;
  price: string;
  description: string;
  deliverables: string[];
}

export const sectionCopy = {
  capabilities: {
    label: '03 / CAPABILITIES', heading: 'BUILT WITH PURPOSE.',
    supporting: 'We turn business insights into strategy, design and technology.',
    footer: 'From intelligence to creation',
  },
  process: {
    label: '04 / PROCESS', heading: 'OUR APPROACH.',
    supporting: 'A clear process. Shared decisions. A digital product built around your ambitions.',
    footer: 'From the first conversation to launch',
  },
  portfolio: {
    label: '05 / SELECTED WORK', heading: 'SELECTED WORK.',
    supporting: 'Different businesses. Different challenges. A thoughtful approach to every project.',
    footer: 'Selected REFRAY projects',
    projectPreviewAlt: 'project preview', exploreAction: 'Explore project', liveAction: 'View live website',
  },
  growthSupport: {
    label: '06 / GROWTH & SUPPORT', heading: 'BEYOND THE LAUNCH.',
    supporting: 'Your website should evolve with your business.',
    detail: 'We help you measure performance, uncover new opportunities and continuously improve your digital presence.',
    footer: 'A continuing studio partnership',
  },
  pricing: {
    label: '07 / PRICING', heading: 'PRICING.',
    supporting: 'Flexible formats to match your goals, scope and stage.',
    disclaimer: 'Final pricing depends on the project scope, functionality and technical requirements.',
    footer: 'SCOPE SHAPED AROUND THE WORK',
  },
  contact: {
    label: '08 / CONTACT', heading: "LET'S TALK.",
      supporting: "Tell us about your business.\nLet's see what we can build together.",
      conversationAction: 'Chat on WhatsApp', submitAction: 'Send inquiry',
    footer: 'REFRAY — Independent Digital Studio',
    fields: {
        name: 'Name', email: 'Email',
        projectType: 'Project type', brief: 'Tell us about your project',
        briefPlaceholder: 'Tell us a little about your business, goals or project.',
    },
  },
} as const;

export const capabilities: Capability[] = [
  { number: '01', name: 'Strategy', description: 'Turn insights into clear direction.' },
  { number: '02', name: 'Design', description: 'Create meaningful and distinctive experiences.' },
  { number: '03', name: 'Development', description: 'Build fast, scalable and reliable products.' },
  { number: '04', name: 'Motion', description: 'Bring ideas to life through movement.' },
];

export const processSteps: ProcessStep[] = [
  { number: '01', name: 'Discover', description: 'Understand your business and market.' },
  { number: '02', name: 'Define', description: 'Set the direction and architecture.' },
  { number: '03', name: 'Design', description: 'Shape the visual experience.' },
  { number: '04', name: 'Build', description: 'Develop, integrate and refine.' },
  { number: '05', name: 'Launch', description: 'Go live and measure performance.' },
];

/** Only verified project names, local preview art, and recorded links are published here. */
export const portfolioProjects: PortfolioProject[] = [
  {
    projectName: 'Krona Moto',
    industry: 'Motorcycles',
    projectType: '3D motorcycle showroom',
    showcaseMetadata: 'Motorcycles / 3D Showroom / Brand',
    projectPreview: `${import.meta.env.BASE_URL}refray/projects/krona.png`,
    demoVideo: `${import.meta.env.BASE_URL}refray/demo/krona-demo.webm`,
  },
  {
    projectName: 'Fernhollow',
    projectType: 'Interactive nature experience',
    showcaseMetadata: 'Interactive Experience / Nature / Brand',
    projectPreview: `${import.meta.env.BASE_URL}refray/projects/fernhollow.png`,
    demoVideo: `${import.meta.env.BASE_URL}refray/demo/fernhollow-demo.webm`,
  },
  {
    projectName: 'Bristol Charter',
    industry: 'Yacht charter',
    location: 'Dubai & the French Riviera',
    projectType: 'Charter website',
    showcaseMetadata: 'Yacht Charter / Dubai Riviera / Website',
    projectPreview: `${import.meta.env.BASE_URL}refray/projects/bristol.jpg`,
    demoVideo: `${import.meta.env.BASE_URL}refray/demo/bristol-demo.webm`,
  },
  {
    projectName: 'BikesGOM',
    industry: 'Bicycle retail',
    location: 'Málaga, Spain',
    projectType: 'Digital commerce redesign prototype',
    showcaseMetadata: 'Bicycle Retail / Redesign / Prototype',
    projectPreview: `${import.meta.env.BASE_URL}refray/projects/bikesgom.webp`,
    demoVideo: `${import.meta.env.BASE_URL}refray/demo/bikesgom-demo.webm`,
    liveWebsiteUrl: 'https://oliverevans1.github.io/bikesgom-redesign/',
  },
];

export const growthServices: Capability[] = [
  { number: '01', name: 'Analytics', description: 'Understand performance and uncover opportunities.' },
  { number: '02', name: 'Optimization', description: 'Improve conversion, speed and user experience.' },
  { number: '03', name: 'Support', description: 'Keep your product secure, stable and up to date.' },
  { number: '04', name: 'Evolution', description: 'Expand features and adapt as your business grows.' },
];

export const priceFormats: PriceFormat[] = [
  {
    number: '01', name: 'Promo Website', price: 'From $2,000',
    description: 'A focused digital experience for product launches, campaigns and brands.',
    deliverables: ['Creative direction', 'Custom visual design', 'Focused storytelling', 'Motion and visual effects', 'Responsive development'],
  },
  {
    number: '02', name: 'Classic Website', price: 'From $2,000',
    description: 'A complete business website built around credibility, clarity and conversion.',
    deliverables: ['Business and market research', 'Website architecture', 'Custom UX/UI design', 'Responsive development', 'Analytics setup'],
  },
  {
    number: '03', name: 'Motion & Interactive', price: '$3,000–5,000',
    description: 'Immersive digital experiences with custom motion, 3D and interaction.',
    deliverables: ['Cinematic storytelling', 'Scroll-driven experiences', 'Custom 3D and WebGL', 'Advanced interactions', 'Performance optimization'],
  },
  {
    number: '04', name: 'Digital Ecosystem', price: 'Custom scope',
    description: 'Connected digital products for complex business processes.',
    deliverables: ['Digital architecture', 'Custom platforms', 'Business integrations', 'Dashboards and portals', 'Scalable infrastructure'],
  },
];

// Leave these empty until the studio confirms its official links and policy URL.
export const confirmedFooterLinks: Array<{ label: string; href: string }> = [];

export const contactProjectTypes = priceFormats.map(({ name }) => name);
