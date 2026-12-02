

'use client';

import { useState, useEffect } from 'react';
import { useForm, useFieldArray, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Player, TournamentTeam } from '@/types';
import { Loader2, Shuffle, Shield, Users, Scale } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useData } from '@/context/DataContext';
import { PlayerOption } from '@/components/PlayerAvatar';

function TeamPlayerLine({ player, showElo = false }: { player?: Player; showElo?: boolean }) {
  if (!player) return <p className="text-muted-foreground">Unknown player</p>;
  return (
    <PlayerOption player={player} className="flex py-0.5" avatarClassName="h-7 w-7">
      {player.firstName} {player.lastName}
      {showElo && <span className="text-muted-foreground"> ({player.elo.toFixed(0)} ELO)</span>}
    </PlayerOption>
  );
}

const teamSchema = z.object({
      id: z.string(),
      name: z.string().min(1, "Team name is required."),
      player1: z.string().min(1, "Player 1 is required."),
      player2: z.string().min(1, "Player 2 is required."),
      elo: z.number().optional(),
  }).refine(data => data.player1 !== data.player2, {
      message: "Players must be unique.",
      path: ['player2']
  });

const formSchema = z.object({
  name: z.string().min(3, 'Tournament name must be at least 3 characters.'),
  type: z.enum(['league', 'cup', 'double_elimination'], { required_error: 'You must select a tournament type.' }),
  bracketReset: z.boolean().optional(),
  players: z.array(z.string()).refine(value => value.length >= 2, {
    message: 'You must select at least 2 players.',
  }),
  teams: z.array(teamSchema).refine(
      (teams) => {
          const allPlayerIds = teams.flatMap(team => [team.player1, team.player2]);
          return new Set(allPlayerIds).size === allPlayerIds.length;
      },
      {
          message: "Each player can only be on one team.",
      }
  ),
});

type FormValues = z.infer<typeof formSchema>;

const teamNames = [
  // Sporty/Intense
  'Vipers', 'Cobras', 'Eagles', 'Titans', 'Warriors', 'Sharks', 'Dragons', 'Wolverines',
  'Apex Predators', 'Stallions', 'Phantoms', 'Blitz', 'Velocity', 'Guardians', 'Raptors',
  
  // Edgy/Dark
  'Shadow Strikers', 'Void Vultures', 'Crimson Crushers', 'Nightmare FC', 'The Reapers', 
  'Black Mambas', 'Chaos Crew', 'Abyss Watchers', 'Eclipse', 'Goliath', 'Ronin',
  
  // Funny/Punny
  'Goal Diggers', 'The Kicker-bockers', 'Unreal Madrid', 'Foosball Wizards', 'Table Tantrums',
  'Ctrl+Alt+Defeat', 'The Spin Doctors', 'No Lookers', 'Fantastic Foos', 'NutmegNINJAS',
  
  // Lighter/Playful
  'The Dribblers', 'Happy Feet', 'The Goal Getters', 'Super Strikers', 'The Comets', 
  'Galaxy Strikers', 'The Fireflies', 'Sunshine Kickers', 'Dream Team', 'Victory Voyagers'
];

function shuffleArray<T>(array: T[]): T[] {
  const newArray = [...array];
  for (let i = newArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
  }
  return newArray;
}

