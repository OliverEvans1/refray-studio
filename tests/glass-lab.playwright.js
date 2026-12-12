// Playwright MCP browser_run_code_unsafe callback. Start the Vite dev server first.
async (page) => {
  const url = 'http://127.0.0.1:5173/glass-lab.html';
  const errors = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const results = [];
  const checkDone = (label) => results.push(label);
  const wait = async (fn, argument) => {
    try {
      await page.waitForFunction(fn, argument, { timeout: 8000 });
    } catch (error) {
      throw new Error(`${fn}: ${error.message}`, { cause: error });
    }
  };
  const live = () => page.locator('#lab[data-live="true"]').waitFor({ timeout: 10000 });

  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(url);
  await page.bringToFront();
  await live();
  await page.mouse.up();
  await page.mouse.move(20, 20);
  await wait(() => window.glassLab.scene.diagnostics.fps > 5);
  const device = await page.evaluate(() => {
    const gl = document.querySelector('#glass-canvas').getContext('webgl2');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      adapter: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      ua: navigator.userAgent,
      visible: document.visibilityState,
      antialias: gl.getContextAttributes().antialias,
    };
  });

  const measure = async () => {
    await page.bringToFront();
    return page.evaluate(async () => {
    const times = [];
    const start = performance.now();
    await new Promise((resolve) => {
      let previous;
      const step = (stamp) => {
        if (previous !== undefined) times.push(stamp - previous);
        previous = stamp;
        if (stamp - start < 4200) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    const span = times.reduce((sum, value) => sum + value, 0);
    times.sort((a, b) => a - b);
    return {
      fps: Math.round(times.length * 1000 / span),
      p50Ms: Number(times[Math.floor(times.length * 0.50)].toFixed(2)),
      p95Ms: Number(times[Math.floor(times.length * 0.95)].toFixed(2)),
      frameCount: times.length,
      canvas: {
        width: document.querySelector('canvas').width,
        height: document.querySelector('canvas').height,
      },
      diagnostics: window.glassLab.scene.diagnostics,
    };
    });
  };

  const desktop = await measure();
  await page.screenshot({ path: 'output/playwright/glass-lab-desktop.png' });
  await page.bringToFront();
  await page.mouse.up();
  await page.bringToFront();
  const bounds = await page.locator('#glass-canvas').boundingBox();
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  await page.mouse.move(centerX, centerY);
  await wait(() => window.glassLab.glass.hoverWeight > 0.9);
  await page.mouse.move(20, 20);
  await wait(() => window.glassLab.glass.hoverWeight < 0.1);
  const camera = () => page.evaluate(() => window.glassLab.scene.interaction.orbit.object.position.toArray());
  const before = await camera();
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  try {
    await page.mouse.move(centerX + 135, centerY + 36, { steps: 8 });
  } finally {
    await page.mouse.up();
  }
  const after = await camera();
  check(Math.hypot(...after.map((value, i) => value - before[i])) > 0.3, 'Drag must orbit the camera');
  await page.getByRole('button', { name: 'Reset view' }).click();
  await page.locator('#glass-canvas').focus();
  await page.keyboard.press('ArrowLeft');
  check(JSON.stringify(await camera()) !== JSON.stringify(before), 'Arrow keys must orbit');
  await page.getByRole('button', { name: 'Reset view' }).click();
  checkDone('Raycast hover, mouse orbit, keyboard orbit, camera reset');

  await page.getByRole('button', { name: 'Active', exact: true }).click();
  await page.bringToFront();
  await wait(() => window.glassLab.glass.progress === 1);
  await page.getByRole('button', { name: 'Reverse' }).click();
  await wait(() => window.glassLab.glass.progress < 0.92);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const frozen = await page.evaluate(() => window.glassLab.glass.progress);
  await page.waitForTimeout(330);
  check(frozen === await page.evaluate(() => window.glassLab.glass.progress), 'Pause must stop transition progress');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await wait(() => window.glassLab.glass.progress === 1);
  await page.getByRole('button', { name: 'Scroll test' }).click();
  const scroll = page.locator('#scroll-test');
  const scrollTo = (progress) => scroll.evaluate(
    (element, value) => { element.scrollTop = Math.round((element.scrollHeight - element.clientHeight) * value); },
    progress,
  );
  const seek = async (value) => {
    await scrollTo(value);
    await wait((target) => Math.abs(window.glassLab.glass.progress - target) < 0.005, value);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const pose = () => page.evaluate(() => window.glassLab.glass.geometry.lenses.map(
    (lens) => [...lens.position.toArray(), ...lens.rotation.toArray()],
  ));
  await seek(0.37);
  const forward = await pose();
  await seek(0.82);
  await seek(0.37);
  check(JSON.stringify(forward) === JSON.stringify(await pose()), 'Same scroll progress must yield identical geometry');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await wait(() => window.glassLab.glass.progress === 0 &&
    document.querySelector('#scroll-test').scrollTop === 0 && window.glassLab.scene.interaction.enabled);
  await page.getByRole('button', { name: 'Scroll test' }).click();
  checkDone('Idle, Reveal, Active, Play, Pause, Reverse and deterministic scroll seek');

  const change = (id, value) => page.locator(`#${id}`).evaluate((input, number) => {
    input.value = String(number);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  await change('ior', 1.71);
  await wait(() => window.glassLab.glass.optical.shell.uniforms.uIOR.value === 1.71);
  await page.locator('#optical-model').selectOption('solid');
  await wait(() => window.glassLab.glass.opticalModel === 'solid' && window.glassLab.glass.optical.shell.uniforms.uHollow.value === false);
  await page.locator('#optical-model').selectOption('hollow');
  await wait(() => window.glassLab.glass.optical.shell.uniforms.uHollow.value === true);
  await page.getByRole('tab', { name: 'Material' }).focus();
  await page.keyboard.press('ArrowRight');
  check(await page.getByRole('tab', { name: 'Lenses' }).getAttribute('aria-selected') === 'true', 'Keyboard tab selection');
  await page.keyboard.press('ArrowRight');
  check(await page.getByRole('tab', { name: 'Studio' }).getAttribute('aria-selected') === 'true', 'Keyboard tab selection');
  const reflectionMap = () => page.evaluate(() => window.glassLab.glass.optical.shell.uniforms.uReflectionMap.value.uuid);
  const silver = await reflectionMap();
  await page.locator('#lighting-preset').selectOption('dark-field');
  await wait((initial) => window.glassLab.glass.optical.shell.uniforms.uReflectionMap.value.uuid !== initial, silver);
  const dark = await reflectionMap();
  await page.locator('#lighting-preset').selectOption('soft-vault');
  await wait((prior) => window.glassLab.glass.optical.shell.uniforms.uReflectionMap.value.uuid !== prior, dark);
  const vault = await reflectionMap();
  await page.locator('#lighting-preset').selectOption('soft-vault-clear');
  await wait(() => window.glassLab.glass.optical.shell.uniforms.uRoughness.value === 0.01);
  await page.getByRole('tab', { name: 'Material' }).click();
  check(await page.locator('#roughness').inputValue() === '0.01', 'Material controls must show the finish values');
  await change('roughness', 0.025);
  await wait(() => window.glassLab.glass.optical.shell.uniforms.uRoughness.value === 0.025);
  await page.getByRole('tab', { name: 'Studio' }).click();
  await page.locator('#lighting-preset').selectOption('soft-vault-crystal');
  await wait(() => window.glassLab.glass.optical.shell.uniforms.uWall.value === 0.18);
  await page.locator('#lighting-preset').selectOption('soft-vault-cinematic');
  await wait(() => window.glassLab.glass.optical.shell.uniforms.uRoughness.value === 0.02);
  await page.locator('#lighting-preset').selectOption('soft-vault-clear');
  await wait(() => window.glassLab.glass.optical.shell.uniforms.uRoughness.value === 0.025);
  await page.locator('#lighting-preset').selectOption('soft-vault');
  await wait((original) => {
    const u = window.glassLab.glass.optical.shell.uniforms;
    return u.uReflectionMap.value.uuid === original && u.uRoughness.value === 0.035 &&
      u.uIOR.value === 1.50 && u.uCycloramaGain.value === 1;
  }, vault);
  await change('azimuth', 33);
  await change('exposure', 1.19);
  await wait(() => Math.abs(window.glassLab.glass.optical.shell.uniforms.uReflectionRotation.value.elements[0] - Math.cos(33 * Math.PI / 180)) < 0.001);
  await change('rotation', 35);
  await change('scale', 0.91);
  await wait(() => window.glassLab.glass.geometry.root.scale.x === 0.91);
  await page.locator('#quality').selectOption('high');
  await wait(() => window.glassLab.scene.diagnostics.quality === 'high');
  await page.getByRole('button', { name: 'Hide UI' }).click();
  check(!await page.locator('#inspector').isVisible(), 'Hide UI must hide controls');
  await page.keyboard.press('Escape');
  check(await page.locator('#inspector').isVisible(), 'Escape must restore controls');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await wait(() => window.glassLab.glass.optical.shell.uniforms.uIOR.value === 1.5);
  check(await page.locator('#lighting-preset').inputValue() === 'refray-signature', 'Reset must restore REFRAY Signature');
  checkDone('Solid and hollow optics, HDR presets, Soft Vault finish tuning and restoration, lighting rotation, focus and reset');

  await page.getByRole('tab', { name: 'Lenses' }).click();
  const master = page.getByRole('checkbox', { name: 'Internal lenses' });
  const rear = page.getByRole('checkbox', { name: 'Rear lens' });
  const core = page.getByRole('checkbox', { name: 'Core lens' });
  const front = page.getByRole('checkbox', { name: 'Front lens' });
  const meshes = (count) => wait((value) => window.glassLab.scene.diagnostics.meshes === value, count);
  const calls = () => page.evaluate(() => window.glassLab.scene.diagnostics.calls);
  await meshes(1);
  check(!await master.isChecked(), 'REFRAY Signature starts with internal lenses disabled');
  const callsWithoutLenses = await calls();
  await master.check();
  await meshes(4);
  await wait((initial) => window.glassLab.scene.diagnostics.calls > initial, callsWithoutLenses);
  const callsWithLenses = await calls();
  await master.uncheck();
  await meshes(1);
  await wait((allCalls) => window.glassLab.scene.diagnostics.calls < allCalls, callsWithLenses);
  check(await rear.isDisabled() && await core.isDisabled() && await front.isDisabled(), 'Master disables individual controls');
  await master.check();
  await meshes(4);
  await rear.uncheck();
  await meshes(3);
  await core.uncheck();
  await meshes(2);
  await front.uncheck();
  await meshes(1);
  await front.check();
  await master.uncheck();
  await meshes(1);
  await master.check();
  await meshes(2);
  check(await front.isChecked() && !await rear.isChecked() && !await core.isChecked(), 'Master must restore the selected combination');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await meshes(1);
  check(!await master.isChecked() && await rear.isChecked() && await core.isChecked() && await front.isChecked(), 'Reset must restore the lens-free REFRAY Signature default');
  await master.uncheck();
  checkDone('Master and individual lens visibility, render-pass statistics, and reset');

  await page.getByRole('tab', { name: 'Content' }).click();
  await page.locator('#content-source').selectOption('demo');
  await page.bringToFront();
  await wait(() => window.glassLab.glass.content.videoTime > 0.3);
  await page.locator('#video-mode').selectOption('depth');
  await change('video-fill', 1.12);
  await wait(() => window.glassLab.glass.optical.shell.uniforms.uVideoMode.value === 1 &&
    window.glassLab.glass.optical.shell.uniforms.uVideoTuning.value.x === 1.12);
  await page.locator('#video-speed').selectOption('1.5');
  await wait(() => window.glassLab.glass.content.playbackRate === 1.5);
  await page.locator('#video-loop').uncheck();
  await wait(() => window.glassLab.glass.content.videoLoop === false);
  check(await page.evaluate(() => window.glassLab.scene.diagnostics.meshes === 1), 'Video must fill the optical shell without adding an interior screen mesh');
  await page.getByRole('tab', { name: 'Lenses' }).click();
  await master.check();
  await meshes(4);
  await page.getByRole('tab', { name: 'Content' }).click();
  await page.bringToFront();
  const video = await measure();
  await page.screenshot({ path: 'output/playwright/glass-lab-video.png' });
  await page.getByRole('button', { name: 'Pause video' }).click();
  const paused = await page.evaluate(() => window.glassLab.glass.content.videoTime);
  await page.waitForTimeout(280);
  check(paused === await page.evaluate(() => window.glassLab.glass.content.videoTime), 'Video pause must freeze the media clock');
  await page.getByRole('button', { name: 'Play video' }).click();
  await wait((time) => Math.abs(window.glassLab.glass.content.videoTime - time) > 0.1, paused);
  await page.locator('#content-source').selectOption('file');
  await page.locator('#media-file').setInputFiles('public/glass/optical-fallback.webp');
  await wait(() => window.glassLab.glass.content.hasContent && window.glassLab.glass.content.videoTime === null);
  await page.locator('#content-source').selectOption('none');
  await wait(() => !window.glassLab.glass.content.hasContent);
  await page.locator('#content-source').selectOption('demo');
  await wait(() => window.glassLab.glass.content.videoDuration > 0);
  await page.locator('#content-source').selectOption('file');
  await page.locator('#media-file').setInputFiles('public/glass/optical-demo.mp4');
  await wait(() => window.glassLab.glass.content.videoTime > 0);
  checkDone('Spherical video path, Immersive/Optical Depth controls, seek, loop, speed, pause, and local video/image replacement');

  await page.getByRole('tab', { name: 'Material' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await live();
  await wait(() => window.glassLab.scene.diagnostics.quality === 'low');
  await wait(() => window.glassLab.scene.diagnostics.fps > 5);
  const mobileViewport = await measure();
  check(mobileViewport.diagnostics.triangles < desktop.diagnostics.triangles / 2, 'Narrow cold load must use the reduced model');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile layout must fit horizontally');
  await page.screenshot({ path: 'output/playwright/glass-lab-mobile.png', fullPage: true });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await live();
  check(await page.evaluate(() => !window.glassLab.glass.animating), 'Reduce motion must stop ambient motion');
  checkDone('390 px responsive layout, reduced GLB, automatic Low profile, reduced motion');

  const fallback = await page.context().newPage();
  fallback.on('pageerror', (error) => errors.push(String(error)));
  await fallback.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...parameters) {
      return type === 'webgl2' ? null : original.call(this, type, ...parameters);
    };
  });
  await fallback.goto(url);
  await fallback.locator('#lab[data-live="false"]').waitFor();
  await fallback.waitForFunction(() => {
    const image = document.querySelector('#poster');
    return image.complete && image.naturalWidth > 0;
  });
  check(await fallback.locator('#inspector').evaluate((inspector) => inspector.inert), 'Fallback must disable 3D controls');
  await fallback.close();
  await page.bringToFront();
  checkDone('WebGL 2 failure displays the offline render and disables 3D controls');
  check(errors.length === 0, errors.join('\n'));

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await live();
  return { results, device, desktop, video, mobileViewport, errors };
}
