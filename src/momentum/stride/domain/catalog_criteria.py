"""Version two of the journey picker's criterion vocabulary and creation rules."""

from dataclasses import dataclass
from datetime import date
from decimal import ROUND_CEILING, Decimal
from sys import float_info
from typing import ClassVar, Literal, TypeAliasType, TypedDict, get_args, get_origin

from momentum.stride.domain.enums import CountChapterMode, TrackingMethod
from momentum.stride.domain.errors import ValidationError

type Period = Literal["day", "week", "month"]
type Measure = Literal["amount", "percent"]


class Progress(TypedDict):
    kind: Literal["progress"]
    value: float
    measure: Literal["amount", "percent", "remaining"]


class Goal(TypedDict):
    value: float
    measure: Measure


class SingleLog(Goal):
    kind: Literal["single_log"]


class Activity(TypedDict):
    kind: Literal["activity"]
    count: int
    period: Period
    pattern: Literal["distinct", "consecutive"]


class LogCount(TypedDict):
    kind: Literal["log_count"]
    count: int


class SinceStart(Goal):
    kind: Literal["since_start"]
    days: int


class BeforeTarget(Goal):
    kind: Literal["before_target"]
    daysEarly: int


class Ahead(TypedDict):
    kind: Literal["ahead_of_schedule"]
    percent: float
    elapsedPercent: float


class OnPace(TypedDict):
    kind: Literal["on_pace"]
    weeks: int


class FinishDays(TypedDict):
    kind: Literal["finish_active_days"]
    days: int
    windowDays: int


class FinishStreak(TypedDict):
    kind: Literal["finish_streak"]
    days: int


class Rhythm(TypedDict):
    kind: Literal["weekly_rhythm"]
    activeDays: int
    weeks: int


class Anniversary(TypedDict):
    kind: Literal["anniversary"]
    years: int


class Best(TypedDict):
    kind: Literal["personal_best"]
    improvements: int


class PeriodTotal(TypedDict):
    kind: Literal["period_total"]
    value: float
    period: Period


class Comeback(TypedDict):
    kind: Literal["comeback"]
    inactiveDays: int


class ComebackStreak(TypedDict):
    kind: Literal["comeback_streak"]
    inactiveDays: int
    streakDays: int


class ComebackActivity(TypedDict):
    kind: Literal["comeback_activity"]
    inactiveDays: int
    activeDays: int
    windowDays: int


class Chapter(TypedDict):
    kind: Literal["chapter"]
    chapter: int


class ChapterSequence(TypedDict):
    kind: Literal["chapter_sequence"]
    firstChapter: int
    lastChapter: int


type Criteria = (
    Progress
    | SingleLog
    | Activity
    | LogCount
    | SinceStart
    | BeforeTarget
    | Ahead
    | OnPace
    | FinishDays
    | FinishStreak
    | Rhythm
    | Anniversary
    | Best
    | PeriodTotal
    | Comeback
    | ComebackStreak
    | ComebackActivity
    | Chapter
    | ChapterSequence
)


# Use the same discriminated shapes for HTTP and non-HTTP callers.
_PARAMETERS = {
    get_args(shape.__annotations__["kind"])[0]: shape.__annotations__
    for shape in get_args(Criteria.__value__)
}


@dataclass(frozen=True, slots=True)
class CatalogCriterion:
    criteria: Criteria
    chapter_ids: tuple[int, ...] = ()
    version: ClassVar[int] = 2


def goal_amount(value: float, measure: str, target: float, is_count: bool) -> float:
    if measure == "remaining":
        return max(0.0, float(Decimal(str(target)) - Decimal(str(value))))
    if measure == "percent":
        amount = Decimal(str(target)) * Decimal(str(value)) / 100
        return float(amount.to_integral_value(rounding=ROUND_CEILING) if is_count else amount)
    return value


