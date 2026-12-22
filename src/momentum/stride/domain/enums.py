"""Stride Domain Enums."""

from enum import StrEnum


class TrackingMethod(StrEnum):
    """How a journey tracks progress."""

    MILESTONE = "milestone"
    COUNT = "count"
    QUANTITY = "quantity"
    DURATION = "duration"


class JourneyCategory(StrEnum):
    """Broad, mutually understandable life area for a journey."""

    HEALTH_FITNESS = "health_fitness"
    MIND_WELLBEING = "mind_wellbeing"
    LEARNING_SKILLS = "learning_skills"
    CAREER_BUSINESS = "career_business"
    MONEY_FINANCE = "money_finance"
    RELATIONSHIPS_FAMILY = "relationships_family"
    HOME_LIFESTYLE = "home_lifestyle"
    CREATIVE_PROJECTS = "creative_projects"
    TRAVEL_ADVENTURE = "travel_adventure"
    COMMUNITY_CONTRIBUTION = "community_contribution"


class CountChapterMode(StrEnum):
    """How a count journey names the things being completed."""

    INDIVIDUAL = "individual"
    REPEATING = "repeating"


class AchievementCondition(StrEnum):
    """Measurable condition used to unlock a custom achievement."""

    TOTAL_PROGRESS = "total_progress"
    STREAK_DAYS = "streak_days"
    SINGLE_LOG = "single_log"


class AchievementStone(StrEnum):
    """One of Momentum's six visual achievement stones."""

    LODESTAR = "lodestar"
    CRUCIBLE = "crucible"
    VERDURE = "verdure"
    TIDEMARK = "tidemark"
    EMBERWAKE = "emberwake"
    CONCORD = "concord"


class JourneyStatus(StrEnum):
    """Lifecycle state of a journey."""

    PLANNED = "planned"
    ACTIVE = "active"
    PAUSED = "paused"
    COMPLETED = "completed"
    ARCHIVED = "archived"


class MilestoneStatus(StrEnum):
    """Completion state of a milestone."""

    PENDING = "pending"
    COMPLETED = "completed"


class EventType(StrEnum):
    """Classification of a progress event."""

    PROGRESS = "progress"
    MILESTONE_COMPLETED = "milestone_completed"
