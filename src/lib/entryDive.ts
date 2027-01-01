import { PETALS } from './petals';

const LILAC = '#CBC2E6';
const PURPLE = '#8F84B8';
const DEEP_PURPLE = '#655A93';

/** In the coordinates of the logo file: where all petals meet, and the round head of the largest one. */
const CENTER = { x: 47, y: 82 };
const HEAD = { x: 85, y: 29.4, radius: 14 };
const SYMBOL_WIDTH = 100;
const SYMBOL_MIDDLE = { x: 50.9, y: 52.2 };

/** The flowers that fly past. Each fills the screen in the next color. */
const FLOWERS = [PURPLE, LILAC, DEEP_PURPLE];
const FLOWER_PETALS = 12;
const FLOWER_CORE = 52;

const DIVE_MS = 620;
const FLOWER_START_MS = 380;
const FLOWER_GAP_MS = 150;
const FLOWER_MS = 640;
const SYMBOL_START_MS = 920;
const PETAL_GAP_MS = 70;
const PETAL_MS = 320;
const SYMBOL_DONE_MS = SYMBOL_START_MS + PETAL_GAP_MS * (PETALS.length - 1) + PETAL_MS;
const WINDOW_MS = 760;
const FLY_OUT_SPEED = 1.35;

interface Spot {
  x: number;
  y: number;
  radius: number;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
/** Equal steps look like an even zoom only when the size is multiplied, not added to. */
const zoom = (from: number, to: number, amount: number) => from * (to / from) ** amount;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Finds the dot of the question mark by drawing it, because its place depends on the font that loaded. */
function findDot(mark: HTMLElement): Spot {
  const text = mark.textContent!.trim();
  const rect = mark.getBoundingClientRect();
  // An empty box stands on the baseline of the text.
  const box = document.createElement('span');
  box.style.display = 'inline-block';
  mark.append(box);
  const baseline = box.getBoundingClientRect().bottom;
  box.remove();

  const style = getComputedStyle(mark);
  const size = Math.ceil(parseFloat(style.fontSize) * 2);
  const drawnBaseline = Math.round(size * 0.7);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  ctx.textAlign = 'left';
  ctx.direction = 'ltr';
  const { width } = ctx.measureText(text);
  ctx.fillText(text, 0, drawnBaseline);

  const { data } = ctx.getImageData(0, 0, size, size);
  let top = -1;
  let bottom = -1;
  let left = size;
  let right = 0;
  // Upwards from the lowest ink to the gap between the dot and the hook.
  for (let y = size - 1; y >= 0; y--) {
    let hasInk = false;
    for (let x = 0; x < size; x++) {
      if (data[(y * size + x) * 4 + 3] < 128) continue;
      hasInk = true;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    if (hasInk) {
      top = y;
      if (bottom < 0) bottom = y;
    } else if (bottom >= 0) break;
  }

  // The mark is a little larger while the mouse is on it.
  const scale = rect.width / width;
  return {
    x: rect.left + ((left + right + 1) / 2) * scale,
    y: baseline + ((top + bottom + 1) / 2 - drawnBaseline) * scale,
    radius: Math.max(2, ((bottom - top + 1) / 2) * scale),
  };
}

/** Where the dive starts, and its color: the question mark on computers, the largest petal on phones. */
function findStart(page: HTMLElement): { spot: Spot; color: string } {
  const mark = page.querySelector<HTMLElement>('[data-dive=mark]');
  if (mark?.offsetWidth) return { spot: findDot(mark), color: getComputedStyle(mark).color };

  const symbol = page.querySelector<SVGSVGElement>('[data-dive=symbol]')!;
  const toScreen = symbol.getScreenCTM()!;
  const head = new DOMPoint(HEAD.x, HEAD.y).matrixTransform(toScreen);
  return {
    spot: { x: head.x, y: head.y, radius: HEAD.radius * toScreen.a },
    color: getComputedStyle(symbol).fill,
  };
}

interface Scene {
  /** Ties the dive to the login page that is now on screen. */
  attach: (page: HTMLElement) => void;
  /** Gives the login page back as it was. */
  detach: () => void;
  /** `time` runs from the login page to the finished symbol, `opening` from there into the app. */
  draw: (time: number, opening: number) => void;
  remove: () => void;
}

const findPage = () => document.querySelector<HTMLElement>('[data-entry-page]');
const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function createScene(): Scene {
  const petals = PETALS.map((outline) => new Path2D(outline));
  const largest = petals[petals.length - 1];
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:200';
  document.body.append(canvas);
  const ctx = canvas.getContext('2d')!;

  let login: { page: HTMLElement; spot: Spot; color: string } | null = null;
  let detach = () => {};

  const attach = (page: HTMLElement) => {
    login = { page, ...findStart(page) };
    const { spot } = login;
    // Otherwise the growing page makes the document larger, and phones zoom out to fit it.
    const frameAround = page.parentElement!;
    frameAround.style.overflow = 'hidden';
    page.style.willChange = 'transform';
    page.style.transformOrigin = `${spot.x}px ${spot.y - page.getBoundingClientRect().top}px`;

    // All petals light up, whatever they were showing.
    const lit = Array.from(page.querySelectorAll<SVGPathElement>('[data-dive=symbol] path'));
    const opacities = lit.map((petal) => petal.style.opacity);
    for (const petal of lit) {
      petal.style.animation = 'none';
      petal.style.opacity = '1';
    }

    detach = () => {
      frameAround.style.overflow = '';
      page.style.willChange = '';
      page.style.transform = '';
      lit.forEach((petal, i) => {
        petal.style.animation = '';
        petal.style.opacity = opacities[i];
      });
      detach = () => {};
    };
  };

  /** Draws in logo coordinates, with `anchor` at the given place on the screen. */
  const inLogoSpace = (x: number, y: number, scale: number, anchor: { x: number; y: number }, paint: () => void) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-anchor.x, -anchor.y);
    paint();
    ctx.restore();
  };

