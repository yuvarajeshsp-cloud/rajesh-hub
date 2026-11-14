import type { InningsEvent, Match } from "./engine/types"
import { newId } from "./store"

const b = (runs: number, extra?: "wd" | "nb" | "b" | "lb"): InningsEvent => ({ type: "ball", runs, extra })
const out = (kind: "bowled" | "caught" | "lbw" | "run-out", fielder?: string): InningsEvent => ({ type: "ball", runs: 0, wicket: { kind, out: "striker", fielder } })

/** A 5-over match partway through the chase, for showing the screens without scoring first. */
export function demoMatch(): Match {
  const first: InningsEvent[] = [
    { type: "batter", name: "Arun" }, { type: "batter", name: "Karthik" }, { type: "bowler", name: "Vijay" },
    b(1), b(4), b(0), b(0, "wd"), b(2), b(6), b(1),
    { type: "bowler", name: "Suresh" },
    b(0), out("caught", "Mani"), { type: "batter", name: "Dinesh" }, b(4), b(1), b(1, "lb"), b(0),
    { type: "bowler", name: "Vijay" },
    b(6), b(2), b(1), b(0, "nb"), b(4), b(1), b(0),
    { type: "bowler", name: "Suresh" },
    b(1), b(1), out("bowled"), { type: "batter", name: "Hari" }, b(2), b(4), b(0),
    { type: "bowler", name: "Mani" },
    b(1), b(6), b(0), b(1), b(2), b(4),
  ]
  const second: InningsEvent[] = [
    { type: "batter", name: "Ravi" }, { type: "batter", name: "Bala" }, { type: "bowler", name: "Prakash" },
    b(0), b(4), b(1), b(1), b(0, "wd"), b(6), b(0),
    { type: "bowler", name: "Senthil" },
    b(1), b(2), out("lbw"), { type: "batter", name: "Mani" }, b(4), b(0), b(1),
    { type: "bowler", name: "Prakash" },
    b(1), b(6), b(0), b(2),
  ]
  return {
    id: newId(),
    createdAt: new Date().toISOString(),
    teamA: "Royal Strikers",
    teamB: "Chennai Lions",
    overs: 5,
    playersPerSide: 11,
    tossWinner: "Chennai Lions",
    tossChoice: "bowl",
    squads: {
      "Royal Strikers": ["Arun", "Karthik", "Dinesh", "Hari", "Prakash", "Senthil", "Gopi", "Naveen", "Ajay", "Sanjay", "Ram"],
      "Chennai Lions": ["Ravi", "Bala", "Mani", "Vijay", "Suresh", "Kumar", "Siva", "Ganesh", "Raju", "Deepak", "Anand"],
    },
    innings: [
      { batting: "Royal Strikers", bowling: "Chennai Lions", events: first },
      { batting: "Chennai Lions", bowling: "Royal Strikers", events: second },
    ],
  }
}
