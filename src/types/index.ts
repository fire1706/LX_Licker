

export interface Achievement {
  id: string;
  name: string;
  description: string;
}

export interface Player {
  id: string;
  firstName: string;
  lastName: string;
  acronym: string;
  nickname?: string;
  imageUrl?: string;
  status: 'active' | 'retired';
  wins: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  achievements: Achievement[];
  elo: number;
  highestElo: number;
  lowestElo: number;
  xp: number;
  level: number;
  longestWinStreak: number;
  longestLossStreak: number;
  currentWinStreak: number;
  currentLossStreak: number;
  form?: ('W' | 'L')[];
  seasonTitles?: string[]; // labels of seasons this player won, e.g. ["Q3 2026"]
}

export interface Match {
  id:string;
  team1: [string, string];
  team2: [string, string];
  team1Score: number;
  team2Score: number;
  date: string;
  players: string[]; // Added for easier querying
  eloChange?: {
    team1: number;
    team2: number;
  };
  eloMultiplier?: number;
}

export type NewMatchData = Omit<Match, 'id' | 'date' | 'players' | 'eloChange' | 'eloMultiplier'>;
export type EditableMatchData = Omit<Match, 'date' | 'players' | 'eloChange' | 'eloMultiplier'>;

export interface PlayerWithOptionalStats extends Omit<Player, 'wins' | 'losses' | 'goalsFor' | 'goalsAgainst' | 'achievements' | 'elo' | 'highestElo' | 'lowestElo' | 'xp' | 'level' | 'longestWinStreak' | 'longestLossStreak' | 'currentWinStreak' | 'currentLossStreak' | 'form'> {
  wins?: number;
  losses?: number;
  goalsFor?: number;
  goalsAgainst?: number;
  achievements?: Achievement[];
  elo?: number;
  eloChange?: number;
  highestElo?: number;
  lowestElo?: number;
  xp?: number;
  level?: number;
  longestWinStreak?: number;
  longestLossStreak?: number;
  currentWinStreak?: number;
  currentLossStreak?: number;
  form?: ('W' | 'L')[];
  seasonTitles?: string[];
}

// Data structure for the performance trend chart
export interface PerformanceRecord {
  match: number;
  winRate: number;
  elo: number;
}

// Data structure for detailed player analysis
export interface PlayerAnalysisData {
  player: Player;
  matches: Match[];
  allPlayers: Player[];
  performanceTrend: PerformanceRecord[];
  dynamicDuo: { player: Player; wins: number } | null;
  nemesis: { player: Player; losses: number } | null;
  blueWins: number;
  blueLosses: number;
  redWins: number;
  redLosses: number;
}

export interface Rivalry {
  player1: Player;
  player2: Player;
  matchesPlayed: number;
  player1Wins: number;
  player2Wins: number;
  lastMatchDate: string;
}

export interface SignatureStats {
  isFortress: boolean;
  isFinisher: boolean;
}

// Tournament Types
export interface TournamentTeam {
  id: string;
  name: string;
  player1: string;
  player2: string;
  elo?: number;
}

export interface TournamentMatch {
  id: string;
  tournamentId: string;
  round?: number;
  roundName?: string;
  isSecondLeg?: boolean;
  isBye?: boolean;
  team1: string[];
  team2: string[];
  team1Name: string;
  team2Name: string;
  team1Score: number;
  team2Score: number;
  date: string;
  players: string[];
  isCompleted: boolean;
  createdAt?: string; // Kept for sorting purposes
  bracketNodeId?: string; // Double elimination: bracket node this match belongs to
}

export interface LeagueStanding {
  teamId: string;
  teamName: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

export interface CupRound {
  round: number;
  matches: TournamentMatch[];
}

export type TournamentType = 'league' | 'cup' | 'double_elimination';
export type TournamentStatus = 'pending' | 'active' | 'completed';

export interface Tournament {
  id: string;
  name: string;
  type: TournamentType;
  status: TournamentStatus;
  createdAt: string;
  teams: TournamentTeam[];
  matches: string[]; // Storing match IDs
  standings?: LeagueStanding[]; // For league
  bracket?: unknown; // Double elimination: DoubleElimBracket (src/lib/doubleElimination.ts)
  winner?: string; // Team ID of the winner
}
    

    