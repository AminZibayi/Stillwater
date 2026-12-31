/** Strongly typed references to the static HUD markup in index.html. */
export interface HudDom {
  hudTop: HTMLElement | null;
  discoveryBanner: HTMLElement;
  biomeLabel: HTMLElement;
  sanctuaryProgress: HTMLElement;
  landmarkCount: HTMLElement;
  activeSourcesBadge: HTMLElement;
  questTracker: HTMLElement | null;
  questTrackerGlyph: HTMLElement | null;
  questTrackerText: HTMLElement | null;
  questTrackerMeta: HTMLElement | null;
  autoDriftBtn: HTMLButtonElement;
  muteBtn: HTMLButtonElement;
  muteTip: HTMLElement;
  settingsBtn: HTMLButtonElement;
  journalBtn: HTMLButtonElement;
  journalUnreadPip: HTMLElement;
  helpBtn: HTMLButtonElement;
  zenBtn: HTMLButtonElement;
  settingsDrawer: HTMLElement;
  chimeSettingGroup: HTMLElement | null;
  helpDrawer: HTMLElement;
  guideList: HTMLElement | null;
  wardrobeDrawer: HTMLElement;
  wardrobePierName: HTMLElement;
  wardrobeCostumeList: HTMLElement;
  wardrobeSkinList: HTMLElement;
  wardrobeSkinNote: HTMLElement;
  wardrobeLaunchCard: HTMLElement;
  journalBackdrop: HTMLElement | null;
  journalDrawer: HTMLElement;
  bottleLetterBackdrop: HTMLElement;
  bottleLetterWrap: HTMLElement;
  bottleLetterSheet: HTMLElement;
  bottleLetterOrigin: HTMLElement;
  bottleLetterTitle: HTMLElement;
  bottleLetterBody: HTMLElement;
  journalRevealBackdrop: HTMLElement;
  journalRevealWrap: HTMLElement;
  journalRevealSheet: HTMLElement;
  journalRevealKicker: HTMLElement;
  journalRevealTitle: HTMLElement;
  journalRevealPreview: HTMLElement;
  paperMotionCanvas: HTMLCanvasElement | null;
  journalNotesGrid: HTMLElement;
  journalTallyBar: HTMLElement;
  journalStampsGrid: HTMLElement;
  journalPondArtsGrid: HTMLElement | null;
  postcardDetail: HTMLElement;
  chartMapImg: HTMLImageElement;
  chartModeToggle: HTMLButtonElement;
  sanctuaryMapOverlay: HTMLElement;
  zoomWhisper: HTMLElement | null;
  gentleWhisper: HTMLElement | null;
  pierUnlockWhisper: HTMLElement | null;
  pierUnlockWhisperText: HTMLElement | null;
  mooringWhisper: HTMLButtonElement | null;
  mooringWhisperText: HTMLElement | null;
  worldInstrumentWhisper: HTMLButtonElement | null;
  worldInstrumentWhisperText: HTMLElement | null;
  firstHint: HTMLElement;
  compassWrap: HTMLElement;
  compassBtn: HTMLButtonElement;
  compassNeedle: HTMLElement;
  compassClueStar: HTMLElement | null;
  coordsText: HTMLElement;
  speedText: HTMLElement;
  btnChime: HTMLButtonElement;
  btnWishLantern: HTMLButtonElement;
  wishLanternBadge: HTMLElement | null;
  zenRestoreBtn: HTMLButtonElement;
  inkClockWrap: HTMLElement | null;
  inkClockBtn: HTMLButtonElement | null;
  inkClockHand: HTMLElement | null;
  inkClockPopover: HTMLElement | null;
  inkClockDialFace: HTMLElement | null;
  inkClockPopoverHand: HTMLElement | null;
  inkClockCaption: HTMLElement | null;
  weatherGlassWrap: HTMLElement | null;
  weatherGlassBtn: HTMLButtonElement | null;
  weatherGlassHand: HTMLElement | null;
  weatherGlassPopover: HTMLElement | null;
  weatherGlassDialFace: HTMLElement | null;
  weatherGlassPopoverHand: HTMLElement | null;
  weatherGlassCaption: HTMLElement | null;
  dayCycleToggle: HTMLButtonElement;
  chimeGroup: HTMLElement;
  resetJourneyBtn: HTMLButtonElement;
  statFrogs: HTMLElement;
  statFish: HTMLElement;
  statDragonflies: HTMLElement;
  statLanterns: HTMLElement;
}

