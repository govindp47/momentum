/**
 * Shared icon maps for Stride journey cards and achievements.
 * Uses lucide-react icons already available in Momentum.
 */

import {
  BookOpen,
  CalendarDays,
  Code2,
  Flag,
  Flame,
  Footprints,
  Guitar,
  Mountain,
  Orbit,
  Sparkles,
  Target,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { journeyCategoryMetadata } from "@/lib/journey-categories";
import {
  ACHIEVEMENT_CATEGORIES,
  achievementIconForCriteria,
  achievementPresets,
} from "@/lib/journey-achievements";
import type {
  AchievementDetailResponse,
  AchievementResponse,
  JourneyCategory,
} from "@/types/stride";

// Map from backend tracking_method or a UI icon-key to a Lucide icon.
export const journeyMethodIcons: Record<string, LucideIcon> = {
  quantity: Footprints,
  count: BookOpen,
  duration: Guitar,
  milestone: Target,
};

// A small set of named journey icons for display purposes.
export const journeyIcons: Record<string, LucideIcon> = {
  footprints: Footprints,
  book: BookOpen,
  code: Code2,
  guitar: Guitar,
  mountain: Mountain,
  target: Target,
};

export const achievementIcons: Record<string, LucideIcon> = {
  trophy: Trophy,
  flame: Flame,
  flag: Flag,
  sparkles: Sparkles,
  calendar: CalendarDays,
  orbit: Orbit,
};

/** The same preset and custom emblems for portrait cards, mini cards, and previews. */
export function resolveAchievementEmblem(
  achievement: Pick<AchievementResponse, "key" | "title" | "stone"> &
    Partial<Pick<AchievementResponse, "condition">>,
  detail?: AchievementDetailResponse,
) {
  const preset = achievementPresets.find(
    (item) =>
      item.title === achievement.title &&
      ACHIEVEMENT_CATEGORIES[item.category].stone === achievement.stone,
  );
  const kind =
    detail?.criterion.version === 2
      ? detail.criterion.criteria.kind
      : (detail?.criterion.kind ?? achievement.condition ?? undefined);
  return (
    achievementIcons[achievement.key] ??
    achievementIconForCriteria(kind, preset)
  );
}

/** Resolve the best icon for a journey from the API response. */
export function resolveJourneyIcon(
  category: JourneyCategory,
  trackingMethod?: string,
): LucideIcon {
  return (
    journeyCategoryMetadata[category]?.icon ??
    journeyMethodIcons[trackingMethod ?? ""] ??
    Target
  );
}
