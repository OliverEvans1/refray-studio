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
  content.append(projects);

  const player = document.createElement('article');
  player.className = 'featured-player';
  player.setAttribute('aria-labelledby', 'featured-project-title');
  player.append(
    textElement('p', 'featured-player-kicker', 'Featured project'),
    textElement('h3', 'featured-player-title', portfolioProjects[0].projectName),
    textElement('p', 'featured-player-metadata', portfolioProjects[0].showcaseMetadata ?? ''),
  );
  player.querySelector('.featured-player-title')?.setAttribute('id', 'featured-project-title');

  const transport = document.createElement('div');
  transport.className = 'player-transport';
  const play = document.createElement('button');
  play.className = 'player-play';
  play.type = 'button';
  play.dataset.playerAction = 'toggle';
  play.setAttribute('aria-label', 'Play Krona Moto showreel');
  play.setAttribute('aria-pressed', 'false');
  const playGlyph = document.createElement('span');
  playGlyph.className = 'player-play-glyph';
  playGlyph.setAttribute('aria-hidden', 'true');
  play.append(playGlyph);
  const playText = textElement('span', 'player-play-label', 'Play showreel');
  const durationBadge = textElement('span', 'player-duration-badge', '0:00');
  transport.append(play, playText, durationBadge);

  const timeline = document.createElement('div');
  timeline.className = 'player-timeline';
  const seek = document.createElement('input');
  seek.className = 'player-seek';
  seek.type = 'range';
  seek.min = '0';
  seek.max = '1000';
  seek.value = '0';
  seek.disabled = true;
  seek.setAttribute('aria-label', 'Showreel playback position');
  const currentTime = textElement('time', 'player-current-time', '0:00');
  const totalTime = textElement('time', 'player-total-time', '0:00');
  timeline.append(seek, currentTime, totalTime);

  const secondary = document.createElement('div');
  secondary.className = 'player-secondary-controls';
  const mute = document.createElement('button');
  mute.type = 'button';
  mute.className = 'player-text-control';
  mute.dataset.playerAction = 'mute';
  mute.textContent = 'Sound off';
  mute.setAttribute('aria-label', 'Turn showreel sound on');
  mute.setAttribute('aria-pressed', 'false');
  const fullscreen = document.createElement('button');
  fullscreen.type = 'button';
  fullscreen.className = 'player-text-control player-fullscreen';
  fullscreen.dataset.playerAction = 'fullscreen';
  fullscreen.textContent = 'Fullscreen';
  fullscreen.setAttribute('aria-label', 'Open featured showreel fullscreen');
  secondary.append(mute, fullscreen);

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
  video.setAttribute('aria-label', 'Temporary generated project preview video');
  video.setAttribute('webkit-playsinline', '');
  player.append(transport, timeline, secondary, status, video);
  content.append(player);

  return section;
}
