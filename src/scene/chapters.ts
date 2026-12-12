export interface ChapterMeta {
  index: number;
  code: string;
  navLabel: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  theme: 'studio' | 'noir';
}

export const CHAPTERS: ChapterMeta[] = [
  {
    index: 0,
    code: '001 / 009',
    navLabel: 'Hero.',
    eyebrow: 'EDITION 01',
    title: 'HELIOS M-09',
    subtitle: '',
    theme: 'studio',
  },
  {
    index: 1,
    code: '002 / 009',
    navLabel: 'Optics.',
    eyebrow: 'OPTICAL ARCHITECTURE',
    title: '7-ELEMENT APOCHROMATIC CORE',
    subtitle: 'Floating coated crown glass, brass helicoid precision, and a 9-blade mechanical iris.',
    theme: 'studio',
  },
  {
    index: 2,
    code: '003 / 009',
    navLabel: 'Docking.',
    eyebrow: 'BAYONET PRECISION',
    title: 'HELIOS M-09 BRINGS TOGETHER CINEMA OPTICS AND MODULAR ARCHITECTURE.',
    subtitle: 'Machined from solid Grade-5 titanium and anodized aluminum with zero-play steel locking.',
    theme: 'studio',
  },
  {
    index: 3,
    code: '004 / 009',
    navLabel: 'Silicon.',
    eyebrow: 'CUTSCENE 01 — INTERNAL MATRIX',
    title: 'SILICON CANYON',
    subtitle: '64-megapixel backside-illuminated full-frame CMOS wafer paired with gold-routed readout buses.',
    theme: 'noir',
  },
  {
    index: 4,
    code: '005 / 009',
    navLabel: 'Aperture.',
    eyebrow: 'CUTSCENE 02 — FOCAL PLANE',
    title: '1/8000s APERTURE CORRIDOR',
    subtitle: 'Carbon-titanium focal-plane curtains and synchronized nine-blade light choreography.',
    theme: 'noir',
  },
  {
    index: 5,
    code: '006 / 009',
    navLabel: 'Monolith.',
    eyebrow: 'KINETIC FORM',
    title: 'ZERO-GRAVITY ERGONOMICS',
    subtitle: 'Knurled solid-brass dials, live sapphire OLED telemetry, and sculptural studio balance.',
    theme: 'studio',
  },
  {
    index: 6,
    code: '007 / 009',
    navLabel: 'Lab.',
    eyebrow: 'INTERACTIVE STAGE',
    title: 'MODULAR HOT-SWAP LAB',
    subtitle: 'Swap optical systems in real time, attach the EVF prism, explode the chassis, or fire the shutter.',
    theme: 'studio',
  },
  {
    index: 7,
    code: '008 / 009',
    navLabel: 'IBIS Core.',
    eyebrow: 'HOT-SWAPPABLE MODULE',
    title: '5-AXIS MAGNETIC SENSOR CORE',
    subtitle: 'Copper voice-coil actuators and ruby ceramic micro-bearings deliver 8.5 stops of cinema stabilization.',
    theme: 'studio',
  },
  {
    index: 8,
    code: '009 / 009',
    navLabel: 'Overview.',
    eyebrow: 'HELIOS M-09 SYSTEM',
    title: 'The ultimate optical instrument.',
    subtitle: 'Designed for cinema, street, and studio creators who demand tactile perfection.',
    theme: 'studio',
  },
];
