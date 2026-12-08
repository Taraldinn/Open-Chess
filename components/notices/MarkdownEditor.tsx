'use client';

import { useRef, useState } from 'react';
import {
  BoldIcon,
  Heading2Icon,
  ImageIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  Loader2Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { MarkdownContent } from '@/components/notices/MarkdownContent';
import { applyMarkdownFormat, type MarkdownFormat } from '@/lib/markdown/format';
import { notify } from '@/lib/notify';

interface MarkdownEditorProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Uploads an image and resolves to its public URL. */
  onUploadImage: (file: File) => Promise<string>;
  maxLength?: number;
  disabled?: boolean;
  placeholder?: string;
}

const TOOLS: { kind: MarkdownFormat; label: string; Icon: typeof BoldIcon }[] = [
  { kind: 'bold', label: 'Bold', Icon: BoldIcon },
  { kind: 'italic', label: 'Italic', Icon: ItalicIcon },
  { kind: 'heading', label: 'Heading', Icon: Heading2Icon },
  { kind: 'bullet', label: 'Bulleted list', Icon: ListIcon },
  { kind: 'link', label: 'Link', Icon: LinkIcon },
];

export function MarkdownEditor({
  id,
  value,
  onChange,
  onUploadImage,
  maxLength = 10000,
  disabled,
  placeholder,
}: MarkdownEditorProps) {
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const [uploading, setUploading] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const restoreSelection = (start: number, end: number) => {
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
    });
  };

  const applyFormat = (kind: MarkdownFormat) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = applyMarkdownFormat(value, start, end, kind);
    onChange(next.text);
    restoreSelection(next.selStart, next.selEnd);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const url = await onUploadImage(file);
      const el = textareaRef.current;
      const pos = el?.selectionEnd ?? value.length;
      const alt = file.name.replace(/\.[^.]+$/, '').replace(/[[\]()]/g, '');
      const snippet = `\n![${alt}](${url})\n`;
      onChange(value.slice(0, pos) + snippet + value.slice(pos));
      restoreSelection(pos + snippet.length, pos + snippet.length);
    } catch (err: any) {
      notify({
        title: 'Image upload failed',
        message: err?.message || 'Could not upload the image.',
        color: 'red',
      });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const over = value.length > maxLength;

  return (
    <div className="rounded-lg border border-input">
      <div className="flex flex-wrap items-center gap-1 border-b border-input p-1">
        <div role="tablist" aria-label="Editor mode" className="mr-1 flex">
          {(['write', 'preview'] as const).map((t) => (
            <Button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              variant={tab === t ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setTab(t)}
            >
              {t === 'write' ? 'Write' : 'Preview'}
            </Button>
          ))}
        </div>
        {tab === 'write' && (
          <>
            {TOOLS.map(({ kind, label, Icon }) => (
              <Button
                key={kind}
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={label}
                title={label}
                disabled={disabled}
                onClick={() => applyFormat(kind)}
              >
                <Icon />
              </Button>
            ))}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Upload image"
              title="Upload image"
              disabled={disabled || uploading}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? <Loader2Icon className="animate-spin" /> : <ImageIcon />}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => handleFile(e.currentTarget.files?.[0])}
            />
          </>
        )}
      </div>

      {tab === 'write' ? (
        <Textarea
          id={id}
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
          rows={8}
          disabled={disabled}
          placeholder={placeholder}
          className="rounded-none border-0 focus-visible:ring-0"
        />
      ) : (
        <div className="min-h-[11rem] p-3">
          {value.trim() ? (
            <MarkdownContent markdown={value} />
          ) : (
            <p className="text-sm text-muted-foreground">Nothing to preview yet.</p>
          )}
        </div>
      )}

      <div
        className={`border-t border-input px-3 py-1 text-right text-xs tabular-nums ${over ? 'text-destructive' : 'text-muted-foreground'}`}
      >
        {value.length}/{maxLength}
      </div>
    </div>
  );
}
