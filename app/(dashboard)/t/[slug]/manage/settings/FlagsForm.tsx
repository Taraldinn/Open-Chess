'use client';

import { useState } from 'react';
import { Loader2Icon, SaveIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { updateFeatureFlagsAction } from '@/lib/actions/configuration';
import { notify } from '@/lib/notify';

export interface FlagOption {
  key: 'publicDraws' | 'publicResults' | 'publicStandings' | 'publicParticipants' | 'publicPlayerStandings' | 'autoRoundEmails';
  label: string;
  help: string;
  value: boolean;
}

export function FlagsForm({ tournamentId, options }: { tournamentId: string; options: FlagOption[] }) {
  const [values, setValues] = useState(() => Object.fromEntries(options.map((o) => [o.key, o.value])));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await updateFeatureFlagsAction(tournamentId, values);
      notify({ title: 'Configuration saved', color: 'green' });
    } catch (err: any) {
      notify({ title: 'Not saved', message: err.message, color: 'red' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {options.map((o) => (
        <label key={o.key} className="flex items-center justify-between gap-4 rounded-lg border p-4 text-sm">
          <span>
            <span className="block font-medium">{o.label}</span>
            <span className="block text-xs text-muted-foreground">{o.help}</span>
          </span>
          <Switch checked={values[o.key]} onCheckedChange={(v) => setValues((p) => ({ ...p, [o.key]: v }))} />
        </label>
      ))}
      <Button className="self-end" onClick={save} disabled={saving}>
        {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
        Save configuration
      </Button>
    </div>
  );
}
