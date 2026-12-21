export type SplashVariant = 'lotus' | 'lantern' | 'boat';

export interface SplashStrings {
  title: string;
  enterCue: string;
  ready: string;
  stages: Record<SplashVariant, [string, string, string]>;
  slowWhispers: string[];
}
