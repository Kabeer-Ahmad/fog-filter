import type { Settings, Stats } from '../vision/pipeline';

export interface FeedProps {
  settings: Settings;
  /** Called several times a second while pictures are arriving. */
  onStats: (stats: FeedStats) => void;
}

export interface FeedStats extends Stats {
  /** False when processing failed and the plain camera picture is shown. */
  enhanced: boolean;
}

export const FAILED: FeedStats = {
  fog: 'clear',
  tooDark: false,
  left: false,
  right: false,
  enhanced: false,
};
