

import { Match, Player, Achievement } from '@/types';
import { achievements as achievementDefs } from '@/lib/achievements';

export const calculateLevel = (xp: number) => {
    // Adjusted the divisor from 10 to 5 to make leveling faster.
    return Math.floor(Math.sqrt(xp) / 5) + 1;
}

export const getXpForNextLevel = (level: number) => {
    // Returns XP needed to reach the *next* level from the given level.
    return Math.pow(level * 5, 2);
}

export const K_FACTOR = 32;
export const STARTING_ELO = 1200;

/** Margin multiplier: 1 for 1–2 goal games, growing quadratically with bigger margins. */
export const eloMarginMultiplier = (team1Score: number, team2Score: number) => {
    const scoreDifference = Math.abs(team1Score - team2Score);
    return scoreDifference >= 2 ? 1 + Math.pow((scoreDifference - 2) / 9, 2) : 1;
};

/** Probability (0–1) that a team rated `rating` beats a team rated `opponentRating`. */
export const expectedScore = (rating: number, opponentRating: number) =>
    1 / (1 + Math.pow(10, (opponentRating - rating) / 400));

/**
 * ELO change for team 1 in a 2v2 match (team 2 gets the opposite).
 * Ratings are the players' ELO before the match; teams are rated by their average.
 */
export const computeEloChange = (
    team1Ratings: number[],
    team2Ratings: number[],
    team1Score: number,
    team2Score: number,
) => {
    const avg = (r: number[]) => r.reduce((a, b) => a + b, 0) / r.length;
    const avgTeam1Rating = avg(team1Ratings);
    const avgTeam2Rating = avg(team2Ratings);
    const multiplier = eloMarginMultiplier(team1Score, team2Score);
    const expectedTeam1 = expectedScore(avgTeam1Rating, avgTeam2Rating);
    const team1Won = team1Score > team2Score;
    const change = multiplier * K_FACTOR * ((team1Won ? 1 : 0) - expectedTeam1);
    return { change, multiplier, expectedTeam1, avgTeam1Rating, avgTeam2Rating };
};

