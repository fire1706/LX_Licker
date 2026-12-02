
'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useRouter } from 'next/navigation';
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
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import PlayerAvatar from '@/components/PlayerAvatar';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Users, UserX, UserCheck, Trophy, BarChart2, Star, Shield, ChevronsUp, Gamepad2, Loader2, Camera, Upload, Trash2 } from 'lucide-react';
import { resizeToSquareDataUrl } from '@/lib/resizeImage';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
import { Player } from '@/types';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';


const formSchema = z.object({
  firstName: z.string().min(1, 'First name is required.'),
  lastName: z.string().min(1, 'Last name is required.'),
  acronym: z.string().min(2, 'Acronym must be 2-3 chars.').max(3, 'Acronym must be 2-3 chars.'),
});

/** Take a photo (phone camera) or upload one; cropped to a square and resized like in Edit Profile. */
const PhotoPicker = ({
  imageUrl,
  onChange,
  preview,
}: {
  imageUrl: string;
  onChange: (url: string) => void;
  preview: { id: string; firstName: string; lastName: string; acronym: string; imageUrl?: string };
}) => {
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [isTouch, setIsTouch] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setIsTouch(typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches);
  }, []);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      onChange(await resizeToSquareDataUrl(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the picture');
    } finally {
      setBusy(false);
    }
  };

  const onInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    pick(e.target.files?.[0]);
    e.target.value = '';
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium leading-none">Photo <span className="font-normal text-muted-foreground">(optional)</span></p>
      <div className="flex items-center gap-4">
        <PlayerAvatar player={preview} className="h-20 w-20 shrink-0" />
        <div className="flex flex-col gap-2 min-w-0">
          <input ref={cameraInput} type="file" accept="image/*" capture="user" className="hidden" onChange={onInput} />
          <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={onInput} />
          <div className="flex flex-wrap gap-2">
            {isTouch && (
              <Button type="button" variant="secondary" disabled={busy} onClick={() => cameraInput.current?.click()}>
                <Camera /> Take photo
              </Button>
            )}
            <Button type="button" variant={isTouch ? 'outline' : 'secondary'} disabled={busy} onClick={() => fileInput.current?.click()}>
              {busy ? <Loader2 className="animate-spin" /> : <Upload />} Upload
            </Button>
            {imageUrl && (
              <Button type="button" variant="ghost" onClick={() => onChange('')}>
                <Trash2 /> Remove
              </Button>
            )}
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      </div>
    </div>
  );
};

