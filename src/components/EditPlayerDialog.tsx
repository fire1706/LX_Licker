'use client';

import { useEffect, useRef, useState } from 'react';
import { Lock, Unlock, Pencil, Trash2, Upload } from 'lucide-react';
import type { Player } from '@/types';
import PlayerAvatar from '@/components/PlayerAvatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { resizeToSquareDataUrl } from '@/lib/resizeImage';


interface Props {
  player: Player;
  onSaved: () => Promise<void> | void;
}

export default function EditPlayerDialog({ player, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [acronym, setAcronym] = useState('');
  const [nickname, setNickname] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword('');
    setFirstName(player.firstName);
    setLastName(player.lastName);
    setAcronym(player.acronym);
    setNickname(player.nickname || '');
    setImageUrl(player.imageUrl || '');
    fetch('/api/admin')
      .then(r => r.json())
      .then(d => setIsAdmin(!!d.isAdmin))
      .catch(() => setIsAdmin(false));
  }, [open, player]);

  const unlock = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setIsAdmin(true);
        setPassword('');
      } else {
        setError(data.error || 'Could not unlock');
      }
    } finally {
      setBusy(false);
    }
  };

  const lock = async () => {
    await fetch('/api/admin', { method: 'DELETE' });
    setIsAdmin(false);
  };

  const pickPicture = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      setImageUrl(await resizeToSquareDataUrl(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the picture');
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/players/${player.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          acronym: acronym.trim(),
          nickname: nickname.trim(),
          imageUrl: imageUrl.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setIsAdmin(false);
        setError('Your admin session expired. Enter the password again.');
        return;
      }
      if (!res.ok) {
        setError(data.error || 'Could not save');
        return;
      }
      await onSaved();
      setOpen(false);
    } catch {
      setError('Could not reach the server');
    } finally {
      setBusy(false);
    }
  };

  const preview = { ...player, imageUrl: imageUrl || undefined, acronym: acronym || player.acronym };
  const isUploaded = imageUrl.startsWith('data:');

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Pencil className="w-4 h-4" /> Edit Profile
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Profile</DialogTitle>
          <DialogDescription>
            {isAdmin ? 'Admin mode is unlocked on this device.' : 'Editing profiles requires the admin password.'}
          </DialogDescription>
        </DialogHeader>

        {isAdmin === null && <p className="py-4 text-sm text-muted-foreground">Checking access…</p>}

        {isAdmin === false && (
          <form
            className="space-y-3 py-2"
            onSubmit={e => {
              e.preventDefault();
              unlock();
            }}
          >
            <Label htmlFor="admin-password">Admin password</Label>
            <Input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoFocus
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={busy || !password} className="w-full gap-2">
              <Unlock className="w-4 h-4" /> {busy ? 'Checking…' : 'Unlock'}
            </Button>
          </form>
        )}

        {isAdmin && (
          <>
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-4">
                <PlayerAvatar player={preview} className="h-20 w-20" />
                <div className="flex flex-col gap-2">
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      pickPicture(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <Button type="button" variant="secondary" size="sm" className="gap-2" onClick={() => fileInput.current?.click()}>
                    <Upload className="w-4 h-4" /> Upload picture
                  </Button>
                  {imageUrl && (
                    <Button type="button" variant="ghost" size="sm" className="gap-2" onClick={() => setImageUrl('')}>
                      <Trash2 className="w-4 h-4" /> Remove picture
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="imageUrl">…or picture link</Label>
                <Input
                  id="imageUrl"
                  placeholder="https://example.com/photo.jpg"
                  value={isUploaded ? '' : imageUrl}
                  disabled={isUploaded}
                  onChange={e => setImageUrl(e.target.value)}
                />
                {isUploaded && <p className="text-xs text-muted-foreground">Using the uploaded picture.</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First name</Label>
                  <Input id="firstName" value={firstName} onChange={e => setFirstName(e.target.value)} maxLength={50} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last name</Label>
                  <Input id="lastName" value={lastName} onChange={e => setLastName(e.target.value)} maxLength={50} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="acronym">Acronym</Label>
                  <Input id="acronym" value={acronym} onChange={e => setAcronym(e.target.value.toUpperCase())} maxLength={5} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="nickname">Nickname</Label>
                  <Input id="nickname" placeholder="e.g. The Machine" value={nickname} onChange={e => setNickname(e.target.value)} maxLength={50} />
                </div>
              </div>

              {error && <p className="text-sm text-destructive">{error}</p>}
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button type="button" variant="ghost" size="sm" className="gap-2" onClick={lock}>
                <Lock className="w-4 h-4" /> Lock admin
              </Button>
              <Button type="button" disabled={busy || !firstName.trim() || !lastName.trim() || !acronym.trim()} onClick={save}>
                {busy ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
