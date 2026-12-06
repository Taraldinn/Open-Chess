'use client';

import { useState } from 'react';
import { FlagIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export const TEAM_FLAG_OPTIONS = [
  '🇧🇩', '🇮🇳', '🇵🇰', '🇺🇸', '🇬🇧', '🇩🇪', '🇫🇷', '🇪🇸',
  '🇮🇹', '🇳🇴', '🇸🇪', '🇵🇱', '🇺🇦', '🇨🇳', '🇯🇵', '🇰🇷',
  '🇧🇷', '🇦🇷', '🇨🇦', '🇦🇺', '🇳🇱', '🇨🇿', '🇭🇺', '🇦🇿',
  '🇦🇲', '🇬🇪', '🇺🇿', '🇰🇿', '🇹🇷', '🇮🇩', '🇻🇳', '🇵🇭',
  '🇪🇬', '🇳🇬', '🇿🇦', '🏴', '🏳️', '🎓', '♟️', '🦁',
  '🦅', '🐉', '🔥', '⚡', '🏆',
];

interface TeamFlagPickerProps {
  value: string | null;
  onChange: (flag: string | null) => void;
  disabled?: boolean;
  label?: string;
}

export function TeamFlagPicker({ value, onChange, disabled, label }: TeamFlagPickerProps) {
  const [open, setOpen] = useState(false);
  const [customFlag, setCustomFlag] = useState('');

  const handleSelect = (flag: string | null) => {
    onChange(flag);
    setOpen(false);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customFlag.trim();
    if (!trimmed) return;
    handleSelect(trimmed);
    setCustomFlag('');
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-label={label || (value ? `Change team flag (${value})` : 'Select team flag')}
            className="h-9 gap-1.5 px-2.5"
          />
        }
      >
        {value ? (
          <span className="text-base leading-none" aria-hidden="true">
            {value}
          </span>
        ) : (
          <FlagIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
        )}
        {label ? <span className="text-xs">{label}</span> : null}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-64 p-2.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">Select team flag</span>
          {value && (
            <button
              type="button"
              onClick={() => handleSelect(null)}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-3" />
              Clear
            </button>
          )}
        </div>

        <div className="grid grid-cols-8 gap-1">
          {TEAM_FLAG_OPTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => handleSelect(emoji)}
              aria-label={`Select ${emoji}`}
              className={cn(
                'flex size-7 items-center justify-center rounded-md text-base transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring',
                value === emoji && 'bg-primary/15 ring-1 ring-primary'
              )}
            >
              {emoji}
            </button>
          ))}
        </div>

        <form onSubmit={handleCustomSubmit} className="mt-2.5 flex gap-1.5 border-t pt-2">
          <Input
            aria-label="Custom flag or emoji"
            placeholder="Custom emoji..."
            value={customFlag}
            maxLength={16}
            onChange={(e) => setCustomFlag(e.currentTarget.value)}
            className="h-7 text-xs"
          />
          <Button type="submit" size="xs" disabled={!customFlag.trim()}>
            Set
          </Button>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
