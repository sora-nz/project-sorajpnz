import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

async function effectFor(file, component) {
  const source = await readFile(new URL(file, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === component);
  const effect = declaration.body.statements
    .filter(ts.isExpressionStatement)
    .map((node) => node.expression)
    .find((node) => ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect');
  return {
    deps: effect.arguments[1].getText(ast),
    run(context) {
      const js = ts.transpileModule(effect.arguments[0].getText(ast), {
        compilerOptions: { target: ts.ScriptTarget.ES2022 }
      }).outputText;
      return runInNewContext(js, context)();
    }
  };
}

function setup({ motion = true, supported = true, saveData = false } = {}) {
  const observers = [];
  const windowEvents = new EventTarget();
  const document = new EventTarget();
  const preference = Object.assign(new EventTarget(), { matches: motion });
  const connection = Object.assign(new EventTarget(), { saveData });
  const frames = new Map();
  let frame = 0;
  const window = {
    scrollY: 0,
    matchMedia: (query) => {
      assert.equal(query, '(prefers-reduced-motion: no-preference)');
      return preference;
    },
    addEventListener: windowEvents.addEventListener.bind(windowEvents),
    removeEventListener: windowEvents.removeEventListener.bind(windowEvents),
    requestAnimationFrame(callback) { frames.set(++frame, callback); return frame; },
    cancelAnimationFrame: (id) => frames.delete(id)
  };
  class Observer {
    constructor(callback) { this.callback = callback; this.targets = new Set(); observers.push(this); }
    observe(target) { this.targets.add(target); }
    disconnect() { this.targets.clear(); }
    enter(target, isIntersecting = true) { this.callback([{ target, isIntersecting }]); }
  }
  const context = { window, document, IntersectionObserver: supported ? Observer : undefined, navigator: { connection } };
  const setMotion = (matches) => {
    preference.matches = matches;
    preference.dispatchEvent(new Event('change'));
  };
  return { context, observers, frames, windowEvents, preference, connection, setMotion };
}

const home = await effectFor('../src/pages/Home.tsx', 'Home');
assert.equal(home.deps, '[locale]');
for (const motion of [true, false]) {
  const env = setup({ motion });
  const items = [{ dataset: {} }, { dataset: {} }];
  const stop = home.run({ ...env.context, main: { current: { querySelectorAll: () => items } } });
  const observer = env.observers[0];
  assert.equal(observer.targets.size, motion ? 2 : 0);
  env.setMotion(true);
  observer.enter(items[0]);
  assert.equal(items[0].dataset.revealed, 'true');
  assert.equal(items[1].dataset.revealed, undefined);
  observer.enter(items[0], false);
  assert.equal(items[0].dataset.revealed, undefined);
  observer.enter(items[0]);
  assert.equal(items[0].dataset.revealed, 'true');
  env.setMotion(false);
  assert.equal(items[0].dataset.revealed, undefined);
  assert.equal(observer.targets.size, 0);
  stop();
  env.setMotion(true);
  assert.equal(observer.targets.size, 0, 'Cleaned up media-query listener does not reconnect an old locale');
}
assert.equal(home.run({ ...setup({ supported: false }).context, main: { current: { querySelectorAll: () => [] } } }), undefined);

const coast = await effectFor('../src/components/home/HomeHero.tsx', 'HomeHero');
for (const options of [{}, { motion: false }, { saveData: true }, { supported: false }]) {
  const env = setup(options);
  const attrs = new Map();
  const styles = new Map();
  const media = {
    set src(value) { attrs.set('src', value); },
    hasAttribute: (key) => attrs.has(key),
    removeAttribute: (key) => attrs.delete(key),
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    load() {}
  };
  const hero = {};
  const playIntent = { current: true };
  const stop = coast.run({
    ...env.context, hero: { current: hero }, art: { current: { style: {
      setProperty: (key, value) => styles.set(key, value),
      removeProperty: (key) => styles.delete(key)
    } } }, video: { current: media }, playIntent, setAvailable: () => {}, coastVideo: '/coast.mp4'
  });
  assert.equal(attrs.has('src'), false, 'No video request before observation');
  const obs = env.observers[0];
  if (!obs) { assert.equal(stop, undefined); continue; }
  obs.enter(hero);
  if (options.motion === false || options.saveData) {
    assert.equal(attrs.has('src'), false, 'Reduced motion and data saver do not fetch video');
    assert.equal(styles.size, 0);
  } else {
    assert.equal(media.paused, false);
    assert.equal(attrs.get('src'), '/coast.mp4');
    env.context.window.scrollY = 240;
    env.windowEvents.dispatchEvent(new Event('scroll'));
    env.windowEvents.dispatchEvent(new Event('scroll'));
    assert.equal(env.frames.size, 1, 'Many scroll events schedule one frame');
    const [frameId, draw] = env.frames.entries().next().value;
    env.frames.delete(frameId);
    draw();
    const firstProgress = Number(styles.get('--scene-progress'));
    assert.ok(firstProgress > 0 && firstProgress < 0.6, 'The scene eases rather than jumping directly to its scroll target');
    for (let count = 0; env.frames.size && count < 100; count += 1) {
      const [id, step] = env.frames.entries().next().value;
      env.frames.delete(id);
      step();
    }
    assert.equal(env.frames.size, 0, 'Frames stop after the scene reaches its target');
    assert.ok(Number(styles.get('--scene-scale')) < 0.93, 'The background visibly scales with scroll');
    assert.ok(parseFloat(styles.get('--scene-height')) < 75, 'The crop opens to a wider landscape as the scene shrinks');
    obs.enter(hero, false);
    assert.equal(media.paused, true);
    assert.equal(env.frames.size, 0);
    playIntent.current = false;
    obs.enter(hero);
    assert.equal(media.paused, true, 'Viewport return respects a manual pause');
    env.setMotion(false);
    assert.equal(attrs.has('src'), false);
    assert.equal(styles.size, 0, 'Switching to reduced motion clears parallax');
  }
  stop();
  assert.equal(obs.targets.size, 0);
  assert.equal(env.frames.size, 0);
}

console.log('PASS: Home section re-entry, reveal fallback and cleanup; video visibility, pause intent, data saver and reduced-motion switching');
