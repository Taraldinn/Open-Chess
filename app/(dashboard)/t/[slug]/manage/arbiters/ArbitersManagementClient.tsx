'use client';

import { useState } from 'react';
import {
  Share2Icon,
  CheckIcon,
  CopyIcon,
  CrownIcon,
  MailIcon,
  QrCodeIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UserPlusIcon,
  UsersIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  addCoArbiterByEmailAction,
  regenerateArbiterInviteTokenAction,
  removeCoArbiterAction,
} from '@/lib/actions/arbiters';
import type { CoArbiterInfo } from '@/types/database';

interface ArbitersClientProps {
  tournament: {
    id: string;
    slug: string;
    name: string;
    owner_id: string;
  };
  initialChiefArbiter: {
    id: string;
    userId: string;
    name: string;
    email: string;
    role: string;
    status: string;
    createdAt: string;
    isOwner: boolean;
  };
  initialCoArbiters: CoArbiterInfo[];
  initialInviteToken: string;
  isOwner: boolean;
  currentUserId?: string;
}

export function ArbitersManagementClient({
  tournament,
  initialChiefArbiter,
  initialCoArbiters,
  initialInviteToken,
  isOwner,
  currentUserId,
}: ArbitersClientProps) {
  const [coArbiters, setCoArbiters] = useState<CoArbiterInfo[]>(initialCoArbiters);
  const [inviteToken, setInviteToken] = useState(initialInviteToken);

  // Form states
  const [emailInput, setEmailInput] = useState('');
  const [roleInput, setRoleInput] = useState<'arbiter' | 'deputy_arbiter'>('arbiter');
  const [isAdding, setIsAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addSuccess, setAddSuccess] = useState<string | null>(null);
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);
  const [lastEmailSent, setLastEmailSent] = useState<boolean>(true);

  // Copy states
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedArbiterId, setCopiedArbiterId] = useState<string | null>(null);

  // Reset link dialog
  const [isResettingToken, setIsResettingToken] = useState(false);
  const [showResetDialog, setShowResetDialog] = useState(false);

  // Remove arbiter dialog
  const [arbiterToRemove, setArbiterToRemove] = useState<CoArbiterInfo | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  // QR Modal
  const [showQrModal, setShowQrModal] = useState(false);

  const getInviteUrl = (token: string) => {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}/t/${tournament.slug}/arbiter-invite?token=${token}`;
    }
    return `/t/${tournament.slug}/arbiter-invite?token=${token}`;
  };

  // Native share sheet where available, otherwise WhatsApp.
  const handleShare = async (url: string) => {
    const text = `Arbiter invitation: ${tournament.name}`;
    if (navigator.share) {
      await navigator.share({ title: text, url }).catch(() => {});
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank', 'noopener');
    }
  };

  const handleCopyGeneralLink = async () => {
    const url = getInviteUrl(inviteToken);
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyDirectLink = async (arbiter: CoArbiterInfo) => {
    const token = arbiter.inviteToken || inviteToken;
    const url = getInviteUrl(token);
    await navigator.clipboard.writeText(url);
    setCopiedArbiterId(arbiter.id);
    setTimeout(() => setCopiedArbiterId(null), 2000);
  };

  const handleAddByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) return;

    setIsAdding(true);
    setAddError(null);
    setAddSuccess(null);
    setLastInviteUrl(null);

    try {
      const res = await addCoArbiterByEmailAction({
        tournamentSlug: tournament.slug,
        email: emailInput.trim(),
        role: roleInput,
      });

      setCoArbiters((prev) => [
        res.coArbiter,
        ...prev.filter((c) => !(c.status === 'invited' && c.email === res.coArbiter.email)),
      ]);
      setEmailInput('');
      setLastInviteUrl(res.inviteUrl || getInviteUrl(res.inviteToken));
      setLastEmailSent(Boolean(res.emailSent));
      if (res.emailSent) {
        setAddSuccess(`Invitation email sent to ${res.coArbiter.email}!`);
      } else {
        setAddSuccess(
          `Invitation created for ${res.coArbiter.email}, but email could not be delivered (${res.emailError || 'mail service unavailable'}). Share the direct invite link below.`
        );
      }
    } catch (err: any) {
      setAddError(err.message || 'Failed to add co-arbiter');
    } finally {
      setIsAdding(false);
    }
  };

  const handleRegenerateToken = async () => {
    setIsResettingToken(true);
    try {
      const res = await regenerateArbiterInviteTokenAction(tournament.slug);
      setInviteToken(res.token);
      setShowResetDialog(false);
    } catch (err: any) {
      alert(err.message || 'Failed to reset invite link');
    } finally {
      setIsResettingToken(false);
    }
  };

  const handleRemoveArbiter = async () => {
    if (!arbiterToRemove) return;

    setIsRemoving(true);
    try {
      await removeCoArbiterAction({
        tournamentSlug: tournament.slug,
        arbiterIdOrUserId: arbiterToRemove.userId || arbiterToRemove.id,
        email: arbiterToRemove.email,
      });

      setCoArbiters((prev) => prev.filter((ca) => ca.id !== arbiterToRemove.id));
      setArbiterToRemove(null);
    } catch (err: any) {
      alert(err.message || 'Failed to remove arbiter');
    } finally {
      setIsRemoving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Overview & Quick Info */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheckIcon className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <CardTitle className="text-lg">Tournament Arbiter Team</CardTitle>
                <CardDescription>
                  Manage co-arbiters who can pair rounds, enter game scores, and manage tournament operations
                </CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="gap-1.5 px-3 py-1 font-medium">
                <UsersIcon className="size-3.5 text-muted-foreground" />
                {1 + coArbiters.length} {1 + coArbiters.length === 1 ? 'Official' : 'Officials'}
              </Badge>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Grid: Add by Email & General Invite Link */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Card 1: Add Co-Arbiter by Email */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlusIcon className="size-4 text-primary" />
              Add Co-Arbiter by Email
            </CardTitle>
            <CardDescription>
              Send an official invite directly to another arbiter or organizer
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddByEmail} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="arbiter-email">Arbiter Email Address</Label>
                <div className="relative">
                  <MailIcon className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    id="arbiter-email"
                    type="email"
                    placeholder="arbiter@chessassociation.org"
                    className="pl-9"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="arbiter-role">Designated Role</Label>
                <select
                  id="arbiter-role"
                  value={roleInput}
                  onChange={(e) => setRoleInput(e.target.value as any)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="arbiter">Co-Arbiter (Full round &amp; pairing management)</option>
                  <option value="deputy_arbiter">Deputy Arbiter (Score &amp; result management)</option>
                </select>
              </div>

              {addError && (
                <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                  {addError}
                </div>
              )}

              {addSuccess && (
                <div
                  className={
                    lastEmailSent
                      ? 'space-y-2 rounded-md bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300'
                      : 'space-y-2 rounded-md bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300'
                  }
                >
                  <p>{addSuccess}</p>
                  {lastInviteUrl && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => navigator.clipboard.writeText(lastInviteUrl)}
                      >
                        <CopyIcon className="size-3" />
                        Copy invite link
                      </Button>
                      <Button type="button" size="xs" variant="outline" onClick={() => handleShare(lastInviteUrl)}>
                        <Share2Icon className="size-3" />
                        Share
                      </Button>
                      {!lastEmailSent && (
                        <a
                          href={`mailto:?subject=${encodeURIComponent(`Arbiter invitation: ${tournament.name}`)}&body=${encodeURIComponent(`Accept your co-arbiter invitation here: ${lastInviteUrl}`)}`}
                          className={buttonVariants({ variant: 'outline', size: 'xs' })}
                        >
                          <MailIcon className="size-3" />
                          Send via email app
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              <Button type="submit" disabled={isAdding || !emailInput.trim()} className="w-full">
                {isAdding ? 'Inviting...' : 'Invite'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Card 2: Arbiter Invite Link */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheckIcon className="size-4 text-primary" />
              Sharable Arbiter Invite Link
            </CardTitle>
            <CardDescription>
              Share this private link with your arbiters to allow them to join with one click
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Private Arbiter Link</Label>
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={getInviteUrl(inviteToken)}
                  className="bg-muted/50 font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopyGeneralLink}
                  className="shrink-0"
                >
                  {copiedLink ? (
                    <>
                      <CheckIcon className="size-4 text-emerald-500" />
                      Copied
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-4" />
                      Copy
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowQrModal(true)}
                className="gap-1.5"
              >
                <QrCodeIcon className="size-4" />
                Show QR Code
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowResetDialog(true)}
                className="gap-1.5 text-muted-foreground hover:text-destructive"
              >
                <RefreshCwIcon className="size-3.5" />
                Regenerate Link
              </Button>
            </div>

            <div className="rounded-md border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-400">
              Anyone with this link can become a co-arbiter for this tournament after logging in. Only share with trusted arbiters.
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Roster: Chief Arbiter and Co-Arbiters Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Arbiter Roster</CardTitle>
          <CardDescription>
            Officials authorized to manage this tournament
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Official</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Added</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {/* 1. Chief Arbiter (Tournament Owner) */}
                <tr className="bg-primary/[0.02]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <CrownIcon className="size-4 shrink-0 text-amber-600" aria-hidden="true" />
                      <div>
                        <div className="font-medium flex items-center gap-1.5">
                          {initialChiefArbiter.name}
                          <Badge variant="secondary" className="text-[10px] bg-amber-500/10 text-amber-600 border-amber-500/20">
                            Host
                          </Badge>
                        </div>
                        <div className="text-xs text-muted-foreground">Tournament Creator &amp; Chief Arbiter</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="outline" className="font-medium capitalize text-xs">
                      Chief Arbiter
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge className="bg-emerald-600 text-white text-[11px]">
                      Active
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {new Date(initialChiefArbiter.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-muted-foreground italic">
                    Primary Owner
                  </td>
                </tr>

                {/* 2. Co-Arbiters */}
                {coArbiters.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      No co-arbiters added yet. Invite someone using the form or link above!
                    </td>
                  </tr>
                ) : (
                  coArbiters.map((arbiter) => {
                    const isPending = arbiter.status === 'invited';
                    return (
                      <tr key={arbiter.id} className="hover:bg-muted/20">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border bg-muted text-xs font-semibold text-foreground">
                              {arbiter.name ? arbiter.name.charAt(0).toUpperCase() : 'A'}
                            </span>
                            <div>
                              <div className="font-medium">{arbiter.name}</div>
                              {arbiter.email && (
                                <div className="text-xs text-muted-foreground">{arbiter.email}</div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="capitalize text-xs">
                            {arbiter.role.replace('_', ' ')}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          {isPending ? (
                            <Badge variant="secondary" className="gap-1 text-[11px] bg-amber-500/10 text-amber-600 border-amber-500/20">
                              Pending Invite
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-600 text-white text-[11px]">
                              Active
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {new Date(arbiter.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {isPending && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleCopyDirectLink(arbiter)}
                                className="h-8 gap-1 text-xs"
                              >
                                {copiedArbiterId === arbiter.id ? (
                                  <>
                                    <CheckIcon className="size-3 text-emerald-500" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <CopyIcon className="size-3" />
                                    Copy Link
                                  </>
                                )}
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setArbiterToRemove(arbiter)}
                              className="h-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2Icon className="size-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Dialog: Confirm Remove Arbiter */}
      <Dialog open={Boolean(arbiterToRemove)} onOpenChange={(open) => !open && setArbiterToRemove(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Co-Arbiter</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove{' '}
              <span className="font-semibold text-foreground">
                {arbiterToRemove?.name || arbiterToRemove?.email}
              </span>{' '}
              as a co-arbiter? They will immediately lose access to manage this tournament.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setArbiterToRemove(null)} disabled={isRemoving}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleRemoveArbiter} disabled={isRemoving}>
              {isRemoving ? 'Removing...' : 'Remove Arbiter'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Confirm Reset Link */}
      <Dialog open={showResetDialog} onOpenChange={setShowResetDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Regenerate Arbiter Invite Link</DialogTitle>
            <DialogDescription>
              Regenerating will invalidate the previous invite link. Anyone who hasn&apos;t joined yet will need the new link to become a co-arbiter.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setShowResetDialog(false)} disabled={isResettingToken}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleRegenerateToken} disabled={isResettingToken}>
              {isResettingToken ? 'Regenerating...' : 'Yes, Regenerate Link'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: QR Code */}
      <Dialog open={showQrModal} onOpenChange={setShowQrModal}>
        <DialogContent className="sm:max-w-md text-center">
          <DialogHeader>
            <DialogTitle>Arbiter Invite QR Code</DialogTitle>
            <DialogDescription>
              Scan to accept co-arbiter privileges for {tournament.name}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center justify-center p-4">
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              {/* SVG QR Code using qrserver endpoint */}
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
                  getInviteUrl(inviteToken)
                )}`}
                alt="Arbiter Invite QR Code"
                className="size-48"
              />
            </div>
            <p className="mt-3 text-xs text-muted-foreground break-all max-w-xs">
              {getInviteUrl(inviteToken)}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowQrModal(false)} className="w-full">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