def bind_criterion(
    rule: Criteria,
    *,
    method: TrackingMethod,
    target: float,
    start: date,
    deadline: date | None,
    mode: CountChapterMode | None,
    chapter_ids: tuple[int, ...],
) -> CatalogCriterion:
    """Validate against the newly created journey and bind ordinals exactly once."""

    def invalid(message: str) -> ValidationError:
        return ValidationError("criteria", message)

    if method not in (TrackingMethod.COUNT, TrackingMethod.QUANTITY):
        raise invalid("Catalog criteria require a count or quantity journey.")
    count = method == TrackingMethod.COUNT
    individual = count and mode == CountChapterMode.INDIVIDUAL
    parameters = _PARAMETERS.get(rule.get("kind"))
    if parameters is None or parameters.keys() != rule.keys():
        raise invalid("Unknown criterion kind or incorrect parameters.")
    for key, value in rule.items():
        expected = parameters[key]
        if isinstance(expected, TypeAliasType):
            expected = expected.__value__
        if get_origin(expected) is Literal:
            if value not in get_args(expected):
                raise invalid(f"Invalid {key} for this criterion.")
            continue
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise invalid(f"{key} must be numeric.")
        if expected is int:
            if type(value) is not int or value > 2**53 - 1:
                raise invalid(f"{key} must be a safe whole number.")
        elif not -float_info.max <= value <= float_info.max:
            raise invalid(f"{key} must be a finite number.")
        if value < 0 or (value == 0 and key != "daysEarly"):
            raise invalid(f"{key} is outside the allowed range.")

    if rule["kind"] in ("single_log", "personal_best") and count:
        raise invalid("Single-entry records require a quantity journey.")
    if rule["kind"] in ("before_target", "ahead_of_schedule", "on_pace") and deadline is None:
        raise invalid("This requirement needs a target date.")
    if rule["kind"] in ("ahead_of_schedule", "on_pace") and deadline == start:
        raise invalid("A pace requirement needs a target date later than the start date.")

    required_days = 0
    if (
        rule["kind"] == "progress"
        or rule["kind"] == "single_log"
        or rule["kind"] == "since_start"
        or rule["kind"] == "before_target"
    ):
        value, measure = rule["value"], rule["measure"]
        if measure == "percent":
            if value > 100:
                raise invalid("Percentage must be at most 100.")
        elif count and not float(value).is_integer():
            raise invalid("Chapter amounts must be whole numbers.")
        elif (measure == "remaining" and value >= target) or (
            rule["kind"] != "single_log" and value > target
        ):
            raise invalid("The amount must fit the journey target.")
    elif rule["kind"] == "ahead_of_schedule":
        if not rule["elapsedPercent"] < rule["percent"] <= 100:
            raise invalid("Elapsed percentage must be below the progress percentage, at most 100.")
    elif rule["kind"] == "weekly_rhythm":
        if rule["activeDays"] > 7:
            raise invalid("At most seven active days fit in a week.")
        required_days = rule["activeDays"] * rule["weeks"]
    elif rule["kind"] == "finish_active_days" or rule["kind"] == "comeback_activity":
        required_days = rule["days"] if rule["kind"] == "finish_active_days" else rule["activeDays"]
        if required_days > rule["windowDays"]:
            raise invalid("Active days must fit the window.")
    elif rule["kind"] == "finish_streak":
        required_days = rule["days"]
    elif rule["kind"] == "comeback_streak":
        required_days = rule["streakDays"]
    elif rule["kind"] == "activity" or rule["kind"] == "log_count":
        required_days = rule["count"]
    elif rule["kind"] == "period_total" and count:
        if not float(rule["value"]).is_integer() or (individual and rule["value"] > target):
            raise invalid("Period totals must fit the chapter configuration.")
    elif rule["kind"] == "chapter" or rule["kind"] == "chapter_sequence":
        if rule["kind"] == "chapter":
            first = last = rule["chapter"]
        else:
            first, last = rule["firstChapter"], rule["lastChapter"]
            if first >= last:
                raise invalid("The sequence must end after its first chapter.")
        if not individual or last > len(chapter_ids):
            raise invalid("Choose existing individual chapters.")
        return CatalogCriterion(rule, chapter_ids[first - 1 : last])
    if individual and required_days > len(chapter_ids):
        raise invalid("The requirement exceeds the number of individual chapters.")
    return CatalogCriterion(rule)