type ElementConstructor<T extends HTMLElement> = new () => T;

function byId<T extends HTMLElement>(id: string, ctor?: ElementConstructor<T>): T {
  const el = document.getElementById(id);
  if (el && ctor && !(el instanceof ctor)) {
    throw new Error(`Element #${id} has unexpected tag ${el.tagName}`);
  }
  return el as T;
}

function optionalById<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

export function createHudDom(): HudDom {
  const journalUnreadPip = document.createElement('span');
  return {
    hudTop: optionalById<HTMLElement>('hudTop'),
    discoveryBanner: byId<HTMLElement>('discoveryBanner'),
    biomeLabel: byId<HTMLElement>('biomeLabel'),
    sanctuaryProgress: byId<HTMLElement>('sanctuaryProgress'),
    landmarkCount: byId<HTMLElement>('landmarkCount'),
    activeSourcesBadge: byId<HTMLElement>('activeSourcesBadge'),
    questTracker: optionalById<HTMLElement>('questTracker'),
    questTrackerGlyph: optionalById<HTMLElement>('questTrackerGlyph'),
    questTrackerText: optionalById<HTMLElement>('questTrackerText'),
    questTrackerMeta: optionalById<HTMLElement>('questTrackerMeta'),
    autoDriftBtn: byId<HTMLButtonElement>('autoDriftBtn', HTMLButtonElement),
    muteBtn: byId<HTMLButtonElement>('muteBtn', HTMLButtonElement),
    muteTip: byId<HTMLElement>('muteTip'),
    settingsBtn: byId<HTMLButtonElement>('settingsBtn', HTMLButtonElement),
    journalBtn: byId<HTMLButtonElement>('journalBtn', HTMLButtonElement),
    journalUnreadPip,
    helpBtn: byId<HTMLButtonElement>('helpBtn', HTMLButtonElement),
    zenBtn: byId<HTMLButtonElement>('zenBtn', HTMLButtonElement),
    settingsDrawer: byId<HTMLElement>('settingsDrawer'),
    chimeSettingGroup: optionalById<HTMLElement>('chimeSettingGroup'),
    helpDrawer: byId<HTMLElement>('helpDrawer'),
    guideList: optionalById<HTMLElement>('guideList'),
    wardrobeDrawer: byId<HTMLElement>('wardrobeDrawer'),
    wardrobePierName: byId<HTMLElement>('wardrobePierName'),
    wardrobeCostumeList: byId<HTMLElement>('wardrobeCostumeList'),
    wardrobeSkinList: byId<HTMLElement>('wardrobeSkinList'),
    wardrobeSkinNote: byId<HTMLElement>('wardrobeSkinNote'),
    wardrobeLaunchCard: byId<HTMLElement>('wardrobeLaunchCard'),
    journalBackdrop: optionalById<HTMLElement>('journalBackdrop'),
    journalDrawer: byId<HTMLElement>('journalDrawer'),
    bottleLetterBackdrop: byId<HTMLElement>('bottleLetterBackdrop'),
    bottleLetterWrap: byId<HTMLElement>('bottleLetterWrap'),
    bottleLetterSheet: byId<HTMLElement>('bottleLetterSheet'),
    bottleLetterOrigin: byId<HTMLElement>('bottleLetterOrigin'),
    bottleLetterTitle: byId<HTMLElement>('bottleLetterTitle'),
    bottleLetterBody: byId<HTMLElement>('bottleLetterBody'),
    journalRevealBackdrop: byId<HTMLElement>('journalRevealBackdrop'),
    journalRevealWrap: byId<HTMLElement>('journalRevealWrap'),
    journalRevealSheet: byId<HTMLElement>('journalRevealSheet'),
    journalRevealKicker: byId<HTMLElement>('journalRevealKicker'),
    journalRevealTitle: byId<HTMLElement>('journalRevealTitle'),
    journalRevealPreview: byId<HTMLElement>('journalRevealPreview'),
    paperMotionCanvas: optionalById<HTMLCanvasElement>('paperMotionCanvas'),
    journalNotesGrid: byId<HTMLElement>('journalNotesGrid'),
    journalTallyBar: byId<HTMLElement>('journalTallyBar'),
    journalStampsGrid: byId<HTMLElement>('journalStampsGrid'),
    journalPondArtsGrid: optionalById<HTMLElement>('journalPondArtsGrid'),
    postcardDetail: byId<HTMLElement>('postcardDetail'),
    chartMapImg: byId<HTMLImageElement>('chartMapImg'),
    chartModeToggle: byId<HTMLButtonElement>('chartModeToggle', HTMLButtonElement),
    sanctuaryMapOverlay: byId<HTMLElement>('sanctuaryMapOverlay'),
    zoomWhisper: optionalById<HTMLElement>('zoomWhisper'),
    gentleWhisper: optionalById<HTMLElement>('gentleWhisper'),
    pierUnlockWhisper: optionalById<HTMLElement>('pierUnlockWhisper'),
    pierUnlockWhisperText: optionalById<HTMLElement>('pierUnlockWhisperText'),
    mooringWhisper: optionalById<HTMLButtonElement>('mooringWhisper'),
    mooringWhisperText: optionalById<HTMLElement>('mooringWhisperText'),
    worldInstrumentWhisper: optionalById<HTMLButtonElement>('worldInstrumentWhisper'),
    worldInstrumentWhisperText: optionalById<HTMLElement>('worldInstrumentWhisperText'),
    firstHint: byId<HTMLElement>('firstHint'),
    compassWrap: byId<HTMLElement>('compassWrap'),
    compassBtn: byId<HTMLButtonElement>('compassBtn', HTMLButtonElement),
    compassNeedle: byId<HTMLElement>('compassNeedle'),
    compassClueStar: optionalById<HTMLElement>('compassClueStar'),
    coordsText: byId<HTMLElement>('coordsText'),
    speedText: byId<HTMLElement>('speedText'),
    btnChime: byId<HTMLButtonElement>('btnChime', HTMLButtonElement),
    btnWishLantern: byId<HTMLButtonElement>('btnWishLantern', HTMLButtonElement),
    wishLanternBadge: optionalById<HTMLElement>('wishLanternBadge'),
    zenRestoreBtn: byId<HTMLButtonElement>('zenRestoreBtn', HTMLButtonElement),
    inkClockWrap: optionalById<HTMLElement>('inkClockWrap'),
    inkClockBtn: optionalById<HTMLButtonElement>('inkClockBtn'),
    inkClockHand: optionalById<HTMLElement>('inkClockHand'),
    inkClockPopover: optionalById<HTMLElement>('inkClockPopover'),
    inkClockDialFace: optionalById<HTMLElement>('inkClockDialFace'),
    inkClockPopoverHand: optionalById<HTMLElement>('inkClockPopoverHand'),
    inkClockCaption: optionalById<HTMLElement>('inkClockCaption'),
    weatherGlassWrap: optionalById<HTMLElement>('weatherGlassWrap'),
    weatherGlassBtn: optionalById<HTMLButtonElement>('weatherGlassBtn'),
    weatherGlassHand: optionalById<HTMLElement>('weatherGlassHand'),
    weatherGlassPopover: optionalById<HTMLElement>('weatherGlassPopover'),
    weatherGlassDialFace: optionalById<HTMLElement>('weatherGlassDialFace'),
    weatherGlassPopoverHand: optionalById<HTMLElement>('weatherGlassPopoverHand'),
    weatherGlassCaption: optionalById<HTMLElement>('weatherGlassCaption'),
    dayCycleToggle: byId<HTMLButtonElement>('dayCycleToggle', HTMLButtonElement),
    chimeGroup: byId<HTMLElement>('chimeGroup'),
    resetJourneyBtn: byId<HTMLButtonElement>('resetJourneyBtn', HTMLButtonElement),
    statFrogs: byId<HTMLElement>('statFrogs'),
    statFish: byId<HTMLElement>('statFish'),
    statDragonflies: byId<HTMLElement>('statDragonflies'),
    statLanterns: byId<HTMLElement>('statLanterns'),
  };
}

export function syncHudTopInset(dom: HudDom): void {
  if (!dom.hudTop) return;
  const rect = dom.hudTop.getBoundingClientRect();
  if (rect.bottom > 0) {
    document.documentElement.style.setProperty('--hud-top-bottom', `${Math.ceil(rect.bottom)}px`);
  }
  const controls = dom.hudTop.querySelector<HTMLElement>('.top-controls');
  const controlsBottom = controls ? controls.getBoundingClientRect().bottom : rect.bottom;
  if (controlsBottom > 0) {
    document.documentElement.style.setProperty(
      '--hud-controls-bottom',
      `${Math.ceil(controlsBottom)}px`,
    );
  }
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
