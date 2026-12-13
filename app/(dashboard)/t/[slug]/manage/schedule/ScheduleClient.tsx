'use client';

import { useState } from 'react';
import { Loader2Icon, PlusIcon, SaveIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { updateScheduleAction } from '@/lib/actions/configuration';
import { notify } from '@/lib/notify';

interface Event {
  id: string;
  date: string;
  time: string;
  title: string;
}

const byStart = (a: Event, b: Event) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

export function ScheduleClient({ tournamentId, initial }: { tournamentId: string; initial: Event[] }) {
  const [events, setEvents] = useState<Event[]>(initial);
  const [newDay, setNewDay] = useState('');
  const [saving, setSaving] = useState(false);
  const days = Array.from(new Set(events.map((e) => e.date))).sort();

  const add = (date: string) =>
    setEvents((prev) => [...prev, { id: crypto.randomUUID(), date, time: '09:00', title: '' }]);
  const patch = (id: string, change: Partial<Event>) =>
    setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, ...change } : e)));

  const save = async () => {
    setSaving(true);
    try {
      await updateScheduleAction(tournamentId, events);
      setEvents((prev) => [...prev].sort(byStart));
      notify({ title: 'Schedule saved', color: 'green' });
    } catch (err: any) {
      notify({ title: 'Not saved', message: err.message, color: 'red' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-bold tracking-tight">Schedule</h2>
        <p className="text-sm text-muted-foreground">
          Events are grouped by day and ordered by start time when saved. They show on the public page.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
        <Input
          type="date"
          aria-label="New schedule day"
          value={newDay}
          onChange={(e) => setNewDay(e.target.value)}
          className="w-44"
        />
        <Button
          variant="outline"
          disabled={!newDay}
          onClick={() => {
            add(newDay);
            setNewDay('');
          }}
        >
          <PlusIcon /> Add day
        </Button>
        <span className="ml-auto text-sm text-muted-foreground">{events.length} events</span>
      </div>

      {days.length === 0 && (
        <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          No schedule events yet. Choose a date above to start.
        </p>
      )}

      {days.map((day) => (
        <section key={day} className="rounded-lg border">
          <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2">
            <h3 className="font-semibold tabular-nums">{day}</h3>
            <Button variant="ghost" size="sm" onClick={() => add(day)}>
              <PlusIcon /> Add event
            </Button>
          </div>
          <ul className="divide-y">
            {events
              .filter((e) => e.date === day)
              .map((e) => (
                <li key={e.id} className="flex items-center gap-2 p-2">
                  <Input
                    type="time"
                    aria-label="Start time"
                    value={e.time}
                    onChange={(ev) => patch(e.id, { time: ev.target.value })}
                    className="w-32"
                  />
                  <Input
                    aria-label="Event title"
                    placeholder="e.g. Round 1"
                    value={e.title}
                    onChange={(ev) => patch(e.id, { title: ev.target.value })}
                  />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${e.title || 'event'}`}
                    onClick={() => setEvents((prev) => prev.filter((x) => x.id !== e.id))}
                  >
                    <Trash2Icon />
                  </Button>
                </li>
              ))}
          </ul>
        </section>
      ))}

      <Button className="self-end" onClick={save} disabled={saving}>
        {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
        Save schedule
      </Button>
    </div>
  );
}
