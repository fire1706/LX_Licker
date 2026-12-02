
'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useRouter, useParams } from 'next/navigation';
import { useData } from '@/context/DataContext';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Swords } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { PlayerOption } from '@/components/PlayerAvatar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import type { Match, Player } from '@/types';

const formSchema = z.object({
  team1player1: z.string().min(1, 'Player is required.'),
  team1player2: z.string().min(1, 'Player is required.'),
  team2player1: z.string().min(1, 'Player is required.'),
  team2player2: z.string().min(1, 'Player is required.'),
  team1Score: z.coerce.number().min(0),
  team2Score: z.coerce.number().min(0),
}).refine(data => {
  const players = [data.team1player1, data.team1player2, data.team2player1, data.team2player2];
  return new Set(players).size === players.length;
}, {
  message: 'Each player can only be selected once.',
  path: ['team2player2'], // Error shown on the last player field
}).refine(data => data.team1Score !== data.team2Score, {
    message: 'Scores cannot be a draw.',
    path: ['team2Score'],
}).refine(data => data.team1Score >= 11 || data.team2Score >= 11, {
    message: 'One team must have a score of at least 11.',
    path: ['team2Score']
});

type FormValues = z.infer<typeof formSchema>;

export default function EditMatchPage() {
  const { updateMatch, refreshData } = useData();
  const router = useRouter();
  const params = useParams();
  const { toast } = useToast();
  const matchId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [isLoading, setIsLoading] = useState(true);
  const [match, setMatch] = useState<Match | null>(null);
  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [formValuesToSave, setFormValuesToSave] = useState<FormValues | null>(null);
  const [authCode, setAuthCode] = useState('');
  const [authError, setAuthError] = useState('');

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      team1player1: '',
      team1player2: '',
      team2player1: '',
      team2player2: '',
      team1Score: 0,
      team2Score: 0,
    },
  });
  
  useEffect(() => {
    async function fetchData() {
        if (!matchId) return;
        setIsLoading(true);
        try {
            const [matchRes, playersRes] = await Promise.all([
                fetch(`/api/matches/${matchId}`),
                fetch('/api/players'),
            ]);

            if (!matchRes.ok || !playersRes.ok) {
                throw new Error('Failed to fetch data');
            }

            const matchData = await matchRes.json();
            const allPlayersData = await playersRes.json();
            
            setMatch(matchData);
            setAllPlayers(allPlayersData);

            if (matchData) {
                form.reset({
                    team1player1: matchData.team1[0],
                    team1player2: matchData.team1[1],
                    team2player1: matchData.team2[0],
                    team2player2: matchData.team2[1],
                    team1Score: matchData.team1Score,
                    team2Score: matchData.team2Score,
                });
            }
        } catch (error) {
            console.error('Error fetching data for edit page:', error);
            setMatch(null);
            setAllPlayers([]);
        } finally {
            setIsLoading(false);
        }
    }
    fetchData();
  }, [matchId, form]);

  const selectablePlayers = allPlayers.filter(p => p.status === 'active');
  if (match) {
    match.players.forEach(playerId => {
      if (!selectablePlayers.some(p => p.id === playerId)) {
        const retiredPlayerInMatch = allPlayers.find(p => p.id === playerId);
        if (retiredPlayerInMatch) {
          selectablePlayers.push(retiredPlayerInMatch);
        }
      }
    });
  }

  function onSubmit(values: z.infer<typeof formSchema>) {
    setFormValuesToSave(values);
    setIsConfirmOpen(true);
  }

  const handleConfirmSave = async () => {
    if (authCode !== 'Alto') {
      setAuthError('Incorrect code. Please try again.');
      return;
    }

    if (!matchId || !formValuesToSave) return;
    
    await updateMatch({
      id: matchId,
      team1: [formValuesToSave.team1player1, formValuesToSave.team1player2],
      team2: [formValuesToSave.team2player1, formValuesToSave.team2player2],
      team1Score: formValuesToSave.team1Score,
      team2Score: formValuesToSave.team2Score,
    });
    
    toast({
      title: "Match Updated!",
      description: "The match has been successfully updated.",
    });

    refreshData(); // Signal a refresh
    setIsConfirmOpen(false);
    setAuthCode('');
    setAuthError('');
    setFormValuesToSave(null);

    router.push('/history');
  }

  if (isLoading) {
    return (
      <div className="container mx-auto p-4 md:p-6">
        <Card>
            <CardHeader><Skeleton className="h-8 w-48" /></CardHeader>
            <CardContent><Skeleton className="h-64 w-full" /></CardContent>
        </Card>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="container mx-auto p-4 md:p-6 text-center">
        <Card>
            <CardHeader><CardTitle>Match Not Found</CardTitle></CardHeader>
            <CardContent><p>The match you are trying to edit could not be found.</p></CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-4 md:p-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-headline text-2xl">Edit Match</CardTitle>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              <div className="flex items-start gap-4">
                <div className="flex-1 space-y-4 rounded-lg border p-4">
                  <h3 className="font-bold text-lg text-blue-600 dark:text-blue-400">Blue Team</h3>
                  <FormField
                    control={form.control}
                    name="team1player1"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Player 1</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select Player" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {selectablePlayers.map(p => (
                              <SelectItem key={p.id} value={p.id}><PlayerOption player={p} /></SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="team1player2"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Player 2</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select Player" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {selectablePlayers.map(p => (
                              <SelectItem key={p.id} value={p.id}><PlayerOption player={p} /></SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="team1Score"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Score</FormLabel>
                        <FormControl>
                          <Input type="number" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                
                <div className="pt-10">
                    <Swords className="w-8 h-8 text-muted-foreground"/>
                </div>

                <div className="flex-1 space-y-4 rounded-lg border p-4">
                <h3 className="font-bold text-lg text-red-600 dark:text-red-400">Red Team</h3>
                  <FormField
                    control={form.control}
                    name="team2player1"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Player 1</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select Player" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {selectablePlayers.map(p => (
                              <SelectItem key={p.id} value={p.id}><PlayerOption player={p} /></SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="team2player2"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Player 2</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select Player" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {selectablePlayers.map(p => (
                              <SelectItem key={p.id} value={p.id}><PlayerOption player={p} /></SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="team2Score"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Score</FormLabel>
                        <FormControl>
                          <Input type="number" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>

              <Button type="submit" size="lg" className="w-full">Save Changes</Button>
            </form>
          </Form>
        </CardContent>
      </Card>
      
      <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enter Confirmation Code</AlertDialogTitle>
            <AlertDialogDescription>
              To save your changes, please enter the authorization code.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Input 
              id="authCode"
              type="password"
              placeholder="Authorization Code"
              value={authCode}
              onChange={(e) => setAuthCode(e.target.value)}
            />
            {authError && <p className="text-sm text-destructive">{authError}</p>}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setAuthCode('');
              setAuthError('');
            }}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmSave}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
