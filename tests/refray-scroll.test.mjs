import assert from 'node:assert/strict';
import test from 'node:test';
import { ScrollTimeline } from '../src/refray/scroll-timeline.ts';

function measuredTimeline(height, chapterHeight = height) {
  const timeline = new ScrollTimeline();
  const chapters = Array.from({ length: 8 }, (_, i) => ({ offsetTop: i * chapterHeight }));
  globalThis.document = { documentElement: { clientHeight: height, scrollHeight: 8 * chapterHeight } };
  try {
    timeline.measure(chapters);
  } finally {
    delete globalThis.document;
  }
  return timeline;
}

test('the first wheel delta at Intelligence starts the exit and reverses exactly', () => {
  for (const height of [768, 900, 1080, 1440]) {
    const timeline = measuredTimeline(height);
    assert.equal(timeline.progress(height), 1);
    assert.ok(timeline.progress(height + 1) > 1);
    const first = timeline.progress(height + 100);
    assert.ok(first > 1.07 && first < 1.16);
    assert.ok(timeline.progress(height + 200) > first);
    assert.equal(timeline.progress(height + 100), first);
    assert.equal(timeline.progress(height), 1);
  }
});

test('scrolling both ways crosses every chapter without discontinuities or overshoot', () => {
  const timeline = measuredTimeline(900);
  const samples = Array.from({ length: 6301 }, (_, y) => timeline.progress(y));
  assert.equal(timeline.progress(-250), 0);
  assert.equal(timeline.progress(6700), 7);
  for (let i = 0; i < 8; i++) assert.equal(samples[i * 900], i);
  for (let y = samples.length - 1; y > 0; y--) {
    const delta = samples[y] - samples[y - 1];
    assert.ok(delta >= 0 && delta < 0.002);
    assert.equal(timeline.progress(y), samples[y]);
  }
});

test('short screens use actual section offsets and the last reachable scroll position', () => {
  const timeline = measuredTimeline(667, 720);
  assert.equal(timeline.progress(720), 1);
  assert.ok(timeline.progress(732) > 1);
  assert.equal(timeline.progress(6 * 720), 6);
  assert.equal(timeline.progress(8 * 720 - 667), 7);
});
