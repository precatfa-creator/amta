/** Anything smaller is a browser bar sliding in or out, not a keyboard. */
const MIN_KEYBOARD_HEIGHT = 120;
const TEXT_FIELD = 'textarea, input:not([type=checkbox], [type=radio], [type=range], [type=file])';

const focusedField = () => {
  const field = document.activeElement;
  return field instanceof HTMLElement && field.matches(TEXT_FIELD) ? field : null;
};

/** Lowest point of the page that the on-screen keyboard leaves visible, in client coordinates. */
export const visibleBottom = (): number => {
  const viewport = window.visualViewport;
  return document.documentElement.hasAttribute('data-keyboard') && viewport
    ? viewport.offsetTop + viewport.height
    : window.innerHeight;
};

/**
 * Marks the page with `data-keyboard` while the on-screen keyboard is open and keeps the focused
 * field in view. Android shrinks the page itself; iPhone lays the keyboard over it, so the covered
 * part is published as `--amta-covered` for everything that is pinned to the bottom.
 */
export function watchKeyboard(): void {
  const viewport = window.visualViewport;
  if (!viewport || !window.matchMedia('(pointer: coarse)').matches) return;

  const root = document.documentElement;
  const fullHeights = new Map<number, number>();
  let covered = 0;

  const revealField = () =>
    requestAnimationFrame(() => focusedField()?.scrollIntoView({ block: 'nearest' }));

  const update = () => {
    // Pinch zoom also makes the visible part smaller.
    const height = viewport.height * viewport.scale;
    const full = Math.max(fullHeights.get(window.innerWidth) ?? 0, height, window.innerHeight);
    fullHeights.set(window.innerWidth, full);

    const wasOpen = root.hasAttribute('data-keyboard');
    // Moving between two fields leaves nothing focused for a moment, so only the size closes it.
    const isOpen = full - height > MIN_KEYBOARD_HEIGHT && (wasOpen || focusedField() !== null);
    root.toggleAttribute('data-keyboard', isOpen);

    const nowCovered = isOpen ? Math.max(0, Math.round(window.innerHeight - visibleBottom())) : 0;
    root.style.setProperty('--amta-covered', `${nowCovered}px`);
    root.style.setProperty('--amta-above', `${isOpen ? Math.round(viewport.offsetTop) : 0}px`);
    if (nowCovered !== covered) {
      covered = nowCovered;
      // Open menus place themselves again when the window changes size.
      window.dispatchEvent(new Event('resize'));
    }
    if (isOpen && !wasOpen) revealField();
  };

  viewport.addEventListener('resize', update);
  viewport.addEventListener('scroll', update);
  document.addEventListener('focusin', () => {
    update();
    if (root.hasAttribute('data-keyboard')) revealField();
  });
  update();
}
