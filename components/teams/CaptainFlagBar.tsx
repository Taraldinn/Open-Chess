'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { TeamFlagPicker } from '@/components/teams/TeamFlagPicker';
import { setTeamFlagByCaptainAction } from '@/lib/actions/teams';
import { notify } from '@/lib/notify';

interface CaptainFlagBarProps {
  token: string;
  initialFlag: string | null;
}

export function CaptainFlagBar({ token, initialFlag }: CaptainFlagBarProps) {
  const router = useRouter();
  const [flag, setFlag] = useState<string | null>(initialFlag);
  const [saving, setSaving] = useState(false);

  const handleFlagChange = async (nextFlag: string | null) => {
    const prev = flag;
    setFlag(nextFlag);
    setSaving(true);
    try {
      const res = await setTeamFlagByCaptainAction(token, nextFlag);
      if (!res?.success) {
        throw new Error(res?.error || 'Could not update team flag.');
      }
      notify({
        title: nextFlag ? `Team flag set to ${nextFlag}` : 'Team flag cleared',
        color: 'green',
      });
      router.refresh();
    } catch (err: any) {
      setFlag(prev);
      notify({ title: 'Could not update flag', message: err.message, color: 'red' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <TeamFlagPicker
        value={flag}
        onChange={handleFlagChange}
        disabled={saving}
        label={flag ? 'Change flag' : 'Select flag'}
      />
    </div>
  );
}
