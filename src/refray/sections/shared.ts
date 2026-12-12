export interface SectionShellOptions {
  id: string;
  scene: number;
  label: string;
  title: string;
  footerLabel: string;
  centered?: boolean;
}

export function textElement<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text: string) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

export function createSectionShell({ id, scene, label, title, footerLabel, centered = false }: SectionShellOptions) {
  const section = document.createElement('section');
  section.className = `chapter chapter--${id}${centered ? ' chapter--centered' : ''}`;
  section.id = id;
  section.dataset.scene = String(scene);
  section.setAttribute('aria-labelledby', `${id}-heading`);

  const content = document.createElement('div');
  content.className = 'section-content';
  const kicker = textElement('p', 'chapter-kicker', label);
  const heading = textElement('h2', '', title);
  heading.id = `${id}-heading`;
  content.append(kicker, heading);
  section.append(content);

  const footer = document.createElement('div');
  footer.className = 'chapter-foot';
  footer.append(textElement('span', '', footerLabel), textElement('span', '', `${String(scene + 1).padStart(2, '0')} / 08`));
  section.append(footer);
  return { section, content, heading };
}

export function createTextLink(label: string, href: string, external = false) {
  const link = document.createElement('a');
  link.className = 'section-link';
  link.href = href;
  link.textContent = label;
  if (external) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  return link;
}

export function createDefinitionList(entries: Array<[string, string | undefined]>) {
  const list = document.createElement('dl');
  list.className = 'project-meta';
  entries.filter((entry): entry is [string, string] => Boolean(entry[1])).forEach(([term, value]) => {
    const wrapper = document.createElement('div');
    const label = textElement('dt', '', term);
    const detail = textElement('dd', '', value);
    wrapper.append(label, detail);
    list.append(wrapper);
  });
  return list;
}