  const drawFlower = (x: number, y: number, scale: number, rotation: number) => {
    ctx.beginPath();
    ctx.arc(x, y, FLOWER_CORE * scale, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < FLOWER_PETALS; i++) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation + (i * Math.PI * 2) / FLOWER_PETALS);
      ctx.scale(scale, scale);
      ctx.translate(-CENTER.x, -CENTER.y);
      ctx.fill(largest);
      ctx.restore();
    }
  };

  const draw = (time: number, opening: number) => {
    // Closing the keyboard changes the size halfway through.
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const pixels = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== Math.round(width * pixels) || canvas.height !== Math.round(height * pixels)) {
      canvas.width = Math.round(width * pixels);
      canvas.height = Math.round(height * pixels);
    }
    ctx.setTransform(pixels, 0, 0, pixels, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const middle = { x: width / 2, y: height / 2 };
    const reach = Math.hypot(width, height) / 2;

    // 1. Into the dot. The page and the dot grow together, so the camera seems to move.
    let { x, y } = middle;
    const dive = clamp(time / DIVE_MS) ** 1.7;
    if (login && dive < 1) {
      const { page, spot, color } = login;
      const growth = zoom(1, (reach * 1.1) / spot.radius, dive);
      x = mix(spot.x, middle.x, dive);
      y = mix(spot.y, middle.y, dive);
      page.style.transform = `translate(${x - spot.x}px, ${y - spot.y}px) scale(${Math.min(growth, 14)})`;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, spot.radius * growth, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = login?.color ?? DEEP_PURPLE;
      ctx.fillRect(0, 0, width, height);
    }

    // 2. Past the flowers, each opening inside the one before.
    FLOWERS.forEach((flowerColor, i) => {
      const progress = clamp((time - FLOWER_START_MS - i * FLOWER_GAP_MS) / FLOWER_MS);
      if (progress === 0) return;
      ctx.fillStyle = flowerColor;
      const size = ((reach * 1.15) / FLOWER_CORE) * progress ** 2.6;
      drawFlower(x, y, size, (i % 2 ? -1 : 1) * (1 - progress) * 1.4);
    });

    // 3. The symbol opens, and keeps moving while something is still loading.
    const symbolScale = Math.min(width * 0.6, height * 0.5, 420) / SYMBOL_WIDTH;
    if (opening === 0) {
      ctx.fillStyle = LILAC;
      petals.forEach((petal, i) => {
        const unfold = easeOut(clamp((time - SYMBOL_START_MS - i * PETAL_GAP_MS) / PETAL_MS));
        if (unfold === 0) return;
        const waiting = Math.max(0, time - SYMBOL_DONE_MS - 250);
        const breath = waiting === 0 ? 0 : (1 - Math.cos(waiting / 260 - i * 0.7)) / 2;
        ctx.globalAlpha = unfold * (1 - breath * clamp(waiting / 400) * 0.55);
        inLogoSpace(middle.x, middle.y, symbolScale, SYMBOL_MIDDLE, () => {
          ctx.translate(CENTER.x, CENTER.y);
          ctx.rotate((1 - unfold) * -0.9);
          ctx.scale(mix(0.3, 1, unfold), mix(0.3, 1, unfold));
          ctx.translate(-CENTER.x, -CENTER.y);
          ctx.fill(petal);
        });
      });
      ctx.globalAlpha = 1;
      return;
    }

    // 4. The petals turn into windows, and the camera flies out through the largest one.
    const fly = easeInOut(opening);
    const scale = zoom(symbolScale, (reach * 1.15) / HEAD.radius, opening ** 1.6);
    const headX = mix(middle.x + (HEAD.x - SYMBOL_MIDDLE.x) * symbolScale, middle.x, fly);
    const headY = mix(middle.y + (HEAD.y - SYMBOL_MIDDLE.y) * symbolScale, middle.y, fly);
    const glass = 1 - clamp(opening / 0.4);
    ctx.fillStyle = LILAC;
    for (const [mode, alpha] of [['destination-out', 1], ['source-over', glass]] as const) {
      ctx.globalCompositeOperation = mode;
      ctx.globalAlpha = alpha;
      inLogoSpace(headX, headY, scale, HEAD, () => petals.forEach((petal) => ctx.fill(petal)));
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  };

  return {
    attach,
    detach: () => detach(),
    draw,
    remove: () => {
      detach();
      canvas.remove();
    },
  };
}

