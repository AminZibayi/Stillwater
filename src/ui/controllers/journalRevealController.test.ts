// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { OverlayManager } from '@/ui/overlayManager';
import type { PaperTuckRequest } from './bottleLetterController';
import { JournalRevealController } from './journalRevealController';

function makeRevealDom() {
  const backdrop = document.createElement('div');
  const wrap = document.createElement('div');
  const sheet = document.createElement('article');
  const kicker = document.createElement('header');
  const title = document.createElement('h2');
  const preview = document.createElement('div');
  const journalBtn = document.createElement('button');
  wrap.appendChild(sheet);
  backdrop.appendChild(wrap);
  document.body.append(backdrop, journalBtn);
  return { backdrop, wrap, sheet, kicker, title, preview, journalBtn };
}

describe('JournalRevealController paper motion mapping & queueing', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it('uses crumple for notes reveals and origami for chart/arts reveals', () => {
    const dom = makeRevealDom();
    const overlays = new OverlayManager();
    const requests: PaperTuckRequest[] = [];
    const onSettled = vi.fn();

    const controller = new JournalRevealController({
      dom,
      overlays,
      closeDrawers: vi.fn(),
      onSettled,
      prefersReducedMotion: () => false,
      playPaperTuck: (req) => {
        requests.push(req);
        return true;
      },
    });

    controller.open({ kind: 'notes', title: 'Field Note', renderPreview: () => {} });
    controller.close();
    expect(requests[0]?.mode).toBe('crumple');
    requests[0]?.onComplete();
    expect(onSettled).toHaveBeenCalledTimes(1);

    controller.open({ kind: 'chart', title: 'Sanctuary Chart', renderPreview: () => {} });
    controller.close();
    expect(requests[1]?.mode).toBe('origami');
    requests[1]?.onComplete();
    expect(onSettled).toHaveBeenCalledTimes(2);

    controller.open({ kind: 'arts', title: 'Pond Art', renderPreview: () => {} });
    controller.close();
    expect(requests[2]?.mode).toBe('origami');
    requests[2]?.onComplete();
    expect(onSettled).toHaveBeenCalledTimes(3);

    controller.dispose();
  });

  it('queues reveal while blocked and replays cleanly on flushPending', () => {
    const dom = makeRevealDom();
    const overlays = new OverlayManager();
    let blocked = true;

    const controller = new JournalRevealController({
      dom,
      overlays,
      closeDrawers: vi.fn(),
      onSettled: vi.fn(),
      isBlocked: () => blocked,
      prefersReducedMotion: () => true,
    });

    controller.open({ kind: 'notes', title: 'Queued Note', renderPreview: () => {} });
    expect(controller.isOpen()).toBe(false);

    controller.flushPending();
    expect(controller.isOpen()).toBe(false);

    blocked = false;
    controller.flushPending();
    expect(controller.isOpen()).toBe(true);
    expect(dom.title.textContent).toBe('Queued Note');

    controller.dispose();
  });
});
