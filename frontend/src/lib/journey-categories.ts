import {
  Activity,
  Brain,
  BriefcaseBusiness,
  GraduationCap,
  HandHeart,
  Heart,
  House,
  Palette,
  Plane,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import type { JourneyCategory } from "@/types/stride";

export interface JourneyCategoryMetadata {
  value: JourneyCategory;
  label: string;
  description: string;
  icon: LucideIcon;
  iconClass: string;
  backgroundClass: string;
  borderClass: string;
  accentClass: string;
}

export const JOURNEY_CATEGORIES = [
  "health_fitness",
  "mind_wellbeing",
  "learning_skills",
  "career_business",
  "money_finance",
  "relationships_family",
  "home_lifestyle",
  "creative_projects",
  "travel_adventure",
  "community_contribution",
] as const satisfies readonly JourneyCategory[];

export const journeyCategoryMetadata: Record<
  JourneyCategory,
  JourneyCategoryMetadata
> = {
  health_fitness: {
    value: "health_fitness",
    label: "Health & Fitness",
    description: "Movement, sport, nutrition, sleep, and physical health",
    icon: Activity,
    iconClass: "text-emerald-500",
    backgroundClass: "bg-emerald-500/10",
    borderClass: "border-emerald-500/25",
    accentClass: "[--journey-accent:var(--color-emerald-500)]",
  },
  mind_wellbeing: {
    value: "mind_wellbeing",
    label: "Mind & Wellbeing",
    description: "Mental health, mindfulness, confidence, and inner balance",
    icon: Brain,
    iconClass: "text-teal-500",
    backgroundClass: "bg-teal-500/10",
    borderClass: "border-teal-500/25",
    accentClass: "[--journey-accent:var(--color-teal-500)]",
  },
  learning_skills: {
    value: "learning_skills",
    label: "Learning & Skills",
    description: "Study, reading, languages, credentials, and mastery",
    icon: GraduationCap,
    iconClass: "text-indigo-500",
    backgroundClass: "bg-indigo-500/10",
    borderClass: "border-indigo-500/25",
    accentClass: "[--journey-accent:var(--color-indigo-500)]",
  },
  career_business: {
    value: "career_business",
    label: "Career & Business",
    description: "Work, leadership, entrepreneurship, and professional growth",
    icon: BriefcaseBusiness,
    iconClass: "text-blue-500",
    backgroundClass: "bg-blue-500/10",
    borderClass: "border-blue-500/25",
    accentClass: "[--journey-accent:var(--color-blue-500)]",
  },
  money_finance: {
    value: "money_finance",
    label: "Money & Finance",
    description: "Saving, investing, debt, income, and financial security",
    icon: WalletCards,
    iconClass: "text-amber-500",
    backgroundClass: "bg-amber-500/10",
    borderClass: "border-amber-500/25",
    accentClass: "[--journey-accent:var(--color-amber-500)]",
  },
  relationships_family: {
    value: "relationships_family",
    label: "Relationships & Family",
    description: "Family, friendships, partnership, and social connection",
    icon: Heart,
    iconClass: "text-rose-500",
    backgroundClass: "bg-rose-500/10",
    borderClass: "border-rose-500/25",
    accentClass: "[--journey-accent:var(--color-rose-500)]",
  },
  home_lifestyle: {
    value: "home_lifestyle",
    label: "Home & Lifestyle",
    description: "Home, routines, organization, possessions, and daily life",
    icon: House,
    iconClass: "text-orange-500",
    backgroundClass: "bg-orange-500/10",
    borderClass: "border-orange-500/25",
    accentClass: "[--journey-accent:var(--color-orange-500)]",
  },
  creative_projects: {
    value: "creative_projects",
    label: "Creativity & Projects",
    description: "Art, music, writing, hobbies, making, and personal projects",
    icon: Palette,
    iconClass: "text-violet-500",
    backgroundClass: "bg-violet-500/10",
    borderClass: "border-violet-500/25",
    accentClass: "[--journey-accent:var(--color-violet-500)]",
  },
  travel_adventure: {
    value: "travel_adventure",
    label: "Travel & Adventure",
    description: "Trips, outdoor challenges, exploration, and new experiences",
    icon: Plane,
    iconClass: "text-sky-500",
    backgroundClass: "bg-sky-500/10",
    borderClass: "border-sky-500/25",
    accentClass: "[--journey-accent:var(--color-sky-500)]",
  },
  community_contribution: {
    value: "community_contribution",
    label: "Community & Contribution",
    description: "Service, volunteering, advocacy, faith, and positive impact",
    icon: HandHeart,
    iconClass: "text-pink-500",
    backgroundClass: "bg-pink-500/10",
    borderClass: "border-pink-500/25",
    accentClass: "[--journey-accent:var(--color-pink-500)]",
  },
};
