import {
  acceptsCriterion,
  criteriaError,
  type AchievementCriteria,
  type JourneyMeasurements,
} from "@/lib/journey-achievement-criteria";
import {
  ArrowUpRight,
  AudioLines,
  Binoculars,
  Bolt,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  BookOpenText,
  BookmarkCheck,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  Crown,
  Eclipse,
  Flag,
  FlagTriangleRight,
  Flame,
  FlameKindling,
  Flower2,
  Footprints,
  Gauge,
  Gem,
  Grid2X2,
  Goal,
  Hourglass,
  InfinityIcon,
  Layers3,
  LibraryBig,
  Link2,
  ListEnd,
  ListOrdered,
  Medal,
  Mountain,
  Orbit,
  PenLine,
  Play,
  Rocket,
  ScrollText,
  Shield,
  Sparkle,
  Sparkles,
  Stars,
  Sun,
  Sunrise,
  Target,
  Telescope,
  Timer,
  TreePine,
  TrendingUp,
  Trophy,
  Waves,
  Waypoints,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { StoneId } from "@/lib/stones";
import type {
  AchievementCondition,
  CatalogAchievementCreateRequest,
  CreateTrackingMethod,
} from "@/types/stride";

export const ACHIEVEMENT_CATEGORIES = {
  progress: { label: "Progress milestones", stone: "tidemark" },
  finish: { label: "Finishing and deadlines", stone: "lodestar" },
  consistency: { label: "Consistency", stone: "verdure" },
  records: { label: "Records and bursts", stone: "emberwake" },
  recovery: { label: "Comebacks", stone: "crucible" },
  chapters: { label: "Chapter accomplishments", stone: "concord" },
} as const satisfies Record<string, { label: string; stone: StoneId }>;

export type AchievementCategory = keyof typeof ACHIEVEMENT_CATEGORIES;

export const achievementCategories = Object.keys(
  ACHIEVEMENT_CATEGORIES,
) as AchievementCategory[];

export interface AchievementPreset {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  category: AchievementCategory;
  appliesTo: CreateTrackingMethod | "both";
  criteria: AchievementCriteria;
  editable?: boolean;
}

/** Keep custom achievement emblems consistent with the journey creation picker. */
export function achievementIconForCriteria(
  kind: AchievementCriteria["kind"] | AchievementCondition | undefined,
  preset?: AchievementPreset,
): LucideIcon {
  if (preset) return preset.icon;
  if (kind === "single_log" || kind === "personal_best") return Zap;
  if (kind === "activity" || kind === "streak_days") return CalendarCheck;
  return Goal;
}

export const SUGGESTED_ACHIEVEMENTS = ["progress-25", "progress-50", "finish"];

export const achievementPresets: AchievementPreset[] = [
  ...(
    [
      [
        10,
        "Trailblazer’s Spark",
        "The first tenth is behind you. What started as an intention now has a trail you can follow.",
        Footprints,
      ],
      [
        25,
        "Quartermaster’s Crest",
        "A full quarter of the journey is yours. The small efforts you’ve made are starting to look like a body of work.",
        Mountain,
      ],
      [
        50,
        "The Meridian Medal",
        "You’ve crossed the midpoint. There’s as much ground behind you as there is ahead, and you earned every bit of it.",
        Eclipse,
      ],
      [
        75,
        "Summit in Sight",
        "Three quarters of the journey are behind you. You’ve come far enough to see the finish from here.",
        Telescope,
      ],
      [
        90,
        "The Final Ascent",
        "You’ve earned your place in the last tenth. Every bit of progress now brings the summit within reach.",
        Flag,
      ],
    ] as const
  ).map(([value, title, description, icon]): AchievementPreset => ({
    id: `progress-${value}`,
    title,
    description,
    icon,

    category: "progress",
    appliesTo: "both",
    criteria: { kind: "progress", measure: "percent", value },
  })),
  ...(
    [
      [
        10,
        "The First Ten",
        "Ten units of progress are yours to keep, whether they came in one push or a handful of small ones.",
        Waypoints,
      ],
      [
        50,
        "Fifty on the Ledger",
        "Your effort adds up to fifty. Take a moment to see what all those contributions have become.",
        Layers3,
      ],
      [
        100,
        "The Century Crest",
        "One hundred units of work now stand behind you. Every contribution helped bring that number into reach.",
        Shield,
      ],
    ] as const
  ).map(([value, title, description, icon]): AchievementPreset => ({
    id: `amount-${value}`,
    title,
    description,
    icon,

    category: "progress",
    appliesTo: "quantity",
    criteria: { kind: "progress", measure: "amount", value },
  })),
  {
    id: "last-ten",
    title: "The Finish in View",
    description:
      "You’ve narrowed the gap to ten units or fewer. The work you’ve done has brought the finish close enough to picture.",
    icon: Binoculars,
    category: "progress",
    appliesTo: "quantity",
    criteria: { kind: "progress", measure: "remaining", value: 10 },
  },
  {
    id: "first-log",
    title: "The Starting Signal",
    description:
      "There’s a moment when planning gives way to doing. This reward marks the first proof that you began.",
    criteria: { kind: "log_count", count: 1 },
    icon: Play,
    category: "progress",
    appliesTo: "quantity",
  },
  {
    id: "fast-start",
    title: "The First-Week Flare",
    description:
      "The journey barely had time to settle before you made a real dent in it. Carry that opening energy forward.",
    criteria: { kind: "since_start", measure: "percent", value: 10, days: 7 },
    icon: Flame,
    category: "progress",
    appliesTo: "both",
  },
  {
    id: "fast-milestone",
    editable: true,
    title: "Lightning Landmark",
    description:
      "You picked a marker and a stretch of time to reach it. Getting there in that window makes it a landmark worth keeping.",
    criteria: { kind: "since_start", measure: "percent", value: 25, days: 30 },
    icon: Zap,
    category: "progress",
    appliesTo: "both",
  },
  {
    id: "finish",
    title: "The Crown at the Summit",
    description:
      "The goal you once wrote down is now something you’ve done. The crown belongs to every effort that carried you here.",
    icon: Crown,
    category: "finish",
    appliesTo: "both",
    criteria: { kind: "progress", measure: "percent", value: 100 },
  },
  ...(
    [
      [
        "on-time",
        "The Promise Kept",
        "You set a date and met it. This is a keepsake for bringing your work home when you said you would.",
        { kind: "before_target", measure: "percent", value: 100, daysEarly: 0 },
        CalendarCheck,
      ],
      [
        "early-finish",
        "The Timekeeper’s Triumph",
        "The finish arrived early, leaving days on the calendar that you had once set aside for the work.",
        { kind: "before_target", measure: "percent", value: 100, daysEarly: 7 },
        Timer,
      ],
      [
        "ahead-of-schedule",
        "Beyond the Forecast",
        "You reached a landmark ahead of the pace your plan asked for. There’s room now to breathe and look back.",
        { kind: "ahead_of_schedule", percent: 50, elapsedPercent: 35 },
        TrendingUp,
      ],
      [
        "pace-setter",
        "The Pacekeeper’s Seal",
        "You held the rhythm your goal needed week after week. Staying on course this long is an achievement of its own.",
        { kind: "on_pace", weeks: 4 },
        Gauge,
      ],
      [
        "time-to-spare",
        "Hours in Reserve",
        "You reached a marker while there was still room on the calendar. Give yourself credit for the time you’ve earned.",
        { kind: "before_target", measure: "percent", value: 75, daysEarly: 14 },
        Hourglass,
      ],
      [
        "quick-turnaround",
        "The Swift Victory",
        "From opening move to finish, you brought the goal home within the window you set yourself.",
        { kind: "since_start", measure: "percent", value: 100, days: 30 },
        Rocket,
      ],
      [
        "finish-strong",
        "The Closing Charge",
        "With the finish close, you kept putting in the work. That final week deserves its own place in the story.",
        { kind: "finish_active_days", days: 3, windowDays: 7 },
        FlagTriangleRight,
      ],
      [
        "sustained-finish",
        "Fire Across the Line",
        "You crossed the finish with your streak still alight. The habit that carried you there made it all the way with you.",
        { kind: "finish_streak", days: 3 },
        Medal,
      ],
    ] as const
  ).map(([id, title, description, criteria, icon]): AchievementPreset => ({
    id,
    title,
    description,
    criteria,
    icon,

    category: "finish",
    editable: id !== "on-time",
    appliesTo: "both",
  })),
  ...(
    [
      [
        3,
        "Three Days, One Spark",
        "Three days running, you made time for the goal. That first run of returning is a spark worth protecting.",
        Sparkles,
      ],
      [
        7,
        "The Seven-Day Oath",
        "For one complete week, every day held a place for this journey. You kept that promise seven times over.",
        CalendarDays,
      ],
      [
        14,
        "Fortnight Forged",
        "Two full weeks of showing up. The rhythm you’ve built has survived long enough to feel like your own.",
        Link2,
      ],
      [
        30,
        "Thirty Dawns",
        "Thirty consecutive days carry your mark. What once needed a reminder now has a history you can look back on.",
        Sunrise,
      ],
      [
        100,
        "The Unbroken Hundred",
        "One hundred days, every one with progress. The last day stands on ninety-nine promises you already kept.",
        InfinityIcon,
      ],
    ] as const
  ).map(([value, title, description, icon]): AchievementPreset => ({
    id: `streak-${value}`,
    title,
    description,
    icon,

    category: "consistency",
    appliesTo: "both",
    criteria: {
      kind: "activity",
      period: "day",
      pattern: "consecutive",
      count: value,
    },
  })),
  ...(
    [
      [
        "weekly-streak",
        "The Weekweaver",
        "Week after week, you found a place for the journey. The thread stayed intact even as each week changed shape.",
        { kind: "activity", count: 4, period: "week", pattern: "consecutive" },
        CalendarRange,
      ],
      [
        "active-days",
        "A Constellation of Days",
        "Each active day leaves a point of light. Seen together, the days you made count form a pattern of their own.",
        { kind: "activity", count: 10, period: "day", pattern: "distinct" },
        Stars,
      ],
      [
        "active-periods",
        "The Calendar Mosaic",
        "Over weeks or months, pieces of effort have accumulated into something worth stepping back to see.",
        { kind: "activity", count: 3, period: "month", pattern: "distinct" },
        Grid2X2,
      ],
      [
        "regular-rhythm",
        "A Rhythm of Your Own",
        "You found a repeatable beat for this journey and held it through several weeks of ordinary life.",
        { kind: "weekly_rhythm", activeDays: 3, weeks: 4 },
        AudioLines,
      ],
      [
        "log-count",
        "The Chronicler’s Seal",
        "Your trail of entries gives the journey a history. The record itself is now substantial enough to celebrate.",
        { kind: "log_count", count: 10 },
        ScrollText,
      ],
      [
        "long-haul",
        "Roots of Resolve",
        "Months passed and the work kept growing. Your progress has put down roots deeper than a burst of enthusiasm.",
        { kind: "activity", count: 6, period: "month", pattern: "consecutive" },
        TreePine,
      ],
      [
        "anniversary",
        "A Full Turn Around the Sun",
        "You’ve come back to the date the journey began and made new progress on it. The anniversary gets another story.",
        { kind: "anniversary", years: 1 },
        Orbit,
      ],
    ] as const
  ).map(([id, title, description, criteria, icon]): AchievementPreset => ({
    id,
    title,
    description,
    criteria,
    editable: true,
    icon,

    category: "consistency",
    appliesTo: "both",
  })),
  ...(
    [
      [
        5,
        "The Breakthrough Mark",
        "One entry moved the journey enough to leave a mark you can see on the whole goal.",
        Sparkle,
      ],
      [
        10,
        "One Defining Push",
        "In a single logged effort, you added a tenth of the journey target or more. That one entry deserves a place of its own.",
        Bolt,
      ],
    ] as const
  ).map(([value, title, description, icon]): AchievementPreset => ({
    id: `single-log-${value}`,
    title,
    description,
    icon,

    category: "records",
    appliesTo: "quantity",
    criteria: { kind: "single_log", measure: "percent", value },
  })),
  ...(
    [
      [
        10,
        "Ten in One Stroke",
        "A single entry carried at least ten units of progress. Give that standout effort a place beside your steady gains.",
        Target,
      ],
      [
        50,
        "The Powerhouse Stamp",
        "One entry carried at least fifty units. You’ll have a clear mark in your history to remember that effort by.",
        Gem,
      ],
    ] as const
  ).map(([value, title, description, icon]): AchievementPreset => ({
    id: `single-log-amount-${value}`,
    title,
    description,
    icon,

    category: "records",
    appliesTo: "quantity",
    criteria: { kind: "single_log", measure: "amount", value },
  })),
  ...(
    [
      [
        "first-best",
        "The Benchmark Banner",
        "Your first record gives every future effort a mark to measure itself against.",
        { kind: "log_count", count: 1 },
        Flag,

        "quantity",
      ],
      [
        "new-best",
        "Beyond Your Best",
        "You passed a mark set by a past version of yourself. This is proof that you moved the benchmark.",
        { kind: "personal_best", improvements: 1 },
        Trophy,

        "quantity",
      ],
      [
        "record-breaker",
        "The Ceilingbreaker",
        "You’ve outdone yourself enough times for the pattern to deserve a reward of its own.",
        { kind: "personal_best", improvements: 3 },
        ArrowUpRight,

        "quantity",
      ],
      [
        "big-day",
        "A Day in Gold",
        "Today’s efforts added up to a standout total. Mark the date so you can find it again in your history.",
        { kind: "period_total", value: 10, period: "day" },
        Sun,

        "quantity",
      ],
      [
        "big-period",
        "The High-Water Crest",
        "A whole stretch of entries has risen into a season worth looking back on.",
        { kind: "period_total", value: 25, period: "week" },
        Waves,

        "quantity",
      ],
      [
        "chapter-burst",
        "The Page-Turner’s Sprint",
        "Several completions came together in a short stretch, each carrying the story a little further.",
        { kind: "period_total", value: 3, period: "week" },
        BookOpen,

        "count",
      ],
    ] as const
  ).map(
    ([
      id,
      title,
      description,
      criteria,
      icon,

      appliesTo,
    ]): AchievementPreset => ({
      id,
      title,
      description,
      criteria,
      icon,

      category: "records",
      editable: id !== "first-best",
      appliesTo,
    }),
  ),
  ...(
    [
      [
        "comeback",
        "The Phoenix Step",
        "After a stretch away, you made progress again. The return is the moment this reward is here to honor.",
        { kind: "comeback", inactiveDays: 7 },
        FlameKindling,
      ],
      [
        "back-in-rhythm",
        "The Rekindled Rhythm",
        "You came back and kept coming back. The first new streak after the break is one you built from scratch.",
        { kind: "comeback_streak", inactiveDays: 7, streakDays: 3 },
        AudioLines,
      ],
      [
        "steady-recovery",
        "The Second Bloom",
        "In the month after a break, you made room for progress again. See how much grew from that opening.",
        {
          kind: "comeback_activity",
          inactiveDays: 7,
          activeDays: 10,
          windowDays: 30,
        },
        Flower2,
      ],
    ] as const
  ).map(([id, title, description, criteria, icon]): AchievementPreset => ({
    id,
    title,
    description,
    criteria,
    editable: true,
    icon,

    category: "recovery",
    appliesTo: "both",
  })),
  ...(
    [
      [
        1,
        "Ink on the First Page",
        "Your first chapter has a finish of its own. The story now has a line you can look back on and say you wrote.",
        PenLine,
      ],
      [
        5,
        "Five Pages Sealed",
        "Five completions now sit together. Look back at how much has changed since the opening page.",
        BookmarkCheck,
      ],
      [
        10,
        "The First Volume",
        "Ten finished chapters make a volume worth putting on the shelf. Every one has its place in it.",
        BookMarked,
      ],
      [
        25,
        "The Quarter-Century Codex",
        "Twenty-five chapters are behind you. You’re building a collection that could only have been made one completion at a time.",
        LibraryBig,
      ],
      [
        50,
        "The Fifty-Chapter Chronicle",
        "Fifty completions give this journey a history of its own. Take a moment to see the scale of what you’ve made.",
        BookOpenCheck,
      ],
    ] as const
  ).map(([value, title, description, icon]): AchievementPreset => ({
    id: `chapter-${value}`,
    title,
    description,
    icon,

    category: "chapters",
    appliesTo: "count",
    criteria: { kind: "progress", measure: "amount", value },
  })),
  {
    id: "last-three-chapters",
    title: "The Final Three",
    description:
      "You’re down to the last three chapters. The ending is close enough to count on one hand.",
    icon: ListEnd,
    category: "chapters",
    appliesTo: "count",
    criteria: { kind: "progress", measure: "remaining", value: 3 },
  },
  {
    id: "named-chapter",
    editable: true,
    title: "The Chapter Worth Framing",
    description:
      "One chapter matters enough to set apart. Its completion earns a keepsake with a story only you can tell.",
    criteria: { kind: "chapter", chapter: 1 },
    icon: BookOpenText,
    category: "chapters",
    appliesTo: "count",
  },
  {
    id: "chapter-sequence",
    editable: true,
    title: "The Story in Order",
    description:
      "You kept the order you set out to follow. Each completed chapter handed the story to the next.",
    criteria: { kind: "chapter_sequence", firstChapter: 1, lastChapter: 2 },
    icon: ListOrdered,
    category: "chapters",
    appliesTo: "count",
  },
];

export function appliesToJourney(
  preset: AchievementPreset,
  journey: JourneyMeasurements,
) {
  return (
    (preset.appliesTo === "both" || preset.appliesTo === journey.method) &&
    acceptsCriterion(preset.criteria.kind, journey)
  );
}

function getPresetDisplay(preset: AchievementPreset, unit: string) {
  return {
    title: preset.title,
    description: preset.description.replace(" units", () => ` ${unit}`),
    stone: ACHIEVEMENT_CATEGORIES[preset.category].stone,
  };
}

export type AchievementDraft = CatalogAchievementCreateRequest;

export type AchievementSelection =
  | { presetId: string; edited?: AchievementDraft }
  | { customId: number; custom: AchievementDraft };

export function applyPresetSelections(
  selections: AchievementSelection[],
  ids: ReadonlySet<string>,
): AchievementSelection[] {
  const existingIds = new Set<string>();
  const retained = selections.filter((selection) => {
    if ("custom" in selection) return true;
    existingIds.add(selection.presetId);
    return ids.has(selection.presetId);
  });
  return [
    ...retained,
    ...Array.from(ids)
      .filter((id) => !existingIds.has(id))
      .map((presetId) => ({ presetId })),
  ];
}

export function resolveSelection(
  selection: AchievementSelection,
  journey: JourneyMeasurements,
): AchievementDraft | undefined {
  if ("custom" in selection) return selection.custom;
  const preset = achievementPresets.find(({ id }) => id === selection.presetId);
  if (!preset) return undefined;
  return (
    selection.edited ?? {
      ...getPresetDisplay(preset, journey.unit),
      criteria: preset.criteria,
    }
  );
}

export function achievementError(
  achievement: AchievementDraft,
  journey: JourneyMeasurements,
) {
  if (!achievement.title.trim() || achievement.title.trim().length > 100)
    return "Enter an achievement name of up to 100 characters.";
  if ((achievement.description?.trim().length ?? 0) > 500)
    return "Use up to 500 characters in the description.";
  return criteriaError(achievement.criteria, journey);
}

export function toAchievementRequest(
  achievement: AchievementDraft,
  journey: JourneyMeasurements,
): CatalogAchievementCreateRequest | undefined {
  if (achievementError(achievement, journey)) return undefined;
  return {
    title: achievement.title.trim(),
    description: achievement.description?.trim() ?? "",
    stone: achievement.stone,
    criteria: achievement.criteria,
  };
}
