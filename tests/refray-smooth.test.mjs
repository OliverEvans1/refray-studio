import assert from 'node:assert/strict';
import test from 'node:test';
import { Texture, PerspectiveCamera, Scene, Vector3 } from 'three';
import { GlassStudio } from '../src/refray/procedural-glass.ts';
import { GlassInterior } from '../src/refray/glass-interior.ts';
import { GlassDolly } from '../src/refray/glass-dolly.ts';
import { fusionPhase, GlassFusion } from '../src/refray/glass-fusion.ts';
import { surfacePose } from '../src/refray/liquid-glass.ts';
import { Vector4 } from 'three';

test('pullback keeps the glass to the right without horizontal reversals or endpoint jumps', () => {
  for (const aspect of [1.32, 1.6, 16 / 9, 2.15]) {
    const camera = new PerspectiveCamera(35, aspect);
    const center = new Vector3(1.34, -.22, 0);
    const radius = 1.21 * .98;
    const endX = center.x - 2 * 20.5 * Math.tan(Math.PI * 35 / 360) * .37 * aspect;
    const start = new Vector3(-.65, -.95, 3.85);
    const end = new Vector3(endX, 1.05, 20.5);
    const path = new GlassDolly();
    const sample = t => {
      path.update(camera, center, radius, t, start, new Vector3(.18, -1.2, 0), end, new Vector3(endX, -.6, 0));
      camera.updateMatrixWorld(true);
      const local = center.clone().applyMatrix4(camera.matrixWorldInverse);
      const focal = camera.projectionMatrix.elements[0];
      return .5 - .5 * focal * local.x * local.z / (local.z ** 2 - radius ** 2);
    };
    const from = sample(0);
    assert.ok(camera.position.distanceTo(start) < 1e-10);
    const to = sample(1);
    assert.ok(camera.position.distanceTo(end) < 1e-10);
    assert.ok(Math.abs(to - .87) < .003);
    for (let i = 100; i >= 0; i--) {
      const t = i / 100;
      const x = sample(t);
      assert.ok(x > .65 && x < 1.02);
      assert.ok(Math.abs(x - (from + (to - from) * t)) < 1e-10);
    }
  }
});

test('splitting and rejoining share the same liquid surface at mirrored scroll positions', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1.7);
  scene.environment = new Texture({width:768,height:1024});
  const fusion = new GlassFusion(scene, new GlassStudio(scene, new Vector4(), new Vector4(), new GlassInterior()));
  for (const phase of [1, 1.16, 1.2, 1.35, 1.6, 1.74, 1.76, 2]) {
    const expected = phase >= 1.19 && phase < 1.742;
    for (const progress of [2 - phase, phase]) {
      const nodes = Array.from({ length: 6 }, () => ({
        mesh: { visible: true, position: new Vector3(), scale: new Vector3(.35, .35, .35) },
      }));
      assert.ok(Math.abs(fusionPhase(progress) - phase) < 1e-12);
      fusion.update(fusionPhase(progress), camera, new Vector3(), .7, nodes);
      assert.equal(fusion.active, expected);
      assert.ok(nodes.every(({ mesh }) => mesh.visible !== expected));
    }
  }
  fusion.dispose();
  assert.equal(scene.children.length, 0);
});

test('pricing glass moves while the contact point remains constrained', () => {
  const a = surfacePose(new Vector4(), 6, 1, false);
  const b = surfacePose(new Vector4(), 6, 2, false);
  assert.notEqual(a.x, b.x);
  assert.ok(a.y > 0 && a.y < .6);
  assert.equal(a.z, 1);
  assert.equal(surfacePose(new Vector4(), 6, 2, true).y, 0);
});
