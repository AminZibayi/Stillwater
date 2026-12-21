import { beforeEach, describe, expect, it, vi } from 'vitest';

const toneMock = vi.hoisted(() => {
  const raw: {
    state: 'running' | 'suspended' | 'closed';
    suspend: ReturnType<typeof vi.fn>;
    resume: ReturnType<typeof vi.fn>;
  } = {
    state: 'running',
    suspend: vi.fn(),
    resume: vi.fn(),
  };
  const context = {
    get state() {
      return raw.state;
    },
    rawContext: raw,
  };
  return {
    raw,
    context,
    getContext: vi.fn(() => context),
    start: vi.fn(),
  };
});

vi.mock('tone', () => ({
  getContext: toneMock.getContext,
  start: toneMock.start,
  now: vi.fn(() => 0),
}));

import { PondAudioEngine } from '@/audio';

interface EngineInternals {
  initialized: boolean;
  applyMix: () => void;
  hullGainGuard: { reset: () => void };
  hullFilterGuard: { reset: () => void };
  breezeGainGuard: { reset: () => void };
  breezeFilterGuard: { reset: () => void };
  rainGainGuard: { reset: () => void };
}

const GUARD_KEYS = [
  'hullGainGuard',
  'hullFilterGuard',
  'breezeGainGuard',
  'breezeFilterGuard',
  'rainGainGuard',
] as const;

function createReadyEngine(): { engine: PondAudioEngine; internals: EngineInternals } {
  const engine = new PondAudioEngine();
  const internals = engine as unknown as EngineInternals;
  internals.initialized = true;
  internals.applyMix = vi.fn();
  return { engine, internals };
}

describe('PondAudioEngine toggle hardening', () => {
  beforeEach(() => {
    toneMock.raw.state = 'running';
    toneMock.raw.suspend.mockReset();
    toneMock.raw.resume.mockReset();
    toneMock.context.rawContext = toneMock.raw;
    toneMock.start.mockReset();
    toneMock.getContext.mockClear();

    toneMock.raw.suspend.mockImplementation(async () => {
      toneMock.raw.state = 'suspended';
    });
    toneMock.raw.resume.mockImplementation(async () => {
      toneMock.raw.state = 'running';
    });
    toneMock.start.mockImplementation(async () => {
      toneMock.raw.state = 'running';
    });
  });

  it('serializes rapid mute/unmute toggles so suspend and resume never interleave', async () => {
    const { engine } = createReadyEngine();
    let releaseSuspend: () => void = () => {};
    const suspendGate = new Promise<void>((resolve) => {
      releaseSuspend = resolve;
    });
    const events: string[] = [];
    let suspendInFlight = false;
    let maxConcurrentSuspend = 0;

    toneMock.raw.suspend.mockImplementation(() => {
      suspendInFlight = true;
      maxConcurrentSuspend = Math.max(maxConcurrentSuspend, 1);
      events.push('suspend:start');
      return suspendGate.then(() => {
        suspendInFlight = false;
        toneMock.raw.state = 'suspended';
        events.push('suspend:end');
      });
    });
    toneMock.start.mockImplementation(async () => {
      expect(suspendInFlight).toBe(false);
      toneMock.raw.state = 'running';
      events.push('start');
    });

    const p1 = engine.toggle(); // mute -> awaits suspend
    await vi.waitFor(() => expect(events).toEqual(['suspend:start']));

    const p2 = engine.toggle(); // unmute -> queued behind suspend
    const p3 = engine.toggle(); // mute again -> queued behind unmute
    await Promise.resolve();
    await Promise.resolve();
    expect(events).toEqual(['suspend:start']);
    expect(toneMock.start).not.toHaveBeenCalled();
    expect(toneMock.raw.resume).not.toHaveBeenCalled();

    releaseSuspend();
    await expect(p1).resolves.toBe(false);
    await expect(p2).resolves.toBe(true);
    await expect(p3).resolves.toBe(false);

    expect(maxConcurrentSuspend).toBe(1);
    expect(events).toEqual([
      'suspend:start',
      'suspend:end',
      'start',
      'suspend:start',
      'suspend:end',
    ]);
    expect(engine.enabled).toBe(false);
    expect(engine.userMuted).toBe(true);
  });

  it('resets all ParamRampGuards on unmute but not on mute', async () => {
    const { engine, internals } = createReadyEngine();
    const spies = GUARD_KEYS.map((key) => vi.spyOn(internals[key], 'reset'));

    await expect(engine.toggle()).resolves.toBe(false);
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
    }

    await expect(engine.toggle()).resolves.toBe(true);
    for (const spy of spies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
    expect(engine.enabled).toBe(true);
    expect(engine.userMuted).toBe(false);
  });
});