/** Calls `step` with the passed milliseconds on every frame, until it returns false. */
const eachFrame = (step: (elapsed: number) => boolean) =>
  new Promise<void>((resolve) => {
    let startedAt: number | null = null;
    const frame = (now: number) => {
      startedAt ??= now;
      if (step(now - startedAt)) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });

/** React has drawn the new page after this. */
const nextPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/**
 * Flies from the login page into the app: into the dot of the question mark, past a few flowers made
 * of petals, and out through the petals of the symbol.
 *
 * Resolves as soon as the login page is covered, so the app can load behind it. Call the returned
 * function when the app is on the page to open it.
 */
export async function diveIntoApp(): Promise<() => void> {
  const page = findPage();
  if (!page || prefersStill()) return () => {};

  const scene = createScene();
  scene.attach(page);
  // Closes the phone keyboard, which would hide half of it.
  (document.activeElement as HTMLElement | null)?.blur();

  let isReady = false;
  let onCovered = () => {};
  const covered = new Promise<void>((resolve) => (onCovered = resolve));

  void eachFrame((time) => {
    scene.draw(time, 0);
    if (time >= DIVE_MS) onCovered();
    return !isReady || time < SYMBOL_DONE_MS + 60;
  })
    .then(() =>
      eachFrame((elapsed) => {
        scene.draw(SYMBOL_DONE_MS, Math.max(0.001, elapsed / WINDOW_MS));
        return elapsed < WINDOW_MS;
      })
    )
    .finally(scene.remove);

  await covered;
  scene.detach();
  return () => void nextPaint().then(() => (isReady = true));
}

/**
 * The same flight backwards, and a little faster: the app closes into the petals, and the camera
 * comes out of the question mark on the login page.
 *
 * Resolves as soon as the app is covered. Call the returned function when the login page is there.
 */
export async function flyOutOfApp(): Promise<() => void> {
  if (prefersStill()) return () => {};

  const scene = createScene();
  const closeMs = WINDOW_MS / FLY_OUT_SPEED;
  await eachFrame((elapsed) => {
    scene.draw(SYMBOL_DONE_MS, Math.max(0, 1 - elapsed / closeMs));
    return elapsed < closeMs;
  });

  let isReady = false;
  const waited = eachFrame((elapsed) => {
    scene.draw(SYMBOL_DONE_MS + elapsed, 0);
    return !isReady;
  });

  const returnToLogin = async () => {
    window.scrollTo(0, 0);
    await nextPaint();
    isReady = true;
    await waited;
    const page = findPage();
    if (!page) return;
    scene.attach(page);
    await eachFrame((elapsed) => {
      const time = Math.max(0, SYMBOL_DONE_MS - elapsed * FLY_OUT_SPEED);
      scene.draw(time, 0);
      return time > 0;
    });
  };
  return () => void returnToLogin().finally(scene.remove);
}