const PlayerListCard = ({ 
  players, 
  action,
  isLoading,
}: { 
  players: Player[], 
  action: (player: Player) => void,
  isLoading: boolean,
}) => (
    <Card>
      <CardHeader>
        <CardTitle className="font-headline text-2xl flex items-center">
          <Users className="mr-3" /> Active Players
        </CardTitle>
        <CardDescription>Players currently on the roster.</CardDescription>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-96">
          {isLoading ? (
            <div className="flex justify-center items-center h-full">
                <Loader2 className="w-8 h-8 animate-spin" />
            </div>
          ) : players.length > 0 ? (
            <div className="space-y-4">
              {players.map(player => (
                <div key={player.id} className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <PlayerAvatar player={player} />
                    <div>
                      <p className="font-semibold">{player.firstName} {player.lastName}</p>
                      <p className="text-sm text-muted-foreground">{player.wins} Wins / {player.losses} Losses</p>
                    </div>
                  </div>
                  <TooltipProvider>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="ghost" size="icon" onClick={() => action(player)}>
                                <UserX className="w-5 h-5" />
                                <span className="sr-only">Retire Player</span>
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                            <p>Retire Player</p>
                        </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-center pt-10">No active players.</p>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
);

const PantheonCard = ({ player, onReinstate }: { player: Player, onReinstate: (player: Player) => void }) => {
    const totalGames = player.wins + player.losses;
    return (
        <Card className="flex flex-col bg-gradient-to-br from-card to-muted/20 hover:shadow-lg transition-shadow">
            <CardHeader className="text-center">
                <PlayerAvatar player={player} className="h-20 w-20 mx-auto mb-2" />
                <CardTitle>{player.firstName} {player.lastName}</CardTitle>
                <CardDescription>Retired Legend</CardDescription>
            </CardHeader>
            <CardContent className="flex-grow space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="flex items-center gap-2">
                        <Star className="w-4 h-4 text-primary" />
                        <span>ELO: <strong>{player.elo.toFixed(0)}</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                        <ChevronsUp className="w-4 h-4 text-green-600 dark:text-green-400" />
                        <span>Peak ELO: <strong>{player.highestElo.toFixed(0)}</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                        <BarChart2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>{player.wins}W / {player.losses}L</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <Gamepad2 className="w-4 h-4 text-muted-foreground" />
                        <span>{totalGames} Games</span>
                    </div>
                     <div className="flex items-center gap-2 col-span-2">
                        <Trophy className="w-4 h-4 text-yellow-600 dark:text-yellow-400" />
                        <span>{player.achievements.length} Achievements</span>
                    </div>
                </div>
            </CardContent>
            <div className="p-6 pt-0">
                <Button variant="outline" className="w-full" onClick={() => onReinstate(player)}>
                    <UserCheck className="mr-2" /> Reinstate Player
                </Button>
            </div>
        </Card>
    );
};


export default function NewPlayerPage() {
  const { addPlayer, updatePlayerStatus, refreshData, dataVersion } = useData();
  const { toast } = useToast();

  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [playerToUpdate, setPlayerToUpdate] = useState<Player | null>(null);
  const [targetStatus, setTargetStatus] = useState<'active' | 'retired' | null>(null);
  const [authCode, setAuthCode] = useState('');
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    async function fetchPlayers() {
        setIsLoading(true);
        try {
            const res = await fetch('/api/stats/dashboard?period=all');
            if (!res.ok) throw new Error('Failed to fetch players');
            const data = await res.json();
            setAllPlayers(data);
        } catch (error) {
            console.error("Failed to load players:", error);
            setAllPlayers([]);
        } finally {
            setIsLoading(false);
        }
    }
    fetchPlayers();
  }, [dataVersion]);

  const [imageUrl, setImageUrl] = useState('');

  const activePlayers = allPlayers.filter(p => p.status === 'active');
  const retiredPlayers = allPlayers.filter(p => p.status === 'retired');

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      acronym: '',
    },
  });

  const [firstNameValue, lastNameValue, acronymValue] = form.watch(['firstName', 'lastName', 'acronym']);
  const photoPreview = {
    id: `${firstNameValue}-${lastNameValue}` || 'new-player',
    firstName: firstNameValue,
    lastName: lastNameValue,
    acronym: acronymValue || `${firstNameValue?.[0] ?? ''}${lastNameValue?.[0] ?? ''}`,
    imageUrl: imageUrl || undefined,
  };

  async function onSubmit(values: z.infer<typeof formSchema>) {
    const error = await addPlayer(imageUrl ? { ...values, imageUrl } : values);
    if (error) {
      toast({ variant: 'destructive', title: 'Could not add player', description: error });
      return;
    }
    toast({
      title: "Player Added!",
      description: `${values.firstName} ${values.lastName} has been added to the roster.`,
    });
    refreshData();
    form.reset();
    setImageUrl('');
  }

  const handleStatusUpdate = (player: Player, status: 'active' | 'retired') => {
    setPlayerToUpdate(player);
    setTargetStatus(status);
    setIsConfirmOpen(true);
  }

  const handleConfirmAction = async () => {
    if (authCode !== 'Alto') {
      setAuthError('Incorrect code. Please try again.');
      return;
    }

    if (playerToUpdate && targetStatus) {
      await updatePlayerStatus(playerToUpdate.id, targetStatus);
      toast({
        title: `Player ${targetStatus === 'retired' ? 'Retired' : 'Reinstated'}`,
        description: `${playerToUpdate.firstName} ${playerToUpdate.lastName} has been ${targetStatus}.`,
      });
      refreshData();
    }
    
    // Reset and close
    setIsConfirmOpen(false);
    setAuthCode('');
    setAuthError('');
    setPlayerToUpdate(null);
    setTargetStatus(null);
  }
  
  const resetDialog = () => {
    setIsConfirmOpen(false);
    setAuthCode('');
    setAuthError('');
  }

  return (
    <div className="container mx-auto p-4 md:p-6">
      <Tabs defaultValue="active">
        <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="active">Active Roster</TabsTrigger>
            <TabsTrigger value="pantheon">Pantheon</TabsTrigger>
        </TabsList>
        <TabsContent value="active" className="mt-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <Card>
                <CardHeader>
                  <CardTitle className="font-headline text-2xl">Add New Player</CardTitle>
                </CardHeader>
                <CardContent>
                  <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                      <FormField
                        control={form.control}
                        name="firstName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>First Name</FormLabel>
                            <FormControl>
                              <Input placeholder="e.g. John" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="lastName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Last Name</FormLabel>
                            <FormControl>
                              <Input placeholder="e.g. Doe" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="acronym"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Acronym</FormLabel>
                            <FormControl>
                              <Input placeholder="e.g. JD" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <PhotoPicker imageUrl={imageUrl} onChange={setImageUrl} preview={photoPreview} />
                      <Button type="submit" size="lg" className="w-full" disabled={form.formState.isSubmitting}>Add Player</Button>
                    </form>
                  </Form>
                </CardContent>
              </Card>

              <PlayerListCard 
                players={activePlayers}
                action={(player) => handleStatusUpdate(player, 'retired')}
                isLoading={isLoading}
              />
            </div>
        </TabsContent>
        <TabsContent value="pantheon" className="mt-6">
            <Card>
                <CardHeader>
                    <CardTitle className="font-headline text-2xl flex items-center">
                       <Shield className="mr-3"/> Pantheon of Legends
                    </CardTitle>
                    <CardDescription>Retired players who have left their mark on the game.</CardDescription>
                </CardHeader>
                <CardContent>
                    {isLoading ? (
                         <div className="flex justify-center items-center py-16">
                            <Loader2 className="w-8 h-8 animate-spin" />
                        </div>
                    ) : retiredPlayers.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {retiredPlayers.map(player => (
                                <PantheonCard key={player.id} player={player} onReinstate={(p) => handleStatusUpdate(p, 'active')} />
                            ))}
                        </div>
                    ) : (
                        <div className="text-center py-16">
                            <p className="text-muted-foreground">No players have been retired yet.</p>
                        </div>
                    )}
                </CardContent>
            </Card>
        </TabsContent>
      </Tabs>

      <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action will {targetStatus === 'retired' ? 'retire' : 'reinstate'} {playerToUpdate?.firstName}. Please enter the authorization code to proceed.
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
            <AlertDialogCancel onClick={resetDialog}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmAction}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