export default function NewTournamentPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { refreshData } = useData();
  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [isPlayersLoading, setIsPlayersLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [step, setStep] = useState(1);
  const [teamFormation, setTeamFormation] = useState<'random' | 'manual' | 'balanced'>('random');
  
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      type: 'league',
      bracketReset: true,
      players: [],
      teams: [],
    },
  });
  
  const { fields, replace } = useFieldArray({
      control: form.control,
      name: 'teams'
  });

  useEffect(() => {
    async function fetchPlayers() {
      setIsPlayersLoading(true);
      try {
        const res = await fetch('/api/stats/dashboard?period=all');
        if (!res.ok) throw new Error('Failed to fetch players');
        const data = await res.json();
        setAllPlayers(data.filter((p: Player) => p.status === 'active'));
      } catch (error) {
        console.error("Failed to fetch players:", error);
        setAllPlayers([]);
      } finally {
        setIsPlayersLoading(false);
      }
    }
    fetchPlayers();
  }, []);

  const selectedPlayerIds = useWatch({ control: form.control, name: 'players' });
  const selectedPlayers = allPlayers.filter(p => selectedPlayerIds.includes(p.id));
  const tournamentType = useWatch({ control: form.control, name: 'type' });
  
  const playerSelectionSchema = z.array(z.string()).refine(value => {
      if (tournamentType === 'cup') {
          return value.length >= 3;
      }
      return value.length >= 4 && value.length % 2 === 0
  }, {
      message: tournamentType === 'cup' 
        ? "You must select at least 3 players for a cup." 
        : "You must select an even number of players (at least 4) for a league.",
  });


  const teamPlayerValues = useWatch({ control: form.control, name: 'teams' });
  const allTeamPlayerIds = teamPlayerValues.flatMap(t => [t.player1, t.player2].filter(Boolean));


  const generateTeams = (players: Player[], formation: 'random' | 'balanced'): TournamentTeam[] => {
    const newTeams: TournamentTeam[] = [];
    const shuffledNames = shuffleArray(teamNames);
    let playersToPair: Player[];

    if (formation === 'balanced') {
        playersToPair = [...players].sort((a, b) => (b.elo || 0) - (a.elo || 0));
        const numTeams = Math.floor(playersToPair.length / 2);
        for (let i = 0; i < numTeams; i++) {
            const player1 = playersToPair[i];
            const player2 = playersToPair[playersToPair.length - 1 - i];
            if (player1 && player2) {
              newTeams.push({
                  id: `team-${i + 1}`,
                  name: shuffledNames[i] || `Team ${i + 1}`,
                  player1: player1.id,
                  player2: player2.id,
              });
            }
        }
    } else { // random
        playersToPair = shuffleArray([...players]);
        const numTeams = Math.floor(playersToPair.length / 2);
        for (let i = 0; i < numTeams; i++) {
            const player1 = playersToPair[i * 2];
            const player2 = playersToPair[i * 2 + 1];
             if (player1 && player2) {
                newTeams.push({
                    id: `team-${i + 1}`,
                    name: shuffledNames[i] || `Team ${i + 1}`,
                    player1: player1.id,
                    player2: player2.id,
                });
            }
        }
    }
    return newTeams;
}

  const handleNextStep = async () => {
    const playersValid = await form.trigger('players');
    const nameAndTypeValid = await form.trigger(['name', 'type']);
    if (tournamentType === 'double_elimination' && selectedPlayers.length < 4) {
      form.setError('players', { message: 'Select at least 4 players (2 teams) for double elimination.' });
      return;
    }
    
    if (playersValid && nameAndTypeValid) {
      if (teamFormation === 'random') {
        replace(generateTeams(selectedPlayers, 'random'));
      } else if (teamFormation === 'balanced') {
        replace(generateTeams(selectedPlayers, 'balanced'));
      } else { // manual
          const numTeams = Math.floor(selectedPlayers.length / 2);
          const emptyTeams = Array.from({length: numTeams}, (_, i) => ({
              id: `team-${i + 1}`,
              name: `Team ${i + 1}`,
              player1: '',
              player2: '',
          }));
          replace(emptyTeams);
      }
      setStep(2);
    }
  };

  const handleReshuffle = () => {
     replace(generateTeams(selectedPlayers, 'random'));
  }
  
  useEffect(() => {
    if (step === 2) {
        const numTeams = Math.floor(selectedPlayers.length / 2);
        if (numTeams === fields.length) return; // Avoid re-generating if length is correct

        if (teamFormation === 'random') {
            replace(generateTeams(selectedPlayers, 'random'));
        } else if (teamFormation === 'balanced') {
             replace(generateTeams(selectedPlayers, 'balanced'));
        } else { // manual
            const emptyTeams = Array.from({length: numTeams}, (_, i) => ({
                id: `team-${i + 1}`,
                name: `Team ${i + 1}`,
                player1: '',
                player2: '',
            }));
            replace(emptyTeams);
        }
    }
  }, [teamFormation, step, selectedPlayers.length]);


  const getPlayer = (id: string) => allPlayers.find(p => p.id === id);

  async function onSubmit(values: FormValues) {
    setIsSubmitting(true);
    try {
        const res = await fetch('/api/tournaments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(values),
        });

        if (!res.ok) {
            const errorData = await res.json();
            throw new Error(errorData.error || 'Failed to create tournament.');
        }

        toast({
            title: "Tournament Created!",
            description: `The "${values.name}" tournament has been set up.`,
        });
        refreshData();
        router.push('/tournaments');

    } catch (error) {
        console.error("Submission error:", error);
        const message = error instanceof Error ? error.message : 'An unknown error occurred.';
        toast({
            variant: "destructive",
            title: "Creation Failed",
            description: message,
        });
    } finally {
        setIsSubmitting(false);
    }
  }

  return (
    <div className="container mx-auto p-4 md:p-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-headline text-2xl">Create New Tournament</CardTitle>
          <CardDescription>Set up your league, cup or double elimination and get ready to play.</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              
              {step === 1 && (
                <div className="space-y-6">
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Tournament Name</FormLabel>
                        <FormControl>
                          <Input placeholder="e.g. Q3 Kicker Championship" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="type"
                    render={({ field }) => (
                      <FormItem className="space-y-3">
                        <FormLabel>Tournament Type</FormLabel>
                        <FormControl>
                          <RadioGroup
                            onValueChange={(value) => {
                                field.onChange(value);
                                form.trigger('players'); // Re-validate player count on type change
                            }}
                            defaultValue={field.value}
                            className="flex flex-col space-y-1"
                          >
                            <FormItem className="flex items-center space-x-3 space-y-0 min-h-11">
                              <FormControl>
                                <RadioGroupItem value="league" />
                              </FormControl>
                              <FormLabel className="font-normal py-2 cursor-pointer">
                                League (Round Robin) - Every team plays each other twice.
                              </FormLabel>
                            </FormItem>
                            <FormItem className="flex items-center space-x-3 space-y-0 min-h-11">
                              <FormControl>
                                <RadioGroupItem value="cup" />
                              </FormControl>
                              <FormLabel className="font-normal py-2 cursor-pointer">
                                Cup (Knockout) - Two legs per round, single final match.
                              </FormLabel>
                            </FormItem>
                            <FormItem className="flex items-center space-x-3 space-y-0 min-h-11">
                              <FormControl>
                                <RadioGroupItem value="double_elimination" />
                              </FormControl>
                              <FormLabel className="font-normal py-2 cursor-pointer">
                                Double Elimination - Single matches; a team is out after its second loss (winners &amp; losers bracket, grand final).
                              </FormLabel>
                            </FormItem>
                          </RadioGroup>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {tournamentType === 'double_elimination' && (
                    <FormField
                      control={form.control}
                      name="bracketReset"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3">
                          <div className="space-y-0.5">
                            <FormLabel>Bracket reset</FormLabel>
                            <FormDescription>
                              If the losers-bracket team wins the grand final, play one more deciding match.
                            </FormDescription>
                          </div>
                          <FormControl>
                            <Switch checked={field.value ?? true} onCheckedChange={field.onChange} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  )}

                  <FormField
                    control={form.control}
                    name="players"
                    render={() => (
                      <FormItem>
                        <div className="mb-4">
                            <FormLabel className="text-base">Select Players</FormLabel>
                            <FormDescription>
                                {tournamentType === 'cup' ? "Select at least 3 players." : tournamentType === 'double_elimination' ? "Select at least 4 players (an odd player out sits out)." : "Select an even number of players (at least 4)."}
                            </FormDescription>
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 max-h-96 overflow-y-auto p-2 border rounded-md">
                        {isPlayersLoading ? <Loader2 className="animate-spin" /> : allPlayers.map((item) => (
                            <FormField
                            key={item.id}
                            control={form.control}
                            name="players"
                            render={({ field }) => {
                                return (
                                <FormItem
                                    key={item.id}
                                    className="flex flex-row items-center space-x-3 space-y-0 rounded-md px-2 min-h-11 hover:bg-muted/50"
                                >
                                    <FormControl>
                                    <Checkbox
                                        checked={field.value?.includes(item.id)}
                                        onCheckedChange={(checked) => {
                                            const newPlayers = checked
                                                ? [...field.value, item.id]
                                                : field.value?.filter((value) => value !== item.id);
                                            field.onChange(newPlayers);
                                            form.setValue('players', newPlayers, { shouldValidate: true });
                                        }}
                                    />
                                    </FormControl>
                                    <FormLabel className="font-normal flex-1 cursor-pointer py-2">
                                        <PlayerOption player={item} avatarClassName="h-8 w-8" />
                                    </FormLabel>
                                </FormItem>
                                )
                            }}
                            />
                        ))}
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <Button type="button" onClick={handleNextStep} className="w-full">
                    Next: Create Teams
                  </Button>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-6">
                    <h3 className="text-lg font-semibold">Team Setup</h3>
                     <RadioGroup
                        defaultValue="random"
                        value={teamFormation}
                        onValueChange={(value: 'random' | 'manual' | 'balanced') => setTeamFormation(value)}
                        className="flex gap-4"
                     >
                        <FormItem className="flex items-center space-x-2 space-y-0 min-h-11">
                           <RadioGroupItem value="random" id="random" />
                           <FormLabel htmlFor="random" className="py-3 cursor-pointer">Random</FormLabel>
                        </FormItem>
                         <FormItem className="flex items-center space-x-2 space-y-0 min-h-11">
                           <RadioGroupItem value="balanced" id="balanced" />
                           <FormLabel htmlFor="balanced" className="py-3 cursor-pointer">Balanced (ELO)</FormLabel>
                        </FormItem>
                        <FormItem className="flex items-center space-x-2 space-y-0 min-h-11">
                           <RadioGroupItem value="manual" id="manual" />
                           <FormLabel htmlFor="manual" className="py-3 cursor-pointer">Manual</FormLabel>
                        </FormItem>
                    </RadioGroup>

                    {teamFormation === 'random' && (
                        <>
                            <Alert>
                                <Shuffle className="h-4 w-4" />
                                <AlertTitle>Random Teams</AlertTitle>
                                <AlertDescription>
                                    Teams have been randomly generated. You can reshuffle if you like.
                                </AlertDescription>
                            </Alert>
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {fields.map((team, index) => (
                                    <Card key={team.id}>
                                        <CardHeader className="pb-2 flex-row justify-between items-center">
                                            <CardTitle className="text-base">{team.name}</CardTitle>
                                        </CardHeader>
                                        <CardContent>
                                            {teamPlayerValues[index] ? (
                                                <>
                                                    <TeamPlayerLine player={getPlayer(teamPlayerValues[index].player1)} />
                                                    <TeamPlayerLine player={getPlayer(teamPlayerValues[index].player2)} />
                                                </>
                                            ) : (
                                                <p>Loading...</p>
                                            )}
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                            <Button type="button" variant="outline" onClick={handleReshuffle} className="w-full">
                                <Shuffle className="mr-2" /> Reshuffle Teams
                            </Button>
                        </>
                    )}

                    {teamFormation === 'balanced' && (
                        <>
                            <Alert>
                                <Scale className="h-4 w-4" />
                                <AlertTitle>Balanced Teams</AlertTitle>
                                <AlertDescription>
                                    Teams have been generated by pairing the highest ELO players with the lowest ELO players to create balanced matchups.
                                </AlertDescription>
                            </Alert>
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {fields.map((team, index) => (
                                    <Card key={team.id}>
                                        <CardHeader className="pb-2 flex-row justify-between items-center">
                                            <CardTitle className="text-base">{team.name}</CardTitle>
                                        </CardHeader>
                                        <CardContent>
                                            {teamPlayerValues[index] ? (
                                                <div className="space-y-1">
                                                    <TeamPlayerLine player={getPlayer(teamPlayerValues[index].player1)} showElo />
                                                    <TeamPlayerLine player={getPlayer(teamPlayerValues[index].player2)} showElo />
                                                </div>
                                            ) : (
                                                <p>Loading...</p>
                                            )}
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        </>
                    )}
                    
                    {teamFormation === 'manual' && (
                        <>
                         <Alert>
                            <Users className="h-4 w-4" />
                            <AlertTitle>Manual Team Selection</AlertTitle>
                            <AlertDescription>
                                Construct the teams for the tournament yourself.
                            </AlertDescription>
                        </Alert>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                           {fields.map((field, index) => (
                               <Card key={field.id}>
                                   <CardHeader>
                                       <FormField
                                            control={form.control}
                                            name={`teams.${index}.name`}
                                            render={({ field }) => (
                                                <FormItem>
                                                <FormControl>
                                                    <Input {...field} className="text-lg font-semibold"/>
                                                </FormControl>
                                                <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                   </CardHeader>
                                   <CardContent className="space-y-2">
                                       <FormField
                                            control={form.control}
                                            name={`teams.${index}.player1`}
                                            render={({ field }) => (
                                                <FormItem>
                                                    <Select onValueChange={field.onChange} value={field.value}>
                                                        <FormControl><SelectTrigger><SelectValue placeholder="Select Player 1" /></SelectTrigger></FormControl>
                                                        <SelectContent>
                                                            {selectedPlayers.map(p => (
                                                                <SelectItem key={p.id} value={p.id} disabled={allTeamPlayerIds.includes(p.id) && field.value !== p.id}>
                                                                    <PlayerOption player={p} />
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </FormItem>
                                            )}
                                        />
                                        <FormField
                                            control={form.control}
                                            name={`teams.${index}.player2`}
                                            render={({ field }) => (
                                                <FormItem>
                                                    <Select onValueChange={field.onChange} value={field.value}>
                                                        <FormControl><SelectTrigger><SelectValue placeholder="Select Player 2" /></SelectTrigger></FormControl>
                                                        <SelectContent>
                                                            {selectedPlayers.map(p => (
                                                                <SelectItem key={p.id} value={p.id} disabled={allTeamPlayerIds.includes(p.id) && field.value !== p.id}>
                                                                    <PlayerOption player={p} />
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                   </CardContent>
                               </Card>
                           ))}
                        </div>
                        </>
                    )}
                    
                  <div className="flex gap-4 pt-4">
                    <Button type="button" variant="outline" onClick={() => setStep(1)} className="w-full" disabled={isSubmitting}>
                      Back
                    </Button>
                    <Button type="submit" className="w-full" disabled={isSubmitting}>
                      {isSubmitting ? <Loader2 className="animate-spin" /> : "Create Tournament"}
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
