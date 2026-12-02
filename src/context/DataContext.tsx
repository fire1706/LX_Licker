
'use client';

import {
  createContext,
  useContext,
  useState,
  ReactNode,
  useCallback,
} from 'react';
import { NewMatchData, EditableMatchData, Match } from '@/types';
import type { MatchOutcome } from '@/lib/matchEvents';

/** POST /api/matches response: the saved match plus what changed (null if unavailable). */
export type SavedMatch = Match & { outcome: MatchOutcome | null };

type NewPlayerData = {
  firstName: string;
  lastName: string;
  acronym: string;
  imageUrl?: string;
};

interface DataContextType {
  addMatch: (matchData: NewMatchData) => Promise<SavedMatch | null>;
  updateMatch: (matchData: EditableMatchData) => Promise<void>;
  deleteMatch: (matchId: string) => Promise<void>;
  /** Resolves to an error message, or null when the player was added. */
  addPlayer: (playerData: NewPlayerData) => Promise<string | null>;
  updatePlayerStatus: (playerId: string, status: 'active' | 'retired') => Promise<void>;
  dataVersion: number;
  refreshData: () => void;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider = ({children}: {children: ReactNode}) => {
  // This state is just a counter to trigger re-fetches in components
  const [dataVersion, setDataVersion] = useState(0);

  const refreshData = useCallback(() => {
    setDataVersion(v => v + 1);
  }, []);

  const addMatch = async (matchData: NewMatchData): Promise<SavedMatch | null> => {
    try {
      const response = await fetch('/api/matches', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(matchData),
      });
      if (!response.ok) throw new Error('Failed to add match');
      // No refetch here; components will use refreshData
      return (await response.json()) as SavedMatch;
    } catch (error) {
      console.error("Error adding match:", error);
      return null;
    }
  };

  const updateMatch = async (matchData: EditableMatchData) => {
    try {
      const response = await fetch(`/api/matches/${matchData.id}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(matchData),
      });
      if (!response.ok) throw new Error('Failed to update match');
    } catch (error) {
      console.error("Error updating match:", error);
    }
  };

  const deleteMatch = async (matchId: string) => {
    try {
      const response = await fetch(`/api/matches/${matchId}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Failed to delete match');
    } catch (error) {
      console.error("Error deleting match:", error);
    }
  };

  const addPlayer = async (playerData: NewPlayerData) => {
    try {
      const response = await fetch('/api/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(playerData),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        return data.error || 'Failed to add player';
      }
      return null;
    } catch (error) {
      console.error("Error adding player:", error);
      return 'Could not reach the server';
    }
  };

   const updatePlayerStatus = async (playerId: string, status: 'active' | 'retired') => {
    try {
      const response = await fetch(`/api/players/${playerId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        throw new Error('Failed to update player status');
      }
    } catch (error) {
      console.error('Error updating player status:', error);
    }
  };

  return (
    <DataContext.Provider
      value={{
        addMatch,
        updateMatch,
        deleteMatch,
        addPlayer,
        updatePlayerStatus,
        dataVersion,
        refreshData,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (context === undefined) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};


