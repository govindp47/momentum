import { getCommitmentCategoryMetadata } from "@/lib/commitment-categories";
import type { StoneId } from "@/lib/stones";
import type {
  BalanceAnalysisResponse,
  BalanceSignalResponse,
  TaskResponse,
} from "@/types/ledger";

export type BalanceAnalysisTone = BalanceSignalResponse["tone"];
export type BalanceAnalysisHighlight = Omit<
  BalanceSignalResponse,
  "subject_id"
> & {
  stone: StoneId;
  color: string | null;
};

const signalStones: Record<string, StoneId> = {
  "thirty-day-rhythm": "concord",
  "comeback-pulse": "emberwake",
  "comeback-arc": "crucible",
  "focus-release": "crucible",
  "harmony-streak": "concord",
  "harmony-era": "concord",
  "quiet-corner": "lodestar",
  "quiet-drift": "lodestar",
  "focus-magnet": "lodestar",
  "focus-gravity": "lodestar",
  "two-way-pull": "concord",
  "balanced-core": "concord",
  "turning-week": "emberwake",
  "center-thread": "concord",
  "balance-momentum": "emberwake",
  "steady-anchor": "concord",
  "structural-turn": "crucible",
  "closest-thread": "concord",
};

export function presentBalance(
  analysis: BalanceAnalysisResponse,
  tasks: TaskResponse[],
) {
  const colors = new Map(
    tasks.map((task) => [
      task.id,
      getCommitmentCategoryMetadata(task.category).color,
    ]),
  );
  return {
    score: analysis.score,
    level: analysis.level,
    unavailableReason: analysis.unavailable_reason,
    highlights: analysis.highlights.map(
      ({ subject_id, ...signal }): BalanceAnalysisHighlight => ({
        ...signal,
        stone:
          signalStones[
            subject_id === null ? signal.key : signal.key.replace(/-\d+$/, "")
          ] ?? "tidemark",
        color: subject_id === null ? null : (colors.get(subject_id) ?? null),
      }),
    ),
  };
}