export const calculateStatsAndAchievements = (
    currentPlayers: Omit<Player, 'wins'|'losses'|'goalsFor'|'goalsAgainst'|'achievements'|'elo'|'highestElo'|'lowestElo'|'xp'|'level'|'longestWinStreak'|'longestLossStreak'|'currentWinStreak'|'currentLossStreak'>[],
    allMatches: Match[]
  ): { playersWithStats: Player[], matchesWithElo: Match[] } => {
    
    if (!Array.isArray(currentPlayers)) {
        console.error("calculateStats received non-array for currentPlayers:", currentPlayers);
        return { playersWithStats: [], matchesWithElo: allMatches };
    }

    const playerStatsMap = new Map<string, Player>();
    
    currentPlayers.forEach(p => {
        playerStatsMap.set(p.id, {
            ...p,
            status: p.status || 'active',
            wins: 0,
            losses: 0,
            goalsFor: 0,
            goalsAgainst: 0,
            achievements: [],
            elo: STARTING_ELO,
            highestElo: STARTING_ELO,
            lowestElo: STARTING_ELO,
            xp: 0,
            level: 1,
            longestWinStreak: 0,
            longestLossStreak: 0,
            currentWinStreak: 0,
            currentLossStreak: 0,
            form: [],
        });
    });

    // Copy the matches so the eloChange we attach doesn't leak into the caller's (possibly cached) objects.
    const matchesSorted = allMatches.map(m => ({ ...m })).sort((a,b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // Each player's ELO right after each of their matches (key: `${matchId}:${playerId}`).
    const eloAfterMatch = new Map<string, number>();

    for (const match of matchesSorted) {
        const team1Ids = match.team1;
        const team2Ids = match.team2;
        const allPlayerIds = [...team1Ids, ...team2Ids];

        const allPlayersInMatchExist = allPlayerIds.every(id => playerStatsMap.has(id));
        if (!allPlayersInMatchExist) continue;

        const team1Won = match.team1Score > match.team2Score;
        
        // ELO before this match
        const elosBefore: { [id: string]: number } = {};
        allPlayerIds.forEach(id => {
            elosBefore[id] = playerStatsMap.get(id)!.elo;
        });

        const { change: ratingChangeTeam1, multiplier: eloMultiplier, avgTeam1Rating, avgTeam2Rating } =
            computeEloChange(team1Ids.map(id => elosBefore[id]), team2Ids.map(id => elosBefore[id]), match.team1Score, match.team2Score);

        match.eloChange = {
            team1: ratingChangeTeam1,
            team2: -ratingChangeTeam1,
        }
        match.eloMultiplier = eloMultiplier;

        // Giant Killer Check
        if (team1Won && (avgTeam2Rating - avgTeam1Rating >= 100)) {
            team1Ids.forEach(id => playerStatsMap.get(id)?.achievements.push({ id: 'giantKiller', name: '', description: '' }));
        } else if (!team1Won && (avgTeam1Rating - avgTeam2Rating >= 100)) {
            team2Ids.forEach(id => playerStatsMap.get(id)?.achievements.push({ id: 'giantKiller', name: '', description: '' }));
        }
        
        const totalScore = match.team1Score + match.team2Score;
        if (totalScore >= 26) {
             allPlayerIds.forEach(id => playerStatsMap.get(id)?.achievements.push({ id: 'goalFest', name: '', description: '' }));
        }
        if (totalScore >= 30) {
             allPlayerIds.forEach(id => playerStatsMap.get(id)?.achievements.push({ id: 'superScorer', name: '', description: '' }));
        }
        if (totalScore >= 35) {
             allPlayerIds.forEach(id => playerStatsMap.get(id)?.achievements.push({ id: 'highRoller', name: '', description: '' }));
        }


        allPlayerIds.forEach(playerId => {
            const stats = playerStatsMap.get(playerId);
            if (!stats) return;

            const isTeam1 = team1Ids.includes(playerId);
            const myScore = isTeam1 ? match.team1Score : match.team2Score;
            const opponentScore = isTeam1 ? match.team2Score : match.team1Score;
            const won = myScore > opponentScore;

            stats.goalsFor += myScore;
            stats.goalsAgainst += opponentScore;
            stats.xp += 25; // Increased XP for playing a match

            // Track form guide (last 5 results)
            if (!stats.form) stats.form = [];
            stats.form.push(won ? 'W' : 'L');

            if (won) {
                stats.wins++;
                stats.xp += 50; // Increased XP for winning
                stats.currentWinStreak++;
                stats.longestLossStreak = Math.max(stats.longestLossStreak, stats.currentLossStreak);
                stats.currentLossStreak = 0;

                // The Wall check
                if (opponentScore <= 5) {
                    stats.achievements.push({ id: 'theWall', name: '', description: '' });
                }

                // The Outsider check — compare directly instead of spread over array
                const myElo = elosBefore[playerId];
                const [e1, e2, e3, e4] = allPlayerIds.map(id => elosBefore[id]);
                const minElo = Math.min(e1, e2, e3, e4);
                if (myElo === minElo) {
                    stats.achievements.push({ id: 'outsider', name: '', description: '' });
                }

            } else {
                stats.losses++;
                stats.currentLossStreak++;
                stats.longestWinStreak = Math.max(stats.longestWinStreak, stats.currentWinStreak);
                stats.currentWinStreak = 0;
            }
            
            stats.elo += isTeam1 ? ratingChangeTeam1 : -ratingChangeTeam1;
            stats.highestElo = Math.max(stats.highestElo, stats.elo);
            stats.lowestElo = Math.min(stats.lowestElo, stats.elo);
            eloAfterMatch.set(`${match.id}:${playerId}`, stats.elo);

            // ELO Milestones
            if (stats.elo >= 1300) stats.achievements.push({ id: 'eloContender', name: 'ELO Contender', description: 'Reach an ELO of 1300.' });
            if (stats.elo >= 1350) stats.achievements.push({ id: 'eloChallenger', name: 'ELO Challenger', description: 'Reach an ELO of 1350.' });
            if (stats.elo >= 1400) stats.achievements.push({ id: 'elitePlayer', name: 'Elite Player', description: 'Reach an ELO of 1400.' });
            if (stats.elo >= 1450) stats.achievements.push({ id: 'eloVirtuoso', name: 'ELO Virtuoso', description: 'Reach an ELO of 1450.' });
            if (stats.elo >= 1500) stats.achievements.push({ id: 'eloMasterPlayer', name: 'ELO Master', description: 'Reach an ELO of 1500.' });
            if (stats.elo >= 1600) stats.achievements.push({ id: 'eloGrandmaster', name: 'ELO Grandmaster', description: 'Reach an ELO of 1600.' });

            // Comeback Kid check
            if (stats.elo >= stats.lowestElo + 50) {
                stats.achievements.push({ id: 'comebackKid', name: 'Comeback Kid', description: 'Climb 50 ELO points after hitting your lowest ELO rating.' });
            }
        });
    }

    // Post-loop calculations for rankings and streaks
    const finalPlayersWithStats = Array.from(playerStatsMap.values());
    const rankedActivePlayers = finalPlayersWithStats.filter(p => p.status === 'active').sort((a, b) => b.elo - a.elo);

    if (rankedActivePlayers.length > 0) {
        const topPlayerId = rankedActivePlayers[0].id;
        const topPlayerStats = playerStatsMap.get(topPlayerId);
        if (topPlayerStats) {
            topPlayerStats.achievements.push({ id: 'kingOfTheHill', name: '', description: '' });
        }
    }

    // Pre-group matches by player ID for O(n) lookup instead of O(n²) filtering
    const matchesByPlayer = new Map<string, Match[]>();
    for (const match of matchesSorted) {
        for (const id of match.players) {
            if (!matchesByPlayer.has(id)) matchesByPlayer.set(id, []);
            matchesByPlayer.get(id)!.push(match);
        }
    }

    // Finalize stats (streaks, achievements) after all matches are processed
    const finalPlayers: Player[] = [];
    for (const p of currentPlayers) {
        const stats = playerStatsMap.get(p.id);
        if (!stats) continue;
        
        stats.longestWinStreak = Math.max(stats.longestWinStreak, stats.currentWinStreak);
        stats.longestLossStreak = Math.max(stats.longestLossStreak, stats.currentLossStreak);
        
        // Keep only the last 5 form results
        if (stats.form) stats.form = stats.form.slice(-5);
        
        const playerAchievements: Achievement[] = [];
        const uniqueAchievements = new Set(stats.achievements.map(a => a.id));

        const addAchievement = (id: string) => {
            if (!uniqueAchievements.has(id)) {
                 const def = achievementDefs[id];
                if (def) {
                    playerAchievements.push({ id: def.id, name: def.name, description: def.description });
                    uniqueAchievements.add(id);
                    stats.xp += def.xp;
                }
            }
        };

        // Add achievements from the loop
        stats.achievements.forEach(ach => addAchievement(ach.id));
        
        // Win based
        if (stats.wins >= 1) addAchievement('firstBlood');
        if (stats.wins >= 5) addAchievement('noviceVictor');
        if (stats.wins >= 10) addAchievement('seasonedPro');
        if (stats.wins >= 25) addAchievement('kickerVeteran');
        if (stats.wins >= 50) addAchievement('kickerLegend');
        if (stats.wins >= 100) addAchievement('centurion');
        if (stats.wins >= 200) addAchievement('doubleCenturion');
        if (stats.wins >= 1000) addAchievement('kickerGod');

        // Streak based
        if (stats.longestWinStreak >= 3) addAchievement('hotStreak');
        if (stats.longestWinStreak >= 5) addAchievement('unstoppableForce');
        if (stats.longestWinStreak >= 10) addAchievement('invincible');
        if (stats.longestWinStreak >= 15) addAchievement('worldBreaker');
        if (stats.longestWinStreak >= 20) addAchievement('unbreakable');
        if (stats.longestLossStreak >= 3) addAchievement('unluckyStreak');
        if (stats.longestLossStreak >= 5) addAchievement('slump');
        if (stats.longestLossStreak >= 10) addAchievement('theAbyss');
        
        // Match count based
        const totalMatches = stats.wins + stats.losses;
        if (totalMatches >= 50) addAchievement('theGrinder');
        if (totalMatches >= 100) addAchievement('centuryClub');
        if (totalMatches >= 500) addAchievement('thePillar');

        // Goal based
        if (stats.goalsFor >= 250) addAchievement('goalMachine250');
        if (stats.goalsFor >= 500) addAchievement('goalMachine500');
        if (stats.goalsFor >= 1000) addAchievement('goalMachine1000');
        if (stats.goalsFor >= 2000) addAchievement('goalMachine2000');
        if (stats.goalsFor >= 10000) addAchievement('goalMachine10000');

        let cleanSheets = 0;
        const teammateWins: { [key: string]: number } = {};
        const teammateWinStreaks: { [key: string]: { current: number, longest: number } } = {};
        let equilibristeCount = 0;
        let eloMasterStreak = 0;

        // Use pre-grouped map for O(1) player match lookup
        const playerMatches = (matchesByPlayer.get(p.id) ?? []);

        for (let i = 0; i < playerMatches.length; i++) {
            const match = playerMatches[i];
            const isTeam1 = match.team1.includes(p.id);
            const won = (isTeam1 && match.team1Score > match.team2Score) || (!isTeam1 && match.team2Score > match.team1Score);
            
            // Score based
            if (won && ((isTeam1 && match.team2Score === 0) || (!isTeam1 && match.team1Score === 0)) && (isTeam1 ? match.team1Score : match.team2Score) >= 11) {
                addAchievement('cleanSheet');
                cleanSheets++;
            }
            if (!won && ((isTeam1 && match.team1Score <= 1) || (!isTeam1 && match.team2Score <= 1)) && (isTeam1 ? match.team2Score : match.team1Score) >= 11) {
                addAchievement('bruisedEgo');
            }
            if (won && ((isTeam1 && match.team1Score >= 11) || (!isTeam1 && match.team2Score >= 11)) && (isTeam1 ? match.team2Score : match.team1Score) === 1) {
                addAchievement('dominator');
            }
             if (Math.abs(match.team1Score - match.team2Score) === 2) {
                addAchievement('clutchPlayer');
            }
            
            if ((match.team1Score === 11 && match.team2Score === 9) || (match.team1Score === 9 && match.team2Score === 11)) {
                equilibristeCount++;
            }

            // Teammate based
            const teammateId = isTeam1 ? match.team1.find(id => id !== p.id) : match.team2.find(id => id !== p.id);
            if (teammateId) {
                if (!teammateWinStreaks[teammateId]) {
                    teammateWinStreaks[teammateId] = { current: 0, longest: 0 };
                }
                if (won) {
                    teammateWins[teammateId] = (teammateWins[teammateId] || 0) + 1;
                    teammateWinStreaks[teammateId].current++;
                    teammateWinStreaks[teammateId].longest = Math.max(teammateWinStreaks[teammateId].longest, teammateWinStreaks[teammateId].current);
                } else {
                    teammateWinStreaks[teammateId].current = 0;
                }
            }

            // Double Peine check
            if (i > 0 && won) {
                const prevMatch = playerMatches[i-1];
                const prevIsTeam1 = prevMatch.team1.includes(p.id);
                const prevWon = (prevIsTeam1 && prevMatch.team1Score > prevMatch.team2Score) || (!prevIsTeam1 && prevMatch.team2Score > prevMatch.team1Score);
                
                if (prevWon) {
                    const prevTeammateId = prevIsTeam1 ? prevMatch.team1.find(id => id !== p.id) : prevMatch.team2.find(id => id !== p.id);
                    if (teammateId && prevTeammateId && teammateId !== prevTeammateId) {
                        addAchievement('doublePeine');
                    }
                }
            }
            
            // ELO Master check — the player's ELO right after this match
            const eloAfter = eloAfterMatch.get(`${match.id}:${p.id}`) ?? stats.elo;
            if (eloAfter > 1300) {
              eloMasterStreak++;
            } else {
              eloMasterStreak = 0;
            }
            if (eloMasterStreak >= 10) {
              addAchievement('eloMaster');
            }
        }
        
        if (cleanSheets >= 5) addAchievement('perfectGame');
        if (equilibristeCount >= 5) addAchievement('equilibriste');

        if (Object.values(teammateWins).some(wins => wins >= 5)) {
            addAchievement('dynamicDuo');
        }
        if (Object.values(teammateWins).some(wins => wins >= 25)) {
            addAchievement('shockingPartners');
        }
        if (Object.values(teammateWinStreaks).some(s => s.longest >= 10)) {
            addAchievement('theUnstoppables');
        }
        
        stats.achievements = Array.from(uniqueAchievements).map(id => achievementDefs[id]).filter(Boolean).sort((a,b) => b.xp - a.xp);
        stats.level = calculateLevel(stats.xp);
        finalPlayers.push(stats);
    }
    
    return { playersWithStats: finalPlayers, matchesWithElo: matchesSorted };
  }
