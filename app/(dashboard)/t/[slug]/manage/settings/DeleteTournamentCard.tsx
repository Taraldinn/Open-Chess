'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2Icon, Trash2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { deleteTournamentAction } from '@/lib/actions/tournaments';
import { notify } from '@/lib/notify';

export function DeleteTournamentCard({
  tournamentId,
  tournamentName,
}: {
  tournamentId: string;
  tournamentName: string;
}) {
  const router = useRouter();
  const [confirmName, setConfirmName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const matches = confirmName.trim() === tournamentName;

  const handleDelete = async () => {
    if (!matches) return;
    setDeleting(true);
    try {
      await deleteTournamentAction(tournamentId, confirmName);
      notify({
        title: 'Tournament deleted',
        message: `"${tournamentName}" and all of its data were removed.`,
        color: 'green',
      });
      router.push('/dashboard');
      router.refresh();
    } catch (err: unknown) {
      notify({
        title: 'Failed to delete tournament',
        message: err instanceof Error ? err.message : 'An unexpected error occurred.',
        color: 'red',
      });
      setDeleting(false);
    }
  };

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-destructive">
          <Trash2Icon className="size-4" />
          Danger zone
        </CardTitle>
        <CardDescription>
          Permanently delete this tournament with all players, rounds, games and notices. This
          cannot be undone. Only the owner can do this.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Label htmlFor="delete-confirm-name">
          Type <span className="font-semibold">{tournamentName}</span> to confirm
        </Label>
        <Input
          id="delete-confirm-name"
          value={confirmName}
          onChange={(e) => setConfirmName(e.target.value)}
          autoComplete="off"
        />
        <div>
          <Button type="button" variant="destructive" disabled={!matches || deleting} onClick={handleDelete}>
            {deleting ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
            {deleting ? 'Deleting...' : 'Delete tournament'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
