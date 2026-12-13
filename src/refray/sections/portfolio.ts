import { portfolioProjects, sectionCopy } from '../content/site-content';
import { createSectionShell, textElement } from './shared';

export function renderPortfolioSection() {
  const copy = sectionCopy.portfolio;
  const { section, content, heading } = createSectionShell({
    id: 'portfolio', scene: 4, label: copy.label, title: copy.heading,
    footerLabel: copy.footer,
  });
  heading.id = 'portfolio-heading';
  heading.setAttribute('aria-label', 'SELECTED WORK.');

  const supporting = textElement('p', 'section-lead portfolio-lead', copy.supporting);
  content.append(supporting);

  const projects = document.createElement('ol');
  projects.className = 'project-list portfolio-projects';
  projects.setAttribute('aria-label', 'Selected REFRAY projects');

  portfolioProjects.forEach((project, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'project-card';
    button.type = 'button';
    button.dataset.projectIndex = String(index);
    button.setAttribute('aria-pressed', String(index === 0));
    button.setAttribute('aria-label', `Feature ${project.projectName}: ${project.showcaseMetadata ?? project.projectType ?? 'Selected project'}`);

    const image = document.createElement('img');
    image.src = project.projectPreview;
    image.alt = '';
    image.loading = index === 0 ? 'eager' : 'lazy';
    image.decoding = 'async';
    image.draggable = false;

    const details = document.createElement('span');
    details.className = 'project-card-copy';
    details.append(
      textElement('span', 'project-card-name', project.projectName),
      textElement('span', 'project-card-metadata', project.showcaseMetadata ?? project.projectType ?? ''),
    );
    const arrow = document.createElement('span');
    arrow.className = 'project-card-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    button.append(image, details, arrow);
    item.append(button);
    projects.append(item);
  });

  const player = document.createElement('article');
  player.className = 'featured-player';
  player.setAttribute('aria-labelledby', 'featured-project-title');
  const title = textElement('h3', 'featured-player-title visually-hidden', portfolioProjects[0].projectName);
  title.id = 'featured-project-title';
  player.append(title);

  const transport = document.createElement('div');
  transport.className = 'player-transport';
  const control = (action: string, label: string, paths: string) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.playerAction = action;
    button.setAttribute('aria-label', label);
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
    return button;
  };
  const mute = control('mute', 'Turn showreel sound on', `
    <path d="M3 9h4l5-4v14l-5-4H3z"/>
    <path class="when-off" d="m16 10 5 5m0-5-5 5"/>
    <path class="when-on" d="M16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/>`);
  const play = control('toggle', 'Play showreel', `
    <path class="when-off" fill="currentColor" d="M8 5l11 7-11 7z"/>
    <path class="when-on" stroke-width="3.5" d="M8 6v12m8-12v12"/>`);
  play.className = 'player-play';
  const fullscreen = control('fullscreen', 'Expand project video',
    '<path class="expand-icon" d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/><path class="close-icon" d="M5 5l14 14M19 5 5 19"/>');
  fullscreen.setAttribute('aria-haspopup', 'dialog');
  transport.append(mute, play, fullscreen);

  const timeline = document.createElement('div');
  timeline.className = 'player-timeline';
  timeline.innerHTML = `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path d="M20 76.458 A40 40 0 0 0 80 76.458"/>
      <path class="player-progress" pathLength="1000" d="M20 76.458 A40 40 0 0 0 80 76.458"/>
      <circle cx="20" cy="76.458" r="1.25"/>
    </svg>`;
  const seek = document.createElement('input');
  seek.className = 'player-seek';
  seek.type = 'range';
  seek.min = '0';
  seek.max = '1000';
  seek.value = '0';
  seek.disabled = true;
  seek.setAttribute('aria-label', 'Showreel playback position');
  timeline.append(seek);

  const status = textElement('p', 'player-status visually-hidden', 'Showreel paused.');
  status.setAttribute('aria-live', 'polite');
  status.dataset.playerStatus = '';
  const video = document.createElement('video');
  video.className = 'portfolio-video-source';
  video.dataset.portfolioVideo = '';
  video.preload = 'none';
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('aria-label', 'Project video player');
  video.setAttribute('webkit-playsinline', '');
  player.append(transport, timeline, status, video);
  content.append(player, projects);

  return section;
}
