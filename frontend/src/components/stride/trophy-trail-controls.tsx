import { BadgeCheck, LockKeyhole } from "lucide-react";
import { AchievementDropdown } from "@/components/stride/achievement-dropdown";
import {
  StrideDateRangeControl,
  type DateBounds,
  type DateRange,
} from "@/components/stride/stride-date-range-control";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type TrophyStatus = "earned" | "locked";
export type TrophySort = "recent" | "oldest" | "moments" | "title";

const controlClass =
  "relative h-9 w-full rounded-2xl px-5 text-center [&>span]:w-full [&>svg]:absolute [&>svg]:right-2";
const statusClass =
  "h-9 gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-muted-foreground data-[state=on]:bg-violet-500/15 data-[state=on]:text-violet-800 dark:data-[state=on]:text-violet-200";

export function TrophyTrailControls({
  status,
  setStatus,
  range,
  setRange,
  sort,
  setSort,
  bounds,
  today,
  canSortByMoments,
}: {
  status: TrophyStatus;
  setStatus: (value: TrophyStatus) => void;
  range: DateRange;
  setRange: (value: DateRange) => void;
  sort: TrophySort;
  setSort: (value: TrophySort) => void;
  bounds: DateBounds;
  today: string;
  canSortByMoments: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "earned" && (
        <div className="grid w-full max-w-66 grid-cols-2 gap-1.5 sm:w-66">
          <StrideDateRangeControl
            id="trophy-date-window"
            label="Earned dates"
            range={range}
            setRange={setRange}
            bounds={bounds}
            today={today}
            className={controlClass}
          />
          <AchievementDropdown
            id="trophy-order"
            ariaLabel="Trophy order"
            value={sort === "moments" && !canSortByMoments ? "recent" : sort}
            className={controlClass}
            optionsWidth="10rem"
            groups={[
              {
                options: [
                  { value: "recent", label: "Newest first" },
                  { value: "oldest", label: "Oldest first" },
                  {
                    value: "moments",
                    label: "Most Moments",
                    disabled: !canSortByMoments,
                  },
                  { value: "title", label: "Name A–Z" },
                ],
              },
            ]}
            onValueChange={(value) => {
              if (
                value === "recent" ||
                value === "oldest" ||
                value === "moments" ||
                value === "title"
              )
                setSort(value);
            }}
          />
        </div>
      )}
      <ToggleGroup
        type="single"
        value={status}
        aria-label="Trophy status"
        className="gap-0.5 rounded-2xl border border-violet-500/20 bg-background/70 p-0.5"
        onValueChange={(value) => {
          if (value === "earned" || value === "locked") setStatus(value);
        }}
      >
        <ToggleGroupItem value="earned" className={statusClass}>
          <BadgeCheck aria-hidden="true" className="size-3.5" /> Earned
        </ToggleGroupItem>
        <ToggleGroupItem value="locked" className={statusClass}>
          <LockKeyhole aria-hidden="true" className="size-3.5" /> Locked
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
