import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, PerspectiveCamera, Vector2, Vector3, Vector4 } from 'three';
import { surfacePose, SurfacePointer } from '../src/refray/liquid-glass.ts';

const sample = (progress, seconds = 0, reduced = false) =>
  surfacePose(new Vector4(), progress, seconds, reduced);

test('the hero, node collection and player retain their round silhouettes', () => {
  for (const p of [0, 0.5, 1, 1.5, 4]) assert.equal(sample(p).y, 0);
  for (const p of [2, 2.45, 3, 3.4, 4.5, 5, 7]) {
    assert.ok(sample(p).y > 0);
    assert.notEqual(sample(p, 1).x, sample(p, 2).x);
  }
  for (const p of [5, 5.2, 5.6, 6, 6.5]) assert.equal(sample(p).z, 1);
});

test('the deformation envelope is continuous, seekable and respects reduced motion', () => {
  const values = Array.from({ length: 7001 }, (_, i) => sample(i / 1000));
  for (let i = values.length - 1; i > 0; i--) {
    const progress = i / 1000;
    assert.ok(values[i].clone().sub(values[i - 1]).length() < 0.012);
    assert.deepEqual(sample(progress), values[i]);
    const reduced = sample(progress, 120, true);
    assert.deepEqual(reduced, sample(progress, 0, true));
    assert.equal(reduced.y, 0);
    assert.equal(reduced.w, 0);
  }
});

test('the pointer follows the surface in mesh space and releases outside the sphere', () => {
  const camera = new PerspectiveCamera(35, 2, 0.1, 100);
  camera.position.z = 5;
  camera.updateMatrixWorld();
  const mesh = new Mesh();
  mesh.rotation.y = Math.PI / 2;
  const picker = new SurfacePointer();
  const point = (x, y) => picker.project(new Vector2(x, y), 800, 400, camera, mesh, mesh.position, 1);
  assert.ok(point(400, 200).distanceTo(new Vector3(-1, 0, 0)) < 1e-6);
  assert.ok(point(458, 200).z > 0);
  assert.equal(point(20, 200), null);
  assert.equal(point(-1, 200), null);
});
