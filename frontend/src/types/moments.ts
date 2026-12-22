export interface MomentBalanceResponse {
  balance: number;
}

export interface MomentPostingResponse {
  id: number;
  kind: "award" | "reversal" | "reinstatement";
  source_context: string;
  source_type: string;
  source_id: string;
  entitlement_key: string;
  reason: string;
  policy_version: number;
  base_amount: number;
  boost_bps: number;
  amount: number;
  effective_at: string;
  recorded_at: string;
  reverses_id: number | null;
}

export interface MomentHistoryResponse {
  items: MomentPostingResponse[];
  next_before_id: number | null;
}
