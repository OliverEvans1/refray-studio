import assert from 'node:assert/strict';
import test from 'node:test';
import { OpticalTimeline } from '../src/glass-engine/timeline.ts';

test('seeking is independent of playback direction and clamps the range', () => {
  const timeline = new OpticalTimeline();
  timeline.seek(0.35);
  const before = timeline.progress;
  timeline.seek(2);
  assert.equal(timeline.progress, 1);
  timeline.seek(-1);
  assert.equal(timeline.progress, 0);
  timeline.seek(0.35);
  assert.equal(timeline.progress, before);
});

test('transport can pause, reverse and resume from a scrubbed position', () => {
  const timeline = new OpticalTimeline();
  timeline.play(1, 2);
  timeline.advance(0.5);
  assert.equal(timeline.progress, 0.25);
  timeline.pause();
  timeline.advance(1);
  assert.equal(timeline.progress, 0.25);
  timeline.play(-1, 2);
  timeline.advance(1);
  assert.equal(timeline.progress, 0);
  assert.equal(timeline.direction, 0);
  timeline.play(1, 2);
  timeline.advance(0.5, 2);
  assert.equal(timeline.progress, 0.5);
  timeline.seek(0.7);
  assert.equal(timeline.direction, 0);
});

test('partial reveal targets can be interrupted and reversed deterministically', () => {
  const timeline = new OpticalTimeline();
  timeline.playTo(0.58, 1);
  timeline.advance(0.4);
  assert.equal(timeline.progress, 0.4);
  timeline.playTo(1, 1);
  timeline.advance(0.2);
  assert.ok(Math.abs(timeline.progress - 0.6) < 1e-12);
  timeline.playTo(0, 1);
  timeline.advance(0.3);
  assert.ok(Math.abs(timeline.progress - 0.3) < 1e-12);
  timeline.advance(0.3);
  assert.equal(timeline.progress, 0);
  assert.equal(timeline.direction, 0);
});

test('nonfinite seeks and invalid temporal values preserve state', () => {
  const timeline = new OpticalTimeline();
  timeline.seek(0.7);
  timeline.seek(Number.NaN);
  timeline.play(1, 0);
  timeline.advance(-0.2);
  timeline.advance(0.2, Number.POSITIVE_INFINITY);
  assert.equal(timeline.progress, 0.7);
  assert.equal(timeline.direction, 0);
});
