export type Extra = "wd" | "nb" | "b" | "lb"

export type DismissalKind = "bowled" | "caught" | "lbw" | "run-out" | "stumped" | "hit-wicket"

/** One thing that happened in an innings. The scorecard is always rebuilt from this list, so undo is just "drop the last event". */
export type InningsEvent =
  | {
      type: "ball"
      /** Runs off the bat (or runs completed for byes, leg byes and wides). */
      runs: number
      extra?: Extra
      wicket?: { kind: DismissalKind; out: "striker" | "non-striker"; fielder?: string }
    }
  | { type: "bowler"; name: string }
  | { type: "batter"; name: string }
  /** Scorer fixes who is on strike. */
  | { type: "swap" }

export interface Innings {
  batting: string
  bowling: string
  events: InningsEvent[]
}

export interface MatchSetup {
  teamA: string
  teamB: string
  overs: number
  playersPerSide: number
  tossWinner: string
  tossChoice: "bat" | "bowl"
  squads: Record<string, string[]>
}

export interface Match extends MatchSetup {
  id: string
  createdAt: string
  innings: Innings[]
}
