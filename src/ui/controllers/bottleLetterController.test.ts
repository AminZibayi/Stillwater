// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { DRIFT_BOTTLE_CATALOG } from '@/content/cosmetics';
import { OverlayManager } from '@/ui/overlayManager';
import { BottleLetterController, type PaperTuckRequest } from './bottleLetterController';

const TEST_BOTTLE_ID = DRIFT_BOTTLE_CATALOG[0].id;

function makeBottleDom() {
  const backdrop = document.createElement('div');
  const wrap = document.createElement('div');
  const sheet = document.createElement('article');
  const origin = document.createElement('header');
  const title = document.createElement('h2');
  const body = document.createElement('p');
  const journalBtn = document.createElement('button');
  wrap.appendChild(sheet);
  backdrop.appendChild(wrap);
  document.body.append(backdrop, journalBtn);
  return { backdrop, wrap, sheet, origin, title, body, journalBtn };
}

describe('BottleLetterController paper motion lifecycle', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it('plays origami close, hides static sheet, keeps isClosing true, and settles once', () => {
    const dom = makeBottleDom();
    const overlays = new OverlayManager();
    const onSettled = vi.fn();
    const requests: PaperTuckRequest[] = [];

    const controller = new BottleLetterController({
      dom,
      overlays,
      cb: {},
      closeDrawers: vi.fn(),
      onSettled,
      prefersReducedMotion: () => false,
      playPaperTuck: (req) => {
        requests.push(req);
        return true;
      },
    });

    controller.open(TEST_BOTTLE_ID, 'lantern_cove', 'dusk');
    expect(controller.isOpen()).toBe(true);

    expect(controller.close()).toBe(true);
    expect(requests).toHaveLength(1);
    expect(requests[0].mode).toBe('origami');
    expect(requests[0].direction).toBe('close');
    expect(dom.wrap.classList.contains('is-paper-motion-hidden')).toBe(true);
    expect(controller.isClosing()).toBe(true);
    expect(onSettled).not.toHaveBeenCalled();

    requests[0].onComplete();
    expect(controller.isClosing()).toBe(false);
    expect(dom.wrap.classList.contains('is-paper-motion-hidden')).toBe(false);
    expect(onSettled).toHaveBeenCalledTimes(1);

    controller.dispose();
  });

  it('cancels active paper motion when re-opening mid-flight', () => {
    const dom = makeBottleDom();
    const overlays = new OverlayManager();
    const cancelPaperTuck = vi.fn();
    const onSettled = vi.fn();

    const controller = new BottleLetterController({
      dom,
      overlays,
      cb: {},
      closeDrawers: vi.fn(),
      onSettled,
      prefersReducedMotion: () => false,
      cancelPaperTuck,
      playPaperTuck: () => true,
    });

    controller.open(TEST_BOTTLE_ID, 'lantern_cove', 'dusk');
    controller.close();
    expect(controller.isClosing()).toBe(true);

    controller.open(TEST_BOTTLE_ID, 'lantern_cove', 'dawn');
    expect(cancelPaperTuck).toHaveBeenCalledTimes(1);
    expect(dom.wrap.classList.contains('is-paper-motion-hidden')).toBe(false);
    expect(controller.isOpen()).toBe(true);

    controller.dispose();
  });

  it('bypasses 3D paper motion and settles immediately under prefers-reduced-motion', () => {
    vi.useFakeTimers();
    const dom = makeBottleDom();
    const overlays = new OverlayManager();
    const playPaperTuck = vi.fn(() => true);
    const onSettled = vi.fn();

    const controller = new BottleLetterController({
      dom,
      overlays,
      cb: {},
      closeDrawers: vi.fn(),
      onSettled,
      prefersReducedMotion: () => true,
      playPaperTuck,
    });

    controller.open(TEST_BOTTLE_ID, 'lantern_cove', 'dusk');
    controller.close();
    vi.advanceTimersByTime(0);

    expect(playPaperTuck).not.toHaveBeenCalled();
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(controller.isClosing()).toBe(false);

    controller.dispose();
  });
});
