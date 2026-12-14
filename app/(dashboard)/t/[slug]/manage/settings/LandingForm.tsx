'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ExternalLinkIcon, Loader2Icon, PlusIcon, SaveIcon, Trash2Icon } from 'lucide-react';
import { LandingContent } from '@/components/chess/LandingContent';
import { MarkdownEditor } from '@/components/notices/MarkdownEditor';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { updateLandingAction } from '@/lib/actions/configuration';
import { uploadNoticeImageAction } from '@/lib/actions/noticeImages';
import { notify } from '@/lib/notify';
import type { LandingPage } from '@/types/database';

interface Props {
  tournamentId: string;
  slug: string;
  initial: LandingPage | null;
}

export function LandingForm({ tournamentId, slug, initial }: Props) {
  const [page, setPage] = useState({
    enabled: initial?.enabled ?? false,
    onlyContent: initial?.onlyContent ?? false,
    bannerUrl: initial?.bannerUrl ?? '',
    content: initial?.content ?? '',
    buttons: initial?.buttons ?? [],
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = (change: Partial<typeof page>) => setPage((p) => ({ ...p, ...change }));
  const setButton = (i: number, change: { label?: string; url?: string }) =>
    set({ buttons: page.buttons.map((b, at) => (at === i ? { ...b, ...change } : b)) });

  const upload = async (file: File) => {
    const fd = new FormData();
    fd.set('file', file);
    return (await uploadNoticeImageAction(tournamentId, fd)).url;
  };

  const uploadBanner = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      set({ bannerUrl: await upload(file) });
    } catch (err: any) {
      notify({ title: 'Could not upload the banner', message: err.message, color: 'red' });
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await updateLandingAction(tournamentId, { ...page, bannerUrl: page.bannerUrl.trim() || null });
      notify({ title: 'Landing page saved', color: 'green' });
    } catch (err: any) {
      notify({ title: 'Not saved', message: err.message, color: 'red' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-center justify-between gap-4 rounded-lg border p-4 text-sm">
        <span>
          <span className="block font-medium">Show my landing page</span>
          <span className="block text-xs text-muted-foreground">It appears first on the public page.</span>
        </span>
        <Switch checked={page.enabled} onCheckedChange={(enabled) => set({ enabled })} />
      </label>
      <label className="flex items-center justify-between gap-4 rounded-lg border p-4 text-sm">
        <span>
          <span className="block font-medium">Show only my content on the overview</span>
          <span className="block text-xs text-muted-foreground">
            Hides the automatic leaders and latest boards there. The other tabs stay.
          </span>
        </span>
        <Switch checked={page.onlyContent} onCheckedChange={(onlyContent) => set({ onlyContent })} />
      </label>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="landing-banner">Banner image</Label>
        <Input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          aria-label="Upload a banner image"
          disabled={uploading}
          onChange={(e) => uploadBanner(e.currentTarget.files?.[0])}
        />
        <Input
          id="landing-banner"
          placeholder="Or paste an image link (https://…)"
          value={page.bannerUrl}
          onChange={(e) => set({ bannerUrl: e.target.value })}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="landing-content">Page text</Label>
        <MarkdownEditor
          id="landing-content"
          placeholder="# Welcome\n\nAbout the event, rules, sponsors, venue map. Markdown and images supported."
          value={page.content}
          onChange={(content) => set({ content })}
          onUploadImage={upload}
          maxLength={20000}
          disabled={saving}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label>Buttons (up to 4)</Label>
        {page.buttons.map((b, i) => (
          <div key={i} className="flex gap-2">
            <Input aria-label="Button label" placeholder="Label" value={b.label} onChange={(e) => setButton(i, { label: e.target.value })} className="max-w-44" />
            <Input aria-label="Button link" placeholder="https://…" value={b.url} onChange={(e) => setButton(i, { url: e.target.value })} />
            <Button variant="ghost" size="icon" aria-label="Remove button" onClick={() => set({ buttons: page.buttons.filter((_, at) => at !== i) })}>
              <Trash2Icon />
            </Button>
          </div>
        ))}
        {page.buttons.length < 4 && (
          <Button variant="outline" size="sm" className="self-start" onClick={() => set({ buttons: [...page.buttons, { label: '', url: '' }] })}>
            <PlusIcon /> Add button
          </Button>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Link href={`/t/${slug}`} target="_blank" className={buttonVariants({ variant: 'outline' })}>
          Open public page <ExternalLinkIcon />
        </Link>
        <Button onClick={save} disabled={saving || uploading}>
          {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
          Save landing page
        </Button>
      </div>

      {(page.content || page.bannerUrl || page.buttons.length > 0) && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Preview</h3>
          <LandingContent
            landing={{ ...page, buttons: page.buttons.filter((b) => b.label && b.url) }}
          />
        </div>
      )}
    </div>
  );
}
