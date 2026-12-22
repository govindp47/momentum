import { Flag, Trophy } from "lucide-react";
import { resolveAchievementEmblem } from "@/components/stride/icons";
import { AchievementCard } from "@/components/ui/achievement-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAchievementDetails,
  useAchievements,
} from "@/hooks/queries/use-stride";

const gridClass =
  "grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.75rem),1fr))] justify-center justify-items-center gap-3 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),12rem))] sm:gap-5";

export function JourneyAchievementTrail({ journeyId }: { journeyId: number }) {
  const achievements = useAchievements(journeyId, true);
  const details = useAchievementDetails(journeyId);
  const earned = achievements.data?.filter(
    (achievement) => achievement.is_unlocked,
  ).length;
  const definitions = new Map(
    details.data?.achievements.map((detail) => [detail.key, detail]),
  );

  return (
    <section
      aria-labelledby="journey-achievement-trail"
      className="min-w-0 rounded-3xl border border-border/70 bg-card/80 p-4 shadow-sm md:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/10">
            <Trophy
              aria-hidden="true"
              className="size-4 text-(--journey-accent)"
            />
          </span>
          <div>
            <h2
              id="journey-achievement-trail"
              className="text-base font-bold tracking-tight md:text-lg"
            >
              Trophy trail
            </h2>
            <p className="text-xs text-muted-foreground">
              Marks you’ve earned and challenges still ahead.
            </p>
          </div>
        </div>
        {!!achievements.data?.length && (
          <p className="rounded-2xl border border-(--journey-accent)/20 bg-(--journey-accent)/5 px-3 py-1.5 text-xs font-semibold tabular-nums">
            {earned} of {achievements.data.length} earned
          </p>
        )}
      </div>

      <div className="mt-4 rounded-2xl border border-border/55 bg-background/30 p-3 sm:p-4">
        {achievements.data ? (
          achievements.data.length > 0 ? (
            <div className="space-y-6">
              {[true, false].map((unlocked) => {
                const collection = achievements.data.filter(
                  (item) => item.is_unlocked === unlocked,
                );
                const Icon = unlocked ? Trophy : Flag;
                return (
                  <section
                    key={String(unlocked)}
                    aria-label={unlocked ? "Earned trophies" : "Trophies ahead"}
                    className={
                      unlocked
                        ? "rounded-3xl border border-(--journey-accent)/25 bg-(--journey-accent)/5 p-3 sm:p-5"
                        : "border-t border-dashed border-(--journey-accent)/25 pt-5 sm:pl-6"
                    }
                  >
                    <div className="mb-4 flex items-center gap-2">
                      <Icon
                        aria-hidden="true"
                        className="size-4 text-(--journey-accent)"
                      />
                      <h3 className="text-xs font-bold uppercase tracking-[0.08em]">
                        {unlocked
                          ? "Claimed along the way"
                          : "Beyond the next bend"}
                      </h3>
                      <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                        {collection.length}
                      </span>
                    </div>
                    {collection.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        {unlocked
                          ? "Your first trophy is waiting out on the trail."
                          : "Every trophy on this trail has been claimed."}
                      </p>
                    )}
                    <div className={gridClass}>
                      {collection.map((achievement) => {
                        const detail = definitions.get(achievement.key);
                        const hasPosting =
                          achievement.is_unlocked &&
                          achievement.key.startsWith("custom:");
                        return (
                          <AchievementCard
                            key={achievement.key}
                            title={achievement.title}
                            description={
                              detail?.description || achievement.description
                            }
                            stone={achievement.stone}
                            icon={resolveAchievementEmblem(achievement, detail)}
                            earned={achievement.is_unlocked}
                            earnedAt={
                              detail?.completed_at ?? achievement.unlocked_at
                            }
                            moments={
                              hasPosting
                                ? detail
                                  ? (detail.moments_earned ?? 0)
                                  : null
                                : 0
                            }
                            onRetryMoments={
                              hasPosting &&
                              (details.isError || (details.data && !detail))
                                ? () => void details.refetch()
                                : undefined
                            }
                          />
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <p className="p-3 text-xs text-muted-foreground">
              This trail has no trophies to chase yet.
            </p>
          )
        ) : achievements.isError ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-2">
            <p role="alert" className="text-xs text-muted-foreground">
              The trophies couldn’t be loaded.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl"
              disabled={achievements.isFetching}
              onClick={() => void achievements.refetch()}
            >
              Retry trophy trail
            </Button>
          </div>
        ) : (
          <div
            role="status"
            aria-label="Loading trophy trail"
            className={gridClass}
          >
            <Skeleton className="h-56 w-full max-w-48 rounded-4xl" />
            <Skeleton className="hidden h-56 w-full max-w-48 rounded-4xl min-[380px]:block" />
            <Skeleton className="hidden h-56 w-full max-w-48 rounded-4xl md:block" />
          </div>
        )}
      </div>
    </section>
  );
}
