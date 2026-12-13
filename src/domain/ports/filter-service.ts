import type { FilterVerdict } from "../filter-verdict.js";
import type { Preferences } from "../preferences.js";
import type { ReleaseItem } from "../release.js";

export interface FilterService {
  filter(
    releases: ReleaseItem[],
    prefs: Preferences,
    model: string,
  ): AsyncIterable<FilterVerdict[]>;
}
