import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BadgeCheck,
  Bell,
  Building2,
  Check,
  CloudUpload,
  Copy,
  Disc3,
  Download,
  ExternalLink,
  FileText,
  IndianRupee,
  LifeBuoy,
  Link2,
  LogIn,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiRequest, getStoredToken } from '../lib/api';
import {
  connectGoogleDrive,
  disconnectGoogleDrive,
  generateSmallThumbnail,
  getCachedDriveToken,
  getLinkedDriveEmail,
  initGoogleDriveAuth,
  uploadThumbnailToGoogleDrive,
} from '../lib/googleDrive';
import { resizeImageForPearReview } from '../lib/pearImage';
import { formatCurrency, formatDate, formatMonth, getPlanConfig, severityClasses } from '../lib/format';
import type {
  AdminTabId,
  BroadcastSeverity,
  CurrencyCode,
  DashboardSnapshot,
  PlanTier,
  ReleaseRecord,
  UserProfile,
} from '../types';
import { PearMark } from './PearAssistant';
import { CoverArt, Modal, StatusBadge } from './ui';

type ReleaseQueueFilter = 'active' | 'stage1' | 'resubmitted' | 'processing' | 'stage2' | 'live' | 'rejected';

export function AdminSuiteView({
  snapshot,
  initialTab = 'releases',
  onRefresh,
  onImpersonate,
  onNotify,
}: {
  snapshot: DashboardSnapshot;
  initialTab?: AdminTabId;
  onRefresh: () => Promise<void>;
  onImpersonate: (user: UserProfile) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<AdminTabId>(initialTab);
  const [syncing, setSyncing] = useState(false);

  // Google Drive tiny cover-art backup state (linked account persisted; OAuth token in memory only)
  const [driveConnectedEmail, setDriveConnectedEmail] = useState<string | null>(() =>
    getLinkedDriveEmail(),
  );
  const [driveTokenReady, setDriveTokenReady] = useState<boolean>(() =>
    Boolean(getCachedDriveToken()),
  );
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveProgressText, setDriveProgressText] = useState('');
  const [driveLastError, setDriveLastError] = useState<string | null>(null);
  const driveSyncingRef = useRef(false);
  const driveAttemptedIdsRef = useRef<Set<string>>(new Set());
  const fallbackAttemptedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return initGoogleDriveAuth((gUser, token, linkedEmail) => {
      setDriveConnectedEmail(gUser?.email || linkedEmail || null);
      setDriveTokenReady(Boolean(token));
    });
  }, []);

  // Release queue state
  const [queueFilter, setQueueFilter] = useState<ReleaseQueueFilter>('active');
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [specsRelease, setSpecsRelease] = useState<ReleaseRecord | null>(null);
  const [specsIsrcs, setSpecsIsrcs] = useState<Record<string, string>>({});
  const [specsUpc, setSpecsUpc] = useState('');

  // Member provisioning & edits
  const [memberSearch, setMemberSearch] = useState('');
  const [newUserForm, setNewUserForm] = useState({
    name: '',
    stageName: '',
    email: '',
    password: '',
    plan: 'Free' as PlanTier,
    planStartDate: new Date().toISOString().slice(0, 10),
    planEndDate: new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10),
  });
  const [editingMember, setEditingMember] = useState<UserProfile | null>(null);
  const [memberEditDraft, setMemberEditDraft] = useState({
    plan: 'Free' as PlanTier,
    planStartDate: '',
    planEndDate: '',
    newPassword: '',
    status: 'approved' as UserProfile['status'],
  });

  // Support replies & Spotify mapping notes
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [spotifyNoteDrafts, setSpotifyNoteDrafts] = useState<Record<string, string>>({});
  const [spotifyFilter, setSpotifyFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [spotifySearch, setSpotifySearch] = useState('');

  // Payout ledger
  const [payoutFilter, setPayoutFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [payoutMeta, setPayoutMeta] = useState<Record<string, { tx: string; remark: string }>>({});

  // Post Royalties
  const artistUsers = snapshot.users.filter((u) => u.role === 'artist');
  const [royaltyCurrency, setRoyaltyCurrency] = useState<CurrencyCode>('INR');
  const [royaltyUserId, setRoyaltyUserId] = useState(artistUsers[0]?.id || '');
  const [royaltyReleaseId, setRoyaltyReleaseId] = useState('');
  const [royaltyReleaseName, setRoyaltyReleaseName] = useState('');
  const [royaltyMonth, setRoyaltyMonth] = useState('2026-12');
  const [royaltyAmount, setRoyaltyAmount] = useState('');
  const [royaltyNote, setRoyaltyNote] = useState('');

  // Broadcasts
  const [brdTitle, setBrdTitle] = useState('');
  const [brdMessage, setBrdMessage] = useState('');
  const [brdSeverity, setBrdSeverity] = useState<BroadcastSeverity>('Info');
  const [brdTarget, setBrdTarget] = useState<string>('ALL');
  const [confirmDeleteBrd, setConfirmDeleteBrd] = useState<string | null>(null);
  const [confirmDeleteRelId, setConfirmDeleteRelId] = useState<string | null>(null);
  const [deletingRelId, setDeletingRelId] = useState<string | null>(null);
  const [pearScanningRelId, setPearScanningRelId] = useState<string | null>(null);
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);
  const [deletingMemberId, setDeletingMemberId] = useState<string | null>(null);

  // C & P Lines
  const [cpSearch, setCpSearch] = useState('');
  const [cpDrafts, setCpDrafts] = useState<Record<string, { c: string; p: string }>>({});

  // Labels & Artists
  const [labelSearch, setLabelSearch] = useState('');
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelGlobal, setNewLabelGlobal] = useState(true);
  const [artistDirSearch, setArtistDirSearch] = useState('');

  const pendingReleases = snapshot.releases.filter((r) => r.status === 'Submitted').length;
  const pendingPayouts = snapshot.payouts.filter((p) => p.status === 'Pending').length;
  const pendingTickets = snapshot.tickets.filter((t) => t.status === 'Pending').length;
  const pendingUsers = snapshot.users.filter((u) => u.status === 'pending').length;
  const pendingOac = snapshot.oacRequests.filter((o) => o.status === 'Pending').length;
  const spotifyMappings = snapshot.spotifyMappings || [];
  const pendingSpotifyMappings = spotifyMappings.filter((m) => m.status === 'Pending').length;

  async function handleSync() {
    setSyncing(true);
    try {
      await onRefresh();
      onNotify('success', 'Database synced.');
    } finally {
      setSyncing(false);
    }
  }

  const releaseQueueCounts = useMemo(() => {
    let active = 0;
    let stage1 = 0;
    let resubmitted = 0;
    let processing = 0;
    let stage2 = 0;
    let live = 0;
    let rejected = 0;
    for (const r of snapshot.releases) {
      if (r.status === 'Submitted') {
        stage1 += 1;
        active += 1;
        if (r.resubmitted) resubmitted += 1;
      } else if (r.status === 'Processing') {
        processing += 1;
        active += 1;
        if (r.resubmitted) resubmitted += 1;
      } else if (r.status === 'Approved') {
        stage2 += 1;
        active += 1;
        if (r.resubmitted) resubmitted += 1;
      } else if (r.status === 'Live') {
        live += 1;
      } else if (r.status === 'Rejected') {
        rejected += 1;
      }
    }
    return { active, stage1, resubmitted, processing, stage2, live, rejected };
  }, [snapshot.releases]);

  // Filter releases by queue stage
  const filteredReleases = useMemo(() => {
    const sortByRecentUpdate = (list: ReleaseRecord[]) =>
      [...list].sort((a, b) =>
        (b.updatedAt || b.submittedAt).localeCompare(a.updatedAt || a.submittedAt),
      );
    switch (queueFilter) {
      case 'stage1':
        return snapshot.releases.filter((r) => r.status === 'Submitted');
      case 'resubmitted':
        return sortByRecentUpdate(
          snapshot.releases.filter(
            (r) =>
              Boolean(r.resubmitted) &&
              (r.status === 'Submitted' || r.status === 'Processing' || r.status === 'Approved'),
          ),
        );
      case 'processing':
        return sortByRecentUpdate(snapshot.releases.filter((r) => r.status === 'Processing'));
      case 'stage2':
        return snapshot.releases.filter((r) => r.status === 'Approved');
      case 'live':
        return sortByRecentUpdate(snapshot.releases.filter((r) => r.status === 'Live'));
      case 'rejected':
        return sortByRecentUpdate(snapshot.releases.filter((r) => r.status === 'Rejected'));
      default:
        return snapshot.releases.filter(
          (r) => r.status === 'Submitted' || r.status === 'Processing' || r.status === 'Approved',
        );
    }
  }, [snapshot.releases, queueFilter]);

  async function decideRelease(rel: ReleaseRecord, status: ReleaseRecord['status']) {
    const reviewerFeedback = (feedbackDrafts[rel.id] ?? rel.reviewerFeedback ?? '').trim();
    if (status === 'Rejected' && reviewerFeedback.length < 3) {
      onNotify(
        'error',
        'Please enter a rejection reason (at least 3 characters) before rejecting this release.',
      );
      return;
    }
    try {
      await apiRequest(`/api/admin/releases/${rel.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reviewerFeedback }),
      });
      onNotify('success', `${rel.releaseName} marked as ${status}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  }

  function openSpecs(rel: ReleaseRecord) {
    setSpecsRelease(rel);
    setSpecsUpc(rel.upc);
    const map: Record<string, string> = {};
    for (const t of rel.tracks) map[t.id] = t.isrc;
    setSpecsIsrcs(map);
  }

  async function saveSpecs() {
    if (!specsRelease) return;
    try {
      await apiRequest(`/api/admin/releases/${specsRelease.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          upc: specsUpc,
          trackIsrcs: specsIsrcs,
        }),
      });
      onNotify('success', 'UPC & ISRC codes updated.');
      setSpecsRelease(null);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save specs.');
    }
  }

  async function deleteRejectedRelease(rel: ReleaseRecord) {
    setDeletingRelId(rel.id);
    try {
      await apiRequest(`/api/admin/releases/${rel.id}`, {
        method: 'DELETE',
      });
      setConfirmDeleteRelId(null);
      if (specsRelease?.id === rel.id) setSpecsRelease(null);
      onNotify('success', `Deleted "${rel.releaseName}" from Supabase & Cloudflare R2.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete release.');
    } finally {
      setDeletingRelId(null);
    }
  }

  async function copyText(val: string, label: string) {
    try {
      await navigator.clipboard.writeText(val);
      onNotify('success', `Copied ${label}.`);
    } catch {
      onNotify('error', 'Clipboard unavailable.');
    }
  }

  function extractSafeFileExtension(value: string): string {
    const clean = (value || '').split('?')[0].split('#')[0];
    const match = clean.match(/\.(mp3|wav|wave|flac|jpg|jpeg|png|webp)$/i);
    return match ? match[0].toLowerCase().replace(/^\.wave$/, '.wav') : '';
  }

  function resolveDownloadFilename(
    rawUrl: string,
    preferredName?: string,
    fallbackBase = 'wavora-file',
  ): string {
    let urlBasename = '';
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length > 0) {
        urlBasename = decodeURIComponent(segments[segments.length - 1]);
      }
    } catch {
      const stripped = rawUrl.split('?')[0].split('#')[0];
      const segments = stripped.split('/').filter(Boolean);
      if (segments.length > 0) {
        urlBasename = segments[segments.length - 1];
      }
    }

    const ext =
      extractSafeFileExtension(preferredName || '') ||
      extractSafeFileExtension(urlBasename) ||
      '';

    const rawBase = (preferredName || '').trim() || urlBasename || fallbackBase;
    const withoutExt = ext && rawBase.toLowerCase().endsWith(ext)
      ? rawBase.slice(0, -ext.length)
      : rawBase.replace(/\.[a-z0-9]{1,8}$/i, '');
    const safeBase =
      withoutExt
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 120) || fallbackBase;

    return `${safeBase}${ext}`;
  }

  function buildAssetDownloadUrl(
    rawUrl: string,
    preferredName?: string,
    fallbackBase = 'wavora-file',
  ): { href: string; fileName: string } {
    const fileName = resolveDownloadFilename(rawUrl, preferredName, fallbackBase);
    try {
      const isRelative = rawUrl.startsWith('/');
      const parsed = new URL(rawUrl, window.location.origin);
      const isSupabaseStorage =
        /\/storage\/v1\/object\/(?:public|sign)\//.test(parsed.pathname);
      if (isSupabaseStorage) {
        parsed.searchParams.set('download', fileName);
        return { href: parsed.toString(), fileName };
      }
      if (isRelative && parsed.pathname.startsWith('/api/files/')) {
        parsed.searchParams.set('download', '1');
        return { href: `${parsed.pathname}${parsed.search}`, fileName };
      }
      return { href: isRelative ? `${parsed.pathname}${parsed.search}` : parsed.toString(), fileName };
    } catch {
      return { href: rawUrl, fileName };
    }
  }

  async function fetchCoverBlobForThumbnail(coverArtUrl: string): Promise<Blob> {
    if (coverArtUrl.startsWith('data:')) {
      const dataRes = await fetch(coverArtUrl);
      return dataRes.blob();
    }
    const token = getStoredToken();
    const proxyUrl = `/api/admin/proxy-image?url=${encodeURIComponent(coverArtUrl)}`;
    const res = await fetch(proxyUrl, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      credentials: 'include',
    });
    if (!res.ok) {
      let detail = '';
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson?.error) detail = errJson.error;
      } catch {
        // Ignore non-JSON response
      }
      throw new Error(detail || `Unable to fetch cover art (${res.status}).`);
    }
    return res.blob();
  }

  async function handleConnectDrive() {
    setDriveBusy(true);
    setDriveLastError(null);
    try {
      const { user: gUser, accessToken } = await connectGoogleDrive();
      setDriveConnectedEmail(gUser.email || 'Connected');
      setDriveTokenReady(true);
      driveAttemptedIdsRef.current.clear();
      onNotify('success', `Google Drive connected (${gUser.email || 'ready'}). Auto-sync enabled.`);
      // Immediately auto-sync any missing covers without requiring a second click
      await syncMissingCoversWithToken(accessToken, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Drive connection failed.';
      setDriveLastError(msg);
      onNotify('error', msg);
    } finally {
      setDriveBusy(false);
    }
  }

  async function handleDisconnectDrive() {
    setDriveBusy(true);
    try {
      await disconnectGoogleDrive();
      setDriveConnectedEmail(null);
      setDriveTokenReady(false);
      setDriveLastError(null);
      driveAttemptedIdsRef.current.clear();
      onNotify('success', 'Google Drive disconnected.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not disconnect Google Drive.');
    } finally {
      setDriveBusy(false);
    }
  }

  async function backupSingleReleaseToDrive(
    rel: ReleaseRecord,
    accessToken: string,
    onFallbackSaved?: () => void,
  ): Promise<ReleaseRecord> {
    const sourceBlob = await fetchCoverBlobForThumbnail(rel.coverArtUrl);
    const tiny = await generateSmallThumbnail(sourceBlob, 160, 0.62);

    let driveRes: Awaited<ReturnType<typeof uploadThumbnailToGoogleDrive>>;
    try {
      driveRes = await uploadThumbnailToGoogleDrive(tiny.blob, rel.releaseName, accessToken);
    } catch (driveErr) {
      // Protect the release immediately with the tiny 160x160 preview even if Google Drive rejects the upload
      if (!rel.thumbnailFallbackUrl) {
        try {
          await apiRequest(`/api/releases/${rel.id}/thumbnail`, {
            method: 'PATCH',
            body: JSON.stringify({
              thumbnailFallbackUrl: tiny.dataUrl,
              thumbnailUrl: rel.thumbnailUrl || tiny.dataUrl,
            }),
          });
          onFallbackSaved?.();
        } catch {
          // Keep the original Google Drive error visible
        }
      }
      throw driveErr;
    }

    const updated = await apiRequest<{ ok: boolean; release: ReleaseRecord }>(
      `/api/releases/${rel.id}/thumbnail`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          thumbnailUrl: driveRes.directEmbedUrl,
          driveFileId: driveRes.fileId,
          thumbnailFallbackUrl: tiny.dataUrl,
        }),
      },
    );
    return updated.release;
  }

  async function syncMissingCoversWithToken(token: string, silentIfNone = false) {
    if (driveSyncingRef.current) return;
    const candidates = snapshot.releases.filter(
      (r) =>
        Boolean(r.coverArtUrl && !r.driveFileId && !r.coverArtUrl.startsWith('/api/art/')) &&
        (!silentIfNone || !driveAttemptedIdsRef.current.has(r.id)),
    );
    if (candidates.length === 0) {
      if (!silentIfNone) {
        setDriveLastError(null);
        onNotify('success', 'All releases already have tiny Google Drive backups.');
      }
      return;
    }
    driveSyncingRef.current = true;
    setDriveBusy(true);
    setDriveLastError(null);
    let successCount = 0;
    let failCount = 0;
    let fallbackSavedCount = 0;
    let firstErrorMsg = '';
    try {
      for (let i = 0; i < candidates.length; i++) {
        const rel = candidates[i];
        driveAttemptedIdsRef.current.add(rel.id);
        setDriveProgressText(`Auto-syncing ${i + 1}/${candidates.length}: ${rel.releaseName}`);
        try {
          await backupSingleReleaseToDrive(rel, token, () => {
            fallbackSavedCount += 1;
          });
          successCount += 1;
          if (i < candidates.length - 1) {
            await new Promise((resolve) => window.setTimeout(resolve, 300));
          }
        } catch (err) {
          failCount += 1;
          const msg = err instanceof Error ? err.message : 'Unknown Google Drive sync error.';
          if (!firstErrorMsg) {
            firstErrorMsg = msg;
          }
          const lower = msg.toLowerCase();
          if (lower.includes('session expired')) {
            setDriveTokenReady(false);
            break;
          }
          if (
            lower.includes('disabled') ||
            lower.includes('permission was not granted') ||
            lower.includes('rate limit') ||
            lower.includes('rate exceeded')
          ) {
            break;
          }
        }
      }
      if (successCount > 0 || fallbackSavedCount > 0) {
        await onRefresh();
      }
      if (failCount > 0) {
        const displayError = firstErrorMsg || `Synced ${successCount} cover(s); ${failCount} failed.`;
        setDriveLastError(displayError);
        onNotify(
          'error',
          fallbackSavedCount > 0
            ? `${displayError} (Saved ${fallbackSavedCount} tiny backup preview(s) in app DB.)`
            : displayError,
        );
      } else if (successCount > 0) {
        onNotify('success', `Auto-synced ${successCount} tiny cover thumbnail(s) to Google Drive.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Drive sync stopped.';
      setDriveLastError(msg);
      onNotify('error', msg);
    } finally {
      driveSyncingRef.current = false;
      setDriveBusy(false);
      setDriveProgressText('');
    }
  }

  // Automatically back up any newly arrived releases while Google Drive is connected
  useEffect(() => {
    if (!driveTokenReady) return;
    const token = getCachedDriveToken();
    if (!token || driveSyncingRef.current) return;
    const hasPending = snapshot.releases.some(
      (r) =>
        Boolean(r.coverArtUrl && !r.driveFileId && !r.coverArtUrl.startsWith('/api/art/')) &&
        !driveAttemptedIdsRef.current.has(r.id),
    );
    if (hasPending) {
      void syncMissingCoversWithToken(token, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driveTokenReady, snapshot.releases]);

  // Even after browser reload/restart before a fresh Drive OAuth popup, keep every cover protected with a 160x160 fallback preview
  useEffect(() => {
    if (driveTokenReady || driveSyncingRef.current) return;
    const missingFallback = snapshot.releases.filter(
      (r) =>
        Boolean(r.coverArtUrl && !r.thumbnailFallbackUrl && !r.coverArtUrl.startsWith('/api/art/')) &&
        !fallbackAttemptedIdsRef.current.has(r.id),
    );
    if (missingFallback.length === 0) return;

    let cancelled = false;
    void (async () => {
      let savedAny = false;
      for (const rel of missingFallback) {
        if (cancelled) break;
        fallbackAttemptedIdsRef.current.add(rel.id);
        try {
          const sourceBlob = await fetchCoverBlobForThumbnail(rel.coverArtUrl);
          const tiny = await generateSmallThumbnail(sourceBlob, 160, 0.62);
          await apiRequest(`/api/releases/${rel.id}/thumbnail`, {
            method: 'PATCH',
            body: JSON.stringify({
              thumbnailFallbackUrl: tiny.dataUrl,
              thumbnailUrl: rel.thumbnailUrl || tiny.dataUrl,
            }),
          });
          savedAny = true;
        } catch {
          // Non-fatal background safety backup
        }
      }
      if (!cancelled && savedAny) {
        await onRefresh();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driveTokenReady, snapshot.releases]);

  async function handleBackupOneRelease(rel: ReleaseRecord) {
    let token = getCachedDriveToken();
    if (!token) {
      try {
        const res = await connectGoogleDrive();
        token = res.accessToken;
        setDriveConnectedEmail(res.user.email || 'Connected');
        setDriveTokenReady(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Connect Google Drive first.';
        setDriveLastError(msg);
        onNotify('error', msg);
        return;
      }
    }
    setDriveBusy(true);
    setDriveLastError(null);
    setDriveProgressText(`Saving ${rel.releaseName}…`);
    let savedFallback = false;
    try {
      const updated = await backupSingleReleaseToDrive(rel, token, () => {
        savedFallback = true;
      });
      if (specsRelease?.id === rel.id) {
        setSpecsRelease(updated);
      }
      await onRefresh();
      onNotify('success', `Tiny thumbnail backed up to Google Drive for "${rel.releaseName}".`);
    } catch (err) {
      if (savedFallback) {
        await onRefresh();
      }
      const msg = err instanceof Error ? err.message : 'Drive backup failed.';
      const lower = msg.toLowerCase();
      if (lower.includes('session expired')) {
        setDriveTokenReady(false);
      }
      setDriveLastError(msg);
      onNotify('error', savedFallback ? `${msg} (Saved tiny backup preview in app DB.)` : msg);
    } finally {
      setDriveBusy(false);
      setDriveProgressText('');
    }
  }

  async function handleSyncAllCoversToDrive() {
    let token = getCachedDriveToken();
    const hasMissing = snapshot.releases.some((r) =>
      Boolean(r.coverArtUrl && !r.driveFileId && !r.coverArtUrl.startsWith('/api/art/')),
    );
    if (!token && !hasMissing) {
      setDriveLastError(null);
      onNotify('success', 'All releases are already synced and backed up to Google Drive.');
      return;
    }
    if (!token) {
      try {
        const res = await connectGoogleDrive({
          forceConsent: Boolean(driveLastError?.toLowerCase().includes('permission')),
        });
        token = res.accessToken;
        setDriveConnectedEmail(res.user.email || 'Connected');
        setDriveTokenReady(true);
        setDriveLastError(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Connect Google Drive first.';
        setDriveLastError(msg);
        onNotify('error', msg);
        return;
      }
    }
    driveAttemptedIdsRef.current.clear();
    await syncMissingCoversWithToken(token, false);
  }

  function downloadCover(rel: ReleaseRecord) {
    if (!rel.coverArtUrl) return;
    const fallbackSlug = `${rel.releaseName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'release'}-cover`;
    const { href, fileName } = buildAssetDownloadUrl(rel.coverArtUrl, undefined, fallbackSlug);
    const a = document.createElement('a');
    a.href = href;
    a.download = fileName;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function handlePearScanRelease(rel: ReleaseRecord) {
    if (!rel.coverArtUrl || pearScanningRelId) return;
    setPearScanningRelId(rel.id);
    try {
      const sourceBlob = await fetchCoverBlobForThumbnail(rel.coverArtUrl);
      const resized = await resizeImageForPearReview(sourceBlob, 1536, 0.88);
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 20000);
      let res: { release: ReleaseRecord; review: NonNullable<ReleaseRecord['pearCoverReview']> };
      try {
        res = await apiRequest<{
          release: ReleaseRecord;
          review: NonNullable<ReleaseRecord['pearCoverReview']>;
        }>(`/api/admin/releases/${encodeURIComponent(rel.id)}/pear-review`, {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({
            imageBase64: resized.base64,
            mimeType: resized.mimeType,
          }),
        });
      } finally {
        window.clearTimeout(timer);
      }
      if (specsRelease?.id === rel.id) {
        setSpecsRelease(res.release);
      }
      await onRefresh();
      const aiLabel =
        res.review.aiGeneratedLikelihood === 'likely_ai'
          ? 'Likely AI-Generated'
          : res.review.aiGeneratedLikelihood === 'likely_human'
            ? 'Likely Human-Made'
            : 'Uncertain (AI vs Human)';
      onNotify(
        'success',
        `Pear scan complete: ${aiLabel} (${res.review.aiConfidence ?? 50}% confidence).`,
      );
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'Pear scan timed out. Please retry.'
          : err instanceof Error
            ? err.message
            : 'Pear could not scan this cover art.';
      onNotify('error', msg);
    } finally {
      setPearScanningRelId(null);
    }
  }

  async function handleProvisionUser(e: FormEvent) {
    e.preventDefault();
    try {
      const selectedPlan = newUserForm.plan;
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({ ...newUserForm, status: 'approved' }),
      });
      setNewUserForm({
        name: '',
        stageName: '',
        email: '',
        password: '',
        plan: 'Free',
        planStartDate: new Date().toISOString().slice(0, 10),
        planEndDate: new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10),
      });
      onNotify('success', `${getPlanConfig(selectedPlan).label} account provisioned and pre-approved.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not create account.');
    }
  }

  async function updateMemberStatus(u: UserProfile, status: UserProfile['status']) {
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify('success', `${u.stageName} set to ${status}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update member.');
    }
  }

  async function updateMemberPlan(u: UserProfile, plan: PlanTier) {
    if ((u.plan || 'Free') === plan) return;
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ plan }),
      });
      const cfg = getPlanConfig(plan);
      onNotify(
        'success',
        `${u.stageName} switched to ${cfg.label} (${cfg.releaseDays}-day · ${cfg.royaltyPercent}% royalty).`,
      );
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update plan.');
    }
  }

  async function saveMemberEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingMember) return;
    try {
      await apiRequest(`/api/admin/users/${editingMember.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          plan: memberEditDraft.plan,
          planStartDate: memberEditDraft.planStartDate,
          planEndDate: memberEditDraft.planEndDate,
          status: memberEditDraft.status,
          newPassword: memberEditDraft.newPassword.trim() || undefined,
        }),
      });
      setEditingMember(null);
      onNotify('success', 'Member details updated.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save member.');
    }
  }

  async function deleteMember(u: UserProfile) {
    setDeletingMemberId(u.id);
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'DELETE',
      });
      setConfirmDeleteMemberId(null);
      if (editingMember?.id === u.id) setEditingMember(null);
      onNotify('success', `Removed ${u.stageName} (${u.email}) from database.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not remove user.');
    } finally {
      setDeletingMemberId(null);
    }
  }

  async function decideOac(id: string, status: 'Approved' | 'Rejected') {
    try {
      await apiRequest(`/api/admin/oac/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          adminNote: status === 'Approved' ? 'Verified and queued for YouTube OAC merge.' : 'Channel did not meet eligibility criteria.',
        }),
      });
      onNotify('success', `OAC request ${status.toLowerCase()}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function decideSpotifyMapping(id: string, status: 'Approved' | 'Rejected') {
    const customNote = (spotifyNoteDrafts[id] ?? '').trim();
    const defaultNote =
      status === 'Approved'
        ? 'Spotify profile mapping submitted. Changes reflect within 24–48 hours (up to 6–7 working days).'
        : 'Details could not be verified for Spotify mapping. Check ISRC, Song URL, or release status.';
    try {
      await apiRequest(`/api/admin/spotify-mappings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          adminNote: customNote || defaultNote,
        }),
      });
      onNotify('success', `Spotify mapping request marked ${status.toLowerCase()}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function resolveTicket(id: string, status: 'Pending' | 'Resolved') {
    const adminReply = replyDrafts[id] ?? '';
    try {
      await apiRequest(`/api/admin/tickets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, adminReply }),
      });
      onNotify('success', 'Support ticket updated.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Reply failed.');
    }
  }

  async function decidePayout(id: string, status: 'Approved' | 'Rejected') {
    const draft = payoutMeta[id] || { tx: '', remark: '' };
    try {
      await apiRequest(`/api/admin/payouts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          transactionId: draft.tx,
          adminRemark: draft.remark,
        }),
      });
      onNotify('success', `Payout marked ${status}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Payout update failed.');
    }
  }

  async function handlePostRoyalty(e: FormEvent) {
    e.preventDefault();
    const numeric = Number(royaltyAmount);
    if (!royaltyUserId || !royaltyReleaseName.trim() || !Number.isFinite(numeric)) {
      onNotify('error', 'Complete artist, release name, and amount.');
      return;
    }
    try {
      await apiRequest('/api/admin/statements', {
        method: 'POST',
        body: JSON.stringify({
          userId: royaltyUserId,
          releaseId: royaltyReleaseId,
          releaseName: royaltyReleaseName.trim(),
          month: royaltyMonth,
          currency: royaltyCurrency,
          amount: numeric,
          note: royaltyNote.trim(),
        }),
      });
      setRoyaltyAmount('');
      setRoyaltyNote('');
      onNotify('success', 'Royalty statement posted.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not post royalty.');
    }
  }

  async function handleSendBroadcast(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/broadcasts', {
        method: 'POST',
        body: JSON.stringify({
          title: brdTitle,
          message: brdMessage,
          severity: brdSeverity,
          targetUserId: brdTarget === 'ALL' ? null : brdTarget,
        }),
      });
      setBrdTitle('');
      setBrdMessage('');
      onNotify('success', 'Broadcast dispatched.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not dispatch broadcast.');
    }
  }

  async function handleDeleteBroadcast(id: string) {
    try {
      await apiRequest(`/api/admin/broadcasts/${id}`, { method: 'DELETE' });
      setConfirmDeleteBrd(null);
      onNotify('success', 'Broadcast recalled.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not recall broadcast.');
    }
  }

  async function saveCpLines(u: UserProfile) {
    const draft = cpDrafts[u.id] || {
      c: u.authorizedCLines.join('\n'),
      p: u.authorizedPLines.join('\n'),
    };
    const authorizedCLines = draft.c.split('\n').map((s) => s.trim()).filter(Boolean);
    const authorizedPLines = draft.p.split('\n').map((s) => s.trim()).filter(Boolean);
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ authorizedCLines, authorizedPLines }),
      });
      onNotify('success', `Updated C & P lines for ${u.stageName}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function handleAddLabel(e: FormEvent) {
    e.preventDefault();
    if (!newLabelName.trim()) return;
    try {
      await apiRequest('/api/labels', {
        method: 'POST',
        body: JSON.stringify({
          name: newLabelName.trim(),
          isGlobal: newLabelGlobal,
        }),
      });
      setNewLabelName('');
      onNotify('success', 'Imprint label added.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not add label.');
    }
  }

  async function handleDeleteLabel(id: string) {
    try {
      await apiRequest(`/api/labels/${id}`, { method: 'DELETE' });
      onNotify('success', 'Label deleted.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete label.');
    }
  }

  const navGroups: { label: string; items: { id: AdminTabId; title: string; count?: number; icon: typeof Disc3 }[] }[] = [
    {
      label: 'Queues & Approvals',
      items: [
        { id: 'releases', title: 'Release Queue', count: pendingReleases, icon: Disc3 },
        { id: 'members', title: 'Members & Access', count: pendingUsers, icon: Users },
        { id: 'oac', title: 'OAC Requests', count: pendingOac, icon: BadgeCheck },
        { id: 'spotify-mapping', title: 'Spotify Mapping', count: pendingSpotifyMappings, icon: Link2 },
        { id: 'support', title: 'Support Desk', count: pendingTickets, icon: LifeBuoy },
      ],
    },
    {
      label: 'Finance & Alerts',
      items: [
        { id: 'payouts', title: 'Payout Ledger', count: pendingPayouts, icon: Wallet },
        { id: 'royalties', title: 'Post Royalties', icon: IndianRupee },
        { id: 'broadcasts', title: 'Broadcasts', icon: Bell },
      ],
    },
    {
      label: 'Catalog & Rights',
      items: [
        { id: 'cp-lines', title: 'C & P Line Tags', icon: Shield },
        { id: 'labels', title: 'Imprint Labels', icon: Building2 },
        { id: 'artists', title: 'Artists Directory', icon: FileText },
      ],
    },
  ];

  // Payout totals
  const filteredPayouts =
    payoutFilter === 'All'
      ? snapshot.payouts
      : snapshot.payouts.filter((p) => p.status === payoutFilter);

  const payoutTotals = (status: 'Pending' | 'Approved' | 'Rejected') => {
    const inr = snapshot.payouts
      .filter((p) => p.status === status && p.currency === 'INR')
      .reduce((s, p) => s + p.amount, 0);
    const usd = snapshot.payouts
      .filter((p) => p.status === status && p.currency === 'USD')
      .reduce((s, p) => s + p.amount, 0);
    return { inr, usd };
  };

  const selectedArtistForRoyalty = snapshot.users.find((u) => u.id === royaltyUserId);
  const selectedArtistPlan = getPlanConfig(selectedArtistForRoyalty?.plan);
  const artistReleasesForRoyalty = snapshot.releases.filter((r) => r.userId === royaltyUserId);
  const proArtistsCount = artistUsers.filter((u) => u.plan === 'Pro').length;
  const freeArtistsCount = artistUsers.length - proArtistsCount;

  return (
    <div className="space-y-5">
      {/* Compact top command header */}
      <div className="yume-panel rounded-[28px] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#e4dfe9]">
            Administration Suite
          </h1>
          <span className="text-xs text-[#a198ac] font-tabular">
            {snapshot.releases.length} Releases · {proArtistsCount} Pro · {freeArtistsCount} Free Artists
          </span>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('releases')}
            className="min-h-[44px] sm:min-h-[38px] rounded-full px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold bg-[#cfa7b8]/15 hover:bg-[#cfa7b8]/25 text-[#cfa7b8] border border-[#cfa7b8]/30 cursor-pointer font-tabular text-center"
          >
            {pendingReleases} Pending Releases
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('payouts')}
            className="min-h-[44px] sm:min-h-[38px] rounded-full px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold bg-[#c4d1ca]/15 hover:bg-[#c4d1ca]/25 text-[#c4d1ca] border border-[#c4d1ca]/30 cursor-pointer font-tabular text-center"
          >
            {pendingPayouts} Pending Payouts
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('spotify-mapping')}
            className="min-h-[44px] sm:min-h-[38px] rounded-full px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold bg-[#b9b2e6]/15 hover:bg-[#b9b2e6]/25 text-[#d4cff6] border border-[#b9b2e6]/30 cursor-pointer font-tabular text-center"
          >
            {pendingSpotifyMappings} Spotify Mappings
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('support')}
            className="min-h-[44px] sm:min-h-[38px] rounded-full px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold bg-[#4b3f5e]/40 hover:bg-[#4b3f5e]/60 text-[#e4dfe9] border border-white/15 cursor-pointer font-tabular text-center"
          >
            {pendingTickets} Open Tickets
          </button>
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[38px] yume-cta rounded-full px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Sync Database</span>
          </button>
        </div>
      </div>

      {/* 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left grouped vertical navigation rail (horizontal scrollable on mobile) */}
        <aside className="lg:col-span-3 yume-card rounded-[24px] sm:rounded-[26px] p-2.5 sm:p-3 lg:p-4 lg:sticky lg:top-6">
          <div className="flex lg:flex-col gap-3 lg:gap-4 overflow-x-auto lg:overflow-visible no-scrollbar pb-0.5 lg:pb-0">
            {navGroups.map((group) => (
              <div key={group.label} className="flex lg:flex-col gap-1.5 lg:gap-1 shrink-0">
                <p className="hidden lg:block px-3 pb-1 text-[11px] font-semibold text-[#a198ac]/75">
                  {group.label}
                </p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`min-h-[44px] flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        active
                          ? 'bg-[#cfa7b8] text-[#16141d] shadow-md'
                          : 'text-[#a198ac] hover:text-[#e4dfe9] hover:bg-white/6'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.title}</span>
                      </span>
                      {typeof item.count === 'number' && item.count > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold font-tabular ${
                            active ? 'bg-[#16141d]/20 text-[#16141d]' : 'bg-white/12 text-[#c4d1ca]'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>

        {/* Main admin content pane */}
        <div className="lg:col-span-9 space-y-5 min-w-0">
          {/* 1. RELEASE INGESTION QUEUE */}
          {activeTab === 'releases' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {([
                    { id: 'active', label: 'Active Queue', count: releaseQueueCounts.active },
                    { id: 'stage1', label: 'Stage 1 Audit', count: releaseQueueCounts.stage1 },
                    { id: 'resubmitted', label: 'Re-Submitted', count: releaseQueueCounts.resubmitted },
                    { id: 'processing', label: 'Processing', count: releaseQueueCounts.processing },
                    { id: 'stage2', label: 'Stage 2 Ready', count: releaseQueueCounts.stage2 },
                    { id: 'live', label: 'Live Log', count: releaseQueueCounts.live },
                    { id: 'rejected', label: 'Rejected Log', count: releaseQueueCounts.rejected },
                  ] as { id: ReleaseQueueFilter; label: string; count: number }[]).map((pill) => {
                    const isSelected = queueFilter === pill.id;
                    const activeClass =
                      pill.id === 'live'
                        ? 'bg-[#c4d1ca] text-[#16141d]'
                        : pill.id === 'resubmitted'
                          ? 'bg-[#b1a2c9] text-[#16141d]'
                          : pill.id === 'processing'
                            ? 'bg-[#edd2a4] text-[#16141d]'
                            : pill.id === 'rejected'
                              ? 'bg-[#dfb0b3] text-[#16141d]'
                              : 'bg-[#cfa7b8] text-[#16141d]';
                    const idleClass =
                      pill.id === 'live'
                        ? 'bg-[#c4d1ca]/10 text-[#c4d1ca] hover:bg-[#c4d1ca]/18 border border-[#c4d1ca]/25'
                        : pill.id === 'resubmitted'
                          ? 'bg-[#b1a2c9]/14 text-[#e4dfe9] hover:bg-[#b1a2c9]/24 border border-[#b1a2c9]/35'
                          : pill.id === 'processing'
                            ? 'bg-[#e3c38f]/12 text-[#edd2a4] hover:bg-[#e3c38f]/20 border border-[#e3c38f]/28'
                            : pill.id === 'rejected'
                              ? 'bg-[#dfb0b3]/10 text-[#dfb0b3] hover:bg-[#dfb0b3]/18 border border-[#dfb0b3]/25'
                              : 'bg-white/8 text-[#a198ac] hover:text-[#e4dfe9]';
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setQueueFilter(pill.id)}
                        className={`shrink-0 min-h-[40px] px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isSelected ? activeClass : idleClass
                        }`}
                      >
                        <span>{pill.label}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold font-tabular ${
                            isSelected ? 'bg-[#16141d]/18 text-[#16141d]' : 'bg-white/10 text-current'
                          }`}
                        >
                          {pill.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Google Drive Tiny Cover Art Backup Bar */}
              {(() => {
                const totalWithCover = snapshot.releases.filter(
                  (r) => Boolean(r.coverArtUrl && !r.coverArtUrl.startsWith('/api/art/')),
                ).length;
                const driveBackedCount = snapshot.releases.filter((r) => Boolean(r.driveFileId)).length;
                const missingCount = Math.max(0, totalWithCover - driveBackedCount);
                const isDriveLinked = Boolean(driveConnectedEmail || driveTokenReady);
                return (
                  <div className="yume-card rounded-2xl p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-bold text-[#e4dfe9] flex items-center gap-2">
                          <CloudUpload className="w-4 h-4 text-[#c4d1ca] shrink-0" />
                          <span>Google Drive Cover Backup (160×160 px)</span>
                        </p>
                        <p className="text-[11px] text-[#a198ac]">
                          {driveBusy && driveProgressText
                            ? driveProgressText
                            : isDriveLinked
                              ? `Connected as ${driveConnectedEmail || 'Google Drive'} · ${driveBackedCount}/${totalWithCover} covers backed up`
                              : `${driveBackedCount}/${totalWithCover} covers backed up to Drive · Keeps tiny previews visible even after Cloudflare cleanup.`}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!isDriveLinked ? (
                          <button
                            type="button"
                            disabled={driveBusy}
                            onClick={handleConnectDrive}
                            className="min-h-[40px] rounded-full px-4 py-2 text-xs font-semibold bg-white hover:bg-[#f1eee9] text-[#16141d] inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                          >
                            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/>
                              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.13 0-5.78-2.11-6.73-4.96H1.15v3.15C3.15 21.32 7.22 24 12 24z"/>
                              <path fill="#FBBC05" d="M5.27 14.24c-.25-.72-.39-1.49-.39-2.24s.14-1.52.39-2.24V6.61H1.15C.42 8.09 0 9.77 0 12s.42 3.91 1.15 5.39l4.12-3.15z"/>
                              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.22 0 3.15 2.68 1.15 6.61l4.12 3.15c.95-2.85 3.6-4.96 6.73-4.96z"/>
                            </svg>
                            <span>{driveBusy ? 'Connecting…' : 'Connect Google Drive'}</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={driveBusy}
                              onClick={handleSyncAllCoversToDrive}
                              className="min-h-[40px] rounded-full px-4 py-2 text-xs font-bold bg-[#c4d1ca] text-[#16141d] hover:bg-[#d5e0da] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <CloudUpload className="w-3.5 h-3.5" />
                              <span>
                                {driveBusy
                                  ? 'Syncing…'
                                  : driveLastError
                                    ? 'Retry Sync'
                                    : missingCount > 0
                                      ? `Sync ${missingCount} Missing`
                                      : 'All Synced'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={driveBusy}
                              onClick={handleDisconnectDrive}
                              className="min-h-[40px] rounded-full px-3.5 py-2 text-xs font-semibold bg-white/8 hover:bg-white/14 text-[#a198ac] hover:text-[#e4dfe9] cursor-pointer"
                            >
                              Disconnect
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {driveLastError && (
                      <div className="rounded-xl bg-[#dfb0b3]/10 border border-[#dfb0b3]/25 px-3 py-2 text-[11px] text-[#dfb0b3] leading-relaxed">
                        {driveLastError}
                      </div>
                    )}
                  </div>
                );
              })()}

              {filteredReleases.length === 0 ? (
                <div className="yume-card rounded-[28px] p-10 text-center text-sm text-[#a198ac]">
                  {queueFilter === 'live'
                    ? 'No live releases logged yet.'
                    : queueFilter === 'resubmitted'
                      ? 'No re-submitted releases awaiting review right now.'
                      : queueFilter === 'rejected'
                        ? 'No rejected releases logged yet.'
                        : 'No releases in this queue view.'}
                </div>
              ) : (
                filteredReleases.map((rel) => (
                  <div key={rel.id} className="yume-panel rounded-[26px] sm:rounded-[28px] p-4 sm:p-6 grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6">
                    {/* Left metadata & tracklist */}
                    <div className="xl:col-span-7 space-y-4 min-w-0">
                      <div className="flex items-start gap-3.5 sm:gap-4">
                        <CoverArt
                          src={rel.coverArtUrl}
                          thumbnailUrl={rel.thumbnailUrl}
                          fallbackUrl={rel.thumbnailFallbackUrl}
                          alt={rel.releaseName}
                          className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl shrink-0"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-lg sm:text-xl font-bold text-[#e4dfe9] leading-tight">{rel.releaseName}</h3>
                            <StatusBadge status={rel.status} resubmitted={rel.resubmitted} />
                            {rel.resubmitted && rel.status !== 'Submitted' && rel.status !== 'Rejected' && rel.status !== 'Live' && (
                              <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[#b1a2c9]/22 text-[#e4dfe9] border border-[#b1a2c9]/50 whitespace-nowrap shrink-0">
                                Re-Submitted
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-[#cfa7b8]">{rel.mainArtist}</p>
                          <p className="text-xs text-[#a198ac]">
                            {rel.releaseType} · {rel.labelName} · Release {formatDate(rel.releaseDate)}
                            {rel.resubmitted && rel.resubmittedAt ? ` · Re-submitted ${formatDate(rel.resubmittedAt)}` : ''}
                          </p>
                          <p className="text-xs text-[#a198ac]/80 truncate">
                            {rel.cLine} / {rel.pLine}
                          </p>
                          {rel.pearCoverReview && (
                            <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                              {rel.pearCoverReview.source === 'manual-fallback' ? (
                                <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold bg-[#e3c38f]/18 border border-[#e3c38f]/45 text-[#edd2a4]">
                                  <PearMark className="w-3 h-3" />
                                  <span>Manual Cover Review Requested</span>
                                </span>
                              ) : (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold border ${
                                    rel.pearCoverReview.aiGeneratedLikelihood === 'likely_ai'
                                      ? 'bg-[#e3c38f]/15 border-[#e3c38f]/40 text-[#edd2a4]'
                                      : rel.pearCoverReview.aiGeneratedLikelihood === 'likely_human'
                                        ? 'bg-[#c4d1ca]/14 border-[#c4d1ca]/35 text-[#c4d1ca]'
                                        : 'bg-white/8 border-white/15 text-[#d6cde0]'
                                  }`}
                                >
                                  <PearMark className="w-3 h-3" />
                                  <span>
                                    {rel.pearCoverReview.aiGeneratedLikelihood === 'likely_ai'
                                      ? `AI-Generated (${rel.pearCoverReview.aiConfidence ?? 0}%)`
                                      : rel.pearCoverReview.aiGeneratedLikelihood === 'likely_human'
                                        ? `Human-Made (${rel.pearCoverReview.aiConfidence ?? 0}%)`
                                        : `AI Uncertain (${rel.pearCoverReview.aiConfidence ?? 0}%)`}
                                  </span>
                                </span>
                              )}
                              {!rel.pearCoverReview.approved && (
                                <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold bg-[#d49a9e]/15 border border-[#d49a9e]/35 text-[#dfb0b3]">
                                  Cover Flagged
                                </span>
                              )}
                              {rel.pearCoverReview.aiSignals?.[0] && (
                                <span className="text-[#a198ac] truncate max-w-[300px]" title={rel.pearCoverReview.aiSignals.join(' · ')}>
                                  {rel.pearCoverReview.aiSignals[0]}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="divide-y divide-white/8 border-y border-white/10">
                        {rel.tracks.map((t, i) => (
                          <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                            <div className="min-w-0">
                              <span className="text-[#a198ac] font-tabular mr-2">{i + 1}.</span>
                              <span className="font-semibold text-[#e4dfe9]">{t.trackName}</span>
                              {t.crbtCut && (
                                <span className="ml-2 font-mono text-[#cfa7b8]">
                                  CRBT {t.crbtCut}
                                </span>
                              )}
                              <span className="ml-2 font-mono text-[#c4d1ca]">
                                {t.isrc || <span className="font-sans text-[#a198ac]">No ISRC yet</span>}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              {t.audioUrl && (() => {
                                const audioDl = buildAssetDownloadUrl(
                                  t.audioUrl,
                                  t.audioFileName,
                                  t.trackName || 'audio-master',
                                );
                                return (
                                  <a
                                    href={audioDl.href}
                                    download={audioDl.fileName}
                                    rel="noopener noreferrer"
                                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 bg-white/10 hover:bg-white/16 text-[#e4dfe9]"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Audio</span>
                                  </a>
                                );
                              })()}
                              {t.driveLink && (
                                <a
                                  href={t.driveLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 bg-white/10 hover:bg-white/16 text-[#cfa7b8]"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Drive</span>
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Right Reviewer Decision Dock */}
                    <div className="xl:col-span-5 rounded-2xl bg-[#14121b]/60 border border-white/10 p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[#e4dfe9]">Reviewer Decision Dock</p>
                        <div className="flex flex-wrap items-center gap-2">
                          {rel.driveFileId ? (
                            <a
                              href={`https://drive.google.com/file/d/${rel.driveFileId}/view`}
                              target="_blank"
                              rel="noreferrer"
                              className="min-h-[42px] sm:min-h-[38px] rounded-full px-3.5 py-1.5 text-[11px] font-semibold bg-[#c4d1ca]/15 border border-[#c4d1ca]/30 text-[#c4d1ca] hover:bg-[#c4d1ca]/25 inline-flex items-center gap-1.5"
                            >
                              <CloudUpload className="w-3.5 h-3.5" />
                              <span>Drive Synced</span>
                            </a>
                          ) : rel.coverArtUrl && !rel.coverArtUrl.startsWith('/api/art/') ? (
                            <button
                              type="button"
                              disabled={driveBusy}
                              onClick={() => handleBackupOneRelease(rel)}
                              className="min-h-[42px] sm:min-h-[38px] rounded-full px-3.5 py-1.5 text-[11px] font-semibold bg-[#c4d1ca]/15 hover:bg-[#c4d1ca]/25 border border-[#c4d1ca]/30 text-[#c4d1ca] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <CloudUpload className="w-3.5 h-3.5" />
                              <span>Sync Drive</span>
                            </button>
                          ) : null}
                          {rel.coverArtUrl && (
                            <button
                              type="button"
                              disabled={pearScanningRelId === rel.id}
                              onClick={() => void handlePearScanRelease(rel)}
                              title="Scan cover art with Pear for AI-generation & compliance rules"
                              className="min-h-[42px] sm:min-h-[38px] rounded-full px-3.5 py-1.5 text-[11px] font-semibold bg-[#e3c38f]/15 hover:bg-[#e3c38f]/25 border border-[#e3c38f]/35 text-[#edd2a4] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <PearMark className={`w-3.5 h-3.5 ${pearScanningRelId === rel.id ? 'animate-pulse' : ''}`} />
                              <span>
                                {pearScanningRelId === rel.id
                                  ? 'Scanning…'
                                  : rel.pearCoverReview
                                    ? 'Re-scan AI'
                                    : 'Pear Scan'}
                              </span>
                            </button>
                          )}
                          {rel.coverArtUrl && (
                            <button
                              type="button"
                              onClick={() => downloadCover(rel)}
                              className="min-h-[42px] sm:min-h-[38px] rounded-full px-3.5 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/16 text-[#e4dfe9] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Cover</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openSpecs(rel)}
                            className="min-h-[42px] sm:min-h-[38px] rounded-full px-3.5 py-1.5 text-[11px] font-semibold bg-[#4b3f5e]/45 hover:bg-[#4b3f5e]/65 text-[#e4dfe9] cursor-pointer"
                          >
                            Full Specs
                          </button>
                        </div>
                      </div>

                      {(() => {
                        const draftFeedback = feedbackDrafts[rel.id] ?? rel.reviewerFeedback ?? '';
                        const hasRejectionReason = draftFeedback.trim().length >= 3;
                        return (
                          <>
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium text-[#a198ac]">
                                  Feedback / Rejection Reason
                                </span>
                                <span
                                  className={
                                    hasRejectionReason
                                      ? 'font-semibold text-[#c4d1ca]'
                                      : 'font-semibold text-[#dfb0b3]'
                                  }
                                >
                                  {hasRejectionReason ? 'Ready for decision' : 'Required to reject'}
                                </span>
                              </div>
                              <textarea
                                rows={3}
                                value={draftFeedback}
                                onChange={(e) =>
                                  setFeedbackDrafts((d) => ({ ...d, [rel.id]: e.target.value }))
                                }
                                placeholder="Enter feedback or exact rejection reason (required before rejecting)..."
                                className="w-full yume-input rounded-xl px-3 py-2 text-xs resize-none"
                              />
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                onClick={() => decideRelease(rel, 'Processing')}
                                className={`min-h-[42px] rounded-full px-4 py-2 text-xs font-bold whitespace-nowrap inline-flex items-center justify-center transition cursor-pointer bg-[#e3c38f]/20 border text-[#edd2a4] hover:bg-[#e3c38f]/30 ${
                                  rel.status === 'Processing'
                                    ? 'border-[#edd2a4] ring-1 ring-[#edd2a4]/40'
                                    : 'border-[#e3c38f]/40'
                                }`}
                              >
                                Processing
                              </button>
                              <button
                                type="button"
                                onClick={() => decideRelease(rel, 'Approved')}
                                className={`min-h-[42px] rounded-full px-4 py-2 text-xs font-bold whitespace-nowrap inline-flex items-center justify-center transition cursor-pointer bg-[#cfa7b8] text-[#16141d] hover:brightness-105 ${
                                  rel.status === 'Approved' ? 'ring-2 ring-white/40' : ''
                                }`}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => decideRelease(rel, 'Live')}
                                className={`min-h-[42px] rounded-full px-4 py-2 text-xs font-bold whitespace-nowrap inline-flex items-center justify-center transition cursor-pointer bg-[#c4d1ca] text-[#16141d] hover:brightness-105 ${
                                  rel.status === 'Live' ? 'ring-2 ring-white/40' : ''
                                }`}
                              >
                                Ship Live
                              </button>
                              <button
                                type="button"
                                disabled={!hasRejectionReason}
                                title={
                                  hasRejectionReason
                                    ? 'Reject this release with the entered reason'
                                    : 'Enter a rejection reason above first'
                                }
                                onClick={() => decideRelease(rel, 'Rejected')}
                                className={`min-h-[42px] rounded-full px-4 py-2 text-xs font-bold whitespace-nowrap inline-flex items-center justify-center transition cursor-pointer bg-[#d49a9e]/20 border text-[#dfb0b3] hover:bg-[#d49a9e]/30 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#d49a9e]/20 ${
                                  rel.status === 'Rejected'
                                    ? 'border-[#dfb0b3] ring-1 ring-[#dfb0b3]/40'
                                    : 'border-[#d49a9e]/40'
                                }`}
                              >
                                Reject
                              </button>
                            </div>
                          </>
                        );
                      })()}

                      {rel.status === 'Rejected' && (
                        <div className="pt-2 border-t border-white/8">
                          {confirmDeleteRelId === rel.id ? (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <span className="text-xs text-[#dfb0b3] font-medium">
                                Delete permanently (R2 + DB)?
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={deletingRelId === rel.id}
                                  onClick={() => setConfirmDeleteRelId(null)}
                                  className="flex-1 sm:flex-initial min-h-[40px] rounded-full px-3.5 py-1.5 text-xs font-semibold bg-white/8 text-[#a198ac] hover:text-[#e4dfe9] cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingRelId === rel.id}
                                  onClick={() => void deleteRejectedRelease(rel)}
                                  className="flex-1 sm:flex-initial min-h-[40px] rounded-full px-3.5 py-1.5 text-xs font-bold bg-[#d49a9e] text-[#16141d] hover:brightness-105 cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{deletingRelId === rel.id ? 'Deleting...' : 'Confirm'}</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRelId(rel.id)}
                              className="w-full min-h-[44px] rounded-full py-2.5 text-xs font-semibold bg-[#d49a9e]/12 hover:bg-[#d49a9e]/22 border border-[#d49a9e]/35 text-[#dfb0b3] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Rejected Release (Cloud + DB)</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 2. MEMBERS & ACCESS */}
          {activeTab === 'members' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <div className="xl:col-span-8 space-y-4">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search Free & Pro members by name or email..."
                    className="w-full yume-input rounded-full pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-3">
                  {snapshot.users
                    .filter((u) => {
                      const q = memberSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        u.stageName.toLowerCase().includes(q) ||
                        u.name.toLowerCase().includes(q) ||
                        u.email.toLowerCase().includes(q)
                      );
                    })
                    .map((u) => {
                      const planCfg = getPlanConfig(u.plan);
                      return (
                        <div key={u.id} className="yume-card rounded-[24px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-display text-base font-bold text-[#e4dfe9]">{u.stageName}</p>
                              <StatusBadge status={u.status} />
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  planCfg.tier === 'Pro'
                                    ? 'bg-[#c4d1ca] text-[#16141d]'
                                    : 'bg-white/10 text-[#a198ac]'
                                }`}
                              >
                                {planCfg.shortLabel} · {planCfg.releaseDays}d · {planCfg.royaltyPercent}%
                              </span>
                            </div>
                            <p className="text-xs text-[#a198ac] truncate">{u.email}</p>
                            <p className="text-[11px] text-[#a198ac]/75 font-tabular mt-0.5">
                              {planCfg.label}: {u.planStartDate} → {u.planEndDate}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                            {u.role !== 'admin' && (
                              <div className="inline-flex items-center rounded-full bg-[#14121b]/75 border border-white/10 p-0.5">
                                {(['Free', 'Pro'] as PlanTier[]).map((tier) => (
                                  <button
                                    key={tier}
                                    type="button"
                                    onClick={() => void updateMemberPlan(u, tier)}
                                    title={tier === 'Pro' ? 'Pro: 7-day release · 90% royalty' : 'Free: 10-day release · 70% royalty'}
                                    className={`min-h-[42px] sm:min-h-[34px] rounded-full px-3.5 sm:px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                                      planCfg.tier === tier
                                        ? tier === 'Pro'
                                          ? 'bg-[#c4d1ca] text-[#16141d]'
                                          : 'bg-white/16 text-[#e4dfe9]'
                                        : 'text-[#a198ac] hover:text-[#e4dfe9]'
                                    }`}
                                  >
                                    {tier}
                                  </button>
                                ))}
                              </div>
                            )}
                            {u.status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => updateMemberStatus(u, 'approved')}
                                  className="min-h-[44px] sm:min-h-[38px] rounded-full px-3.5 py-2 text-xs font-bold bg-[#c4d1ca] text-[#16141d] cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateMemberStatus(u, 'rejected')}
                                  className="min-h-[44px] sm:min-h-[38px] rounded-full px-3.5 py-2 text-xs font-bold bg-[#d49a9e]/25 text-[#dfb0b3] cursor-pointer"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMember(u);
                                setMemberEditDraft({
                                  plan: u.plan === 'Pro' ? 'Pro' : 'Free',
                                  planStartDate: u.planStartDate,
                                  planEndDate: u.planEndDate,
                                  status: u.status,
                                  newPassword: '',
                                });
                              }}
                              className="min-h-[44px] sm:min-h-[38px] rounded-full px-3.5 py-2 text-xs font-semibold bg-white/10 hover:bg-white/16 text-[#e4dfe9] cursor-pointer"
                            >
                              Edit
                            </button>
                            {u.role !== 'admin' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onImpersonate(u)}
                                  className="min-h-[44px] sm:min-h-[38px] rounded-full px-3.5 py-2 text-xs font-bold bg-[#cfa7b8] text-[#16141d] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <LogIn className="w-3.5 h-3.5" />
                                  <span>Access</span>
                                </button>
                                {confirmDeleteMemberId === u.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={deletingMemberId === u.id}
                                      onClick={() => void deleteMember(u)}
                                      className="min-h-[44px] sm:min-h-[38px] rounded-full px-3.5 py-2 text-xs font-bold bg-[#d49a9e] text-[#16141d] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>{deletingMemberId === u.id ? 'Removing…' : 'Confirm'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteMemberId(null)}
                                      className="min-h-[44px] sm:min-h-[38px] rounded-full px-3 py-2 text-xs font-semibold bg-white/8 text-[#a198ac] cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteMemberId(u.id)}
                                    title={`Remove ${u.stageName} from database`}
                                    className="min-h-[44px] sm:min-h-[38px] rounded-full px-3.5 py-2 text-xs font-semibold bg-[#d49a9e]/14 hover:bg-[#d49a9e]/25 border border-[#d49a9e]/25 text-[#dfb0b3] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Remove</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Provision new Free or Pro artist account */}
              <form onSubmit={handleProvisionUser} className="xl:col-span-4 yume-panel rounded-[26px] p-4 sm:p-5 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#e4dfe9]">Provision Artist Account</h3>
                <p className="text-xs text-[#a198ac]">Create a pre-approved Free or Pro artist account immediately.</p>
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-[#a198ac]">Select Artist Plan</span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#14121b]/75 border border-white/10">
                    {(['Free', 'Pro'] as PlanTier[]).map((tier) => {
                      const cfg = getPlanConfig(tier);
                      const active = newUserForm.plan === tier;
                      return (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setNewUserForm((f) => ({ ...f, plan: tier }))}
                          className={`rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                            active
                              ? tier === 'Pro'
                                ? 'bg-[#c4d1ca] text-[#16141d]'
                                : 'bg-[#cfa7b8] text-[#16141d]'
                              : 'text-[#a198ac] hover:text-[#e4dfe9]'
                          }`}
                        >
                          <span className="block text-xs font-bold">{cfg.label}</span>
                          <span className={`block text-[10px] ${active ? 'text-[#16141d]/80' : 'text-[#a198ac]/75'}`}>
                            {cfg.releaseDays}d · {cfg.royaltyPercent}% royalty
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Full Legal Name"
                  value={newUserForm.name}
                  onChange={(e) => setNewUserForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Artist / Stage Name"
                  value={newUserForm.stageName}
                  onChange={(e) => setNewUserForm((f) => ({ ...f, stageName: e.target.value }))}
                  className="w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                />
                <input
                  type="email"
                  required
                  placeholder="Email Address"
                  value={newUserForm.email}
                  onChange={(e) => setNewUserForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Temporary Password"
                  value={newUserForm.password}
                  onChange={(e) => setNewUserForm((f) => ({ ...f, password: e.target.value }))}
                  className="w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="text-[11px] font-medium text-[#a198ac]">Plan Start</span>
                    <input
                      type="date"
                      value={newUserForm.planStartDate}
                      onChange={(e) => setNewUserForm((f) => ({ ...f, planStartDate: e.target.value }))}
                      className="mt-1 w-full yume-input rounded-xl px-2.5 py-2.5 text-xs font-tabular"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-[#a198ac]">Plan End</span>
                    <input
                      type="date"
                      value={newUserForm.planEndDate}
                      onChange={(e) => setNewUserForm((f) => ({ ...f, planEndDate: e.target.value }))}
                      className="mt-1 w-full yume-input rounded-xl px-2.5 py-2.5 text-xs font-tabular"
                    />
                  </label>
                </div>
                <button type="submit" className="w-full min-h-[46px] yume-cta rounded-full py-2.5 text-sm font-bold cursor-pointer">
                  Create Pre-Approved Account
                </button>
              </form>
            </div>
          )}

          {/* 3. OAC REQUESTS */}
          {activeTab === 'oac' && (
            <div className="space-y-4">
              {snapshot.oacRequests.length === 0 ? (
                <div className="yume-card rounded-[26px] p-10 text-center text-sm text-[#a198ac]">
                  No OAC verification applications submitted.
                </div>
              ) : (
                snapshot.oacRequests.map((o) => (
                  <div key={o.id} className="yume-panel rounded-[26px] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-lg font-bold text-[#e4dfe9]">{o.artistName}</h3>
                        <StatusBadge status={o.status} />
                      </div>
                      <p className="text-xs text-[#a198ac]">Legal Name: {o.legalName} · {formatDate(o.createdAt)}</p>
                      <div className="flex flex-wrap gap-3 text-xs pt-1">
                        <a href={o.spotifyUrl} target="_blank" rel="noreferrer" className="text-[#c4d1ca] hover:underline inline-flex items-center gap-1">
                          Spotify <ExternalLink className="w-3 h-3" />
                        </a>
                        <a href={o.youtubeUrl} target="_blank" rel="noreferrer" className="text-[#cfa7b8] hover:underline inline-flex items-center gap-1">
                          YouTube <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 md:flex items-center gap-2 w-full md:w-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => decideOac(o.id, 'Approved')}
                        className="min-h-[44px] rounded-full px-4 py-2 text-xs font-bold bg-[#c4d1ca] text-[#16141d] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Confirm</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => decideOac(o.id, 'Rejected')}
                        className="min-h-[44px] rounded-full px-4 py-2 text-xs font-bold bg-[#d49a9e]/25 border border-[#d49a9e]/40 text-[#dfb0b3] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Deny</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 3B. SPOTIFY PROFILE MAPPING REQUESTS */}
          {activeTab === 'spotify-mapping' && (() => {
            const q = spotifySearch.trim().toLowerCase();
            const filteredMappings = spotifyMappings.filter((m) => {
              if (spotifyFilter !== 'All' && m.status !== spotifyFilter) return false;
              if (!q) return true;
              return (
                m.songName.toLowerCase().includes(q) ||
                m.artistName.toLowerCase().includes(q) ||
                m.isrc.toLowerCase().includes(q) ||
                m.registeredEmail.toLowerCase().includes(q)
              );
            });
            return (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                  {(['All', 'Pending', 'Approved', 'Rejected'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSpotifyFilter(st)}
                      className={`shrink-0 min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold cursor-pointer ${
                        spotifyFilter === st ? 'bg-[#cfa7b8] text-[#16141d]' : 'bg-white/8 text-[#a198ac] hover:text-[#e4dfe9]'
                      }`}
                    >
                      {st === 'Approved' ? 'Mapped' : st}
                    </button>
                  ))}
                </div>
                <div className="relative sm:w-64">
                  <Search className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={spotifySearch}
                    onChange={(e) => setSpotifySearch(e.target.value)}
                    placeholder="Search song, artist, ISRC..."
                    className="w-full yume-input rounded-full pl-10 pr-4 py-2 text-sm"
                  />
                </div>
              </div>

              {filteredMappings.length === 0 ? (
                <div className="yume-card rounded-[26px] p-10 text-center text-sm text-[#a198ac]">
                  {spotifyMappings.length === 0
                    ? 'No Spotify Profile Mapping requests submitted yet.'
                    : 'No Spotify Profile Mapping requests match this filter.'}
                </div>
              ) : (
                filteredMappings.map((m) => {
                  const isSafeSongUrl = /^https?:\/\/[^\s]+$/i.test(m.songUrl.trim());
                  const isSafeArtistUrl = /^https?:\/\/[^\s]+$/i.test(m.spotifyArtistUrl.trim());
                  return (
                    <div key={m.id} className="yume-panel rounded-[26px] p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-lg font-bold text-[#e4dfe9]">{m.songName}</h3>
                            <StatusBadge status={m.status} />
                          </div>
                          <p className="text-xs text-[#cfa7b8] mt-0.5">
                            {m.artistName} · {m.registeredEmail} · {formatDate(m.createdAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              [
                                `Song Name: ${m.songName}`,
                                `Artist Name: ${m.artistName}`,
                                `Registered Email: ${m.registeredEmail}`,
                                `ISRC: ${m.isrc}`,
                                `Song URL: ${m.songUrl}`,
                                `Spotify Artist URL: ${m.spotifyArtistUrl}`,
                              ].join('\n'),
                              `${m.songName} mapping details`,
                            )
                          }
                          className="min-h-[42px] sm:min-h-[38px] rounded-full px-3.5 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/16 text-[#e4dfe9] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy All</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                        <div className="rounded-xl bg-[#14121b]/60 border border-white/8 p-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">ISRC</p>
                            <p className="font-mono text-[#c4d1ca] font-bold mt-0.5">{m.isrc}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(m.isrc, 'ISRC')}
                            className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#e4dfe9] cursor-pointer shrink-0"
                            aria-label="Copy ISRC"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="rounded-xl bg-[#14121b]/60 border border-white/8 p-3 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">Song URL (Spotify)</p>
                            <p className="text-[#e4dfe9] truncate mt-0.5">{m.songUrl}</p>
                          </div>
                          {isSafeSongUrl && (
                            <a
                              href={m.songUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#c4d1ca] shrink-0"
                              aria-label="Open Spotify Song URL"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>

                        <div className="rounded-xl bg-[#14121b]/60 border border-white/8 p-3 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">Spotify Artist Profile</p>
                            <p className="text-[#cfa7b8] truncate mt-0.5">{m.spotifyArtistUrl}</p>
                          </div>
                          {isSafeArtistUrl ? (
                            <a
                              href={m.spotifyArtistUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#cfa7b8] shrink-0"
                              aria-label="Open Spotify Artist URL"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => copyText(m.spotifyArtistUrl, 'Artist Profile instruction')}
                              className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#e4dfe9] cursor-pointer shrink-0"
                              aria-label="Copy instruction"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          value={spotifyNoteDrafts[m.id] ?? m.adminNote}
                          onChange={(e) =>
                            setSpotifyNoteDrafts((d) => ({ ...d, [m.id]: e.target.value }))
                          }
                          placeholder="Optional admin note for artist..."
                          className="flex-1 yume-input rounded-full px-4 py-2.5 text-sm"
                        />
                        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => decideSpotifyMapping(m.id, 'Approved')}
                            className="min-h-[44px] rounded-full px-4 py-2 text-xs font-bold bg-[#c4d1ca] text-[#16141d] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Mark Mapped</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => decideSpotifyMapping(m.id, 'Rejected')}
                            className="min-h-[44px] rounded-full px-4 py-2 text-xs font-bold bg-[#d49a9e]/25 border border-[#d49a9e]/40 text-[#dfb0b3] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            );
          })()}

          {/* 4. SUPPORT DESK */}
          {activeTab === 'support' && (
            <div className="space-y-4">
              {snapshot.tickets.map((t) => (
                <div key={t.id} className="yume-panel rounded-[26px] p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-bold text-[#e4dfe9]">{t.subject}</h3>
                      <p className="text-xs text-[#a198ac] break-words">
                        {t.artistName} ({t.artistEmail}) · {t.category} · {formatDate(t.createdAt)}
                      </p>
                    </div>
                    <StatusBadge status={t.status} />
                  </div>
                  <p className="text-sm text-[#e4dfe9]/90 leading-relaxed">{t.message}</p>
                  <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                    <input
                      type="text"
                      value={replyDrafts[t.id] ?? t.adminReply}
                      onChange={(e) => setReplyDrafts((r) => ({ ...r, [t.id]: e.target.value }))}
                      placeholder="Write admin reply..."
                      className="flex-1 yume-input rounded-full px-4 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => resolveTicket(t.id, 'Resolved')}
                      className="w-full sm:w-auto min-h-[44px] yume-cta rounded-full px-5 py-2.5 text-xs font-bold cursor-pointer inline-flex items-center justify-center"
                    >
                      Reply & Resolve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 5. PAYOUT LEDGER */}
          {activeTab === 'payouts' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                {(['Pending', 'Approved', 'Rejected'] as const).map((st) => {
                  const totals = payoutTotals(st);
                  return (
                    <div key={st} className="yume-card rounded-[24px] p-4">
                      <p className="text-xs text-[#a198ac]">{st === 'Rejected' ? 'Declined' : st} Total</p>
                      <p className="mt-1 font-display text-xl font-extrabold text-[#e4dfe9] font-tabular">
                        {formatCurrency(totals.inr, 'INR')}
                      </p>
                      <p className="text-xs text-[#cfa7b8] font-tabular">
                        {formatCurrency(totals.usd, 'USD')}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {(['All', 'Pending', 'Approved', 'Rejected'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setPayoutFilter(tab)}
                    className={`shrink-0 min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold cursor-pointer ${
                      payoutFilter === tab ? 'bg-[#cfa7b8] text-[#16141d]' : 'bg-white/8 text-[#a198ac]'
                    }`}
                  >
                    {tab === 'Rejected' ? 'Declined' : tab}
                  </button>
                ))}
              </div>

              {/* Mobile Payout Cards */}
              <div className="md:hidden space-y-3">
                {filteredPayouts.map((p) => {
                  const draft = payoutMeta[p.id] || {
                    tx: p.transactionId,
                    remark: p.adminRemark,
                  };
                  return (
                    <div key={p.id} className="yume-panel rounded-[24px] p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display text-base font-bold text-[#e4dfe9] truncate">{p.artistName}</p>
                          <p className="text-[11px] text-[#a198ac]">{formatDate(p.createdAt)}</p>
                        </div>
                        <StatusBadge status={p.status} />
                      </div>

                      <div className="rounded-xl bg-[#14121b]/60 border border-white/8 p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-[#e4dfe9]">{p.method}</p>
                          <p className="text-xs text-[#a198ac] break-all">
                            {p.method === 'UPI'
                              ? p.details.upiId
                              : `${p.details.bankName} · ${p.details.accountNumber} (${p.details.ifscCode})`}
                          </p>
                        </div>
                        <p className="font-display text-lg font-extrabold text-[#c4d1ca] font-tabular shrink-0">
                          {formatCurrency(p.amount, p.currency)}
                        </p>
                      </div>

                      <div className="space-y-2">
                        <input
                          type="text"
                          value={draft.tx}
                          onChange={(e) =>
                            setPayoutMeta((m) => ({
                              ...m,
                              [p.id]: { ...draft, tx: e.target.value },
                            }))
                          }
                          placeholder="UTR / Reference ID"
                          className="w-full yume-input rounded-xl px-3.5 py-2 text-xs font-mono"
                        />
                        <input
                          type="text"
                          value={draft.remark}
                          onChange={(e) =>
                            setPayoutMeta((m) => ({
                              ...m,
                              [p.id]: { ...draft, remark: e.target.value },
                            }))
                          }
                          placeholder="Admin remark..."
                          className="w-full yume-input rounded-xl px-3.5 py-2 text-xs"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => decidePayout(p.id, 'Approved')}
                          className="min-h-[44px] rounded-full px-3 py-2 text-xs font-bold bg-[#c4d1ca] text-[#16141d] cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => decidePayout(p.id, 'Rejected')}
                          className="min-h-[44px] rounded-full px-3 py-2 text-xs font-bold bg-[#d49a9e]/25 text-[#dfb0b3] cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Payout Table */}
              <div className="hidden md:block yume-panel rounded-[26px] p-4 overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[780px]">
                  <thead>
                    <tr className="border-b border-white/10 text-[#a198ac]">
                      <th className="py-2 pr-3">Artist</th>
                      <th className="py-2 pr-3">Method / Details</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">UTR / Remarks</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {filteredPayouts.map((p) => {
                      const draft = payoutMeta[p.id] || {
                        tx: p.transactionId,
                        remark: p.adminRemark,
                      };
                      return (
                        <tr key={p.id}>
                          <td className="py-3 pr-3">
                            <p className="font-semibold text-[#e4dfe9]">{p.artistName}</p>
                            <p className="text-[11px] text-[#a198ac]">{formatDate(p.createdAt)}</p>
                          </td>
                          <td className="py-3 pr-3 text-[#a198ac]">
                            <p className="text-[#e4dfe9] font-medium">{p.method}</p>
                            <p className="text-[11px]">
                              {p.method === 'UPI'
                                ? p.details.upiId
                                : `${p.details.bankName} · ${p.details.accountNumber} (${p.details.ifscCode})`}
                            </p>
                          </td>
                          <td className="py-3 pr-3 font-mono font-bold text-[#c4d1ca] font-tabular">
                            {formatCurrency(p.amount, p.currency)}
                          </td>
                          <td className="py-3 pr-3"><StatusBadge status={p.status} /></td>
                          <td className="py-3 pr-3 space-y-1.5">
                            <input
                              type="text"
                              value={draft.tx}
                              onChange={(e) =>
                                setPayoutMeta((m) => ({
                                  ...m,
                                  [p.id]: { ...draft, tx: e.target.value },
                                }))
                              }
                              placeholder="UTR / Ref ID"
                              className="w-36 yume-input rounded-lg px-2.5 py-1 text-[11px] font-mono"
                            />
                            <input
                              type="text"
                              value={draft.remark}
                              onChange={(e) =>
                                setPayoutMeta((m) => ({
                                  ...m,
                                  [p.id]: { ...draft, remark: e.target.value },
                                }))
                              }
                              placeholder="Remark"
                              className="w-36 yume-input rounded-lg px-2.5 py-1 text-[11px] block"
                            />
                          </td>
                          <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => decidePayout(p.id, 'Approved')}
                              className="rounded-full px-3 py-1 text-[11px] font-bold bg-[#c4d1ca] text-[#16141d] cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => decidePayout(p.id, 'Rejected')}
                              className="rounded-full px-3 py-1 text-[11px] font-bold bg-[#d49a9e]/25 text-[#dfb0b3] cursor-pointer"
                            >
                              Decline
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. POST ROYALTIES */}
          {activeTab === 'royalties' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <form onSubmit={handlePostRoyalty} className="xl:col-span-7 yume-panel rounded-[26px] sm:rounded-[28px] p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#e4dfe9]">Post Monthly Statement</h3>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#14121b]/70 border border-white/10">
                    {(['INR', 'USD'] as const).map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setRoyaltyCurrency(code)}
                        className={`min-h-[36px] px-3.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                          royaltyCurrency === code ? 'bg-[#c4d1ca] text-[#16141d]' : 'text-[#a198ac]'
                        }`}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Artist Account</span>
                  <select
                    value={royaltyUserId}
                    onChange={(e) => {
                      setRoyaltyUserId(e.target.value);
                      setRoyaltyReleaseId('');
                    }}
                    className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                  >
                    {artistUsers.map((u) => {
                      const cfg = getPlanConfig(u.plan);
                      return (
                        <option key={u.id} value={u.id}>
                          {u.stageName} ({u.email}) — {cfg.shortLabel} ({cfg.royaltyPercent}%)
                        </option>
                      );
                    })}
                  </select>
                  {selectedArtistForRoyalty && (
                    <span className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#c4d1ca]">
                      {selectedArtistPlan.label} · {selectedArtistPlan.royaltyText} · {selectedArtistPlan.releaseTimeText}
                    </span>
                  )}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-xs font-medium text-[#a198ac]">Release (Optional Select)</span>
                    <select
                      value={royaltyReleaseId}
                      onChange={(e) => {
                        setRoyaltyReleaseId(e.target.value);
                        const match = artistReleasesForRoyalty.find((r) => r.id === e.target.value);
                        if (match) setRoyaltyReleaseName(match.releaseName);
                      }}
                      className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                    >
                      <option value="">Custom title...</option>
                      {artistReleasesForRoyalty.map((r) => (
                        <option key={r.id} value={r.id}>{r.releaseName}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[#a198ac]">Statement Month</span>
                    <input
                      type="month"
                      value={royaltyMonth}
                      onChange={(e) => setRoyaltyMonth(e.target.value)}
                      className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm font-tabular"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-xs font-medium text-[#a198ac]">Release Name *</span>
                    <input
                      type="text"
                      required
                      value={royaltyReleaseName}
                      onChange={(e) => setRoyaltyReleaseName(e.target.value)}
                      placeholder="Midnight Lipstick"
                      className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[#a198ac]">Amount ({royaltyCurrency}) *</span>
                    <input
                      type="number"
                      required
                      step="0.01"
                      min="0"
                      value={royaltyAmount}
                      onChange={(e) => setRoyaltyAmount(e.target.value)}
                      placeholder={royaltyCurrency === 'INR' ? '12500.00' : '145.50'}
                      className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm font-mono font-tabular"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={royaltyNote}
                  onChange={(e) => setRoyaltyNote(e.target.value)}
                  placeholder="Optional statement note"
                  className="w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                />
                <button type="submit" className="w-full sm:w-auto min-h-[46px] yume-cta rounded-full px-6 py-3 text-sm font-bold cursor-pointer">
                  Post Statement Entry
                </button>
              </form>

              {/* Live preview card */}
              <div className="xl:col-span-5 yume-card rounded-[24px] sm:rounded-[28px] p-4 sm:p-6 space-y-4">
                <p className="text-xs font-semibold text-[#cfa7b8]">Live Statement Entry Preview</p>
                <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-5 space-y-2">
                  <p className="text-xs text-[#a198ac]">{formatMonth(royaltyMonth)}</p>
                  <p className="font-display text-xl font-bold text-[#e4dfe9]">
                    {royaltyReleaseName || 'Release Title'}
                  </p>
                  <p className="text-xs text-[#a198ac]">
                    For: {selectedArtistForRoyalty?.stageName || 'Select Artist'}
                    {selectedArtistForRoyalty ? ` · ${selectedArtistPlan.label} (${selectedArtistPlan.royaltyPercent}%)` : ''}
                  </p>
                  <p className="pt-3 font-display text-3xl font-extrabold text-[#c4d1ca] font-tabular">
                    {formatCurrency(Number(royaltyAmount || 0), royaltyCurrency)}
                  </p>
                  {royaltyNote && <p className="text-xs text-[#a198ac] pt-1">{royaltyNote}</p>}
                </div>
              </div>
            </div>
          )}

          {/* 7. BROADCASTS */}
          {activeTab === 'broadcasts' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <div className="xl:col-span-7 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#e4dfe9]">Dispatched Notifications</h3>
                {snapshot.broadcasts.map((b) => (
                  <div key={b.id} className="yume-card rounded-[24px] p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-[#e4dfe9]">{b.title}</p>
                          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${severityClasses(b.severity)}`}>
                            {b.severity}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#a198ac]">
                          Target: {b.targetName} · {formatDate(b.createdAt)}
                        </p>
                      </div>
                      {confirmDeleteBrd === b.id ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDeleteBroadcast(b.id)}
                            className="min-h-[38px] rounded-full px-3 py-1.5 text-xs font-bold bg-[#d49a9e] text-[#16141d] cursor-pointer"
                          >
                            Confirm Recall
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBrd(null)}
                            className="min-h-[38px] rounded-full px-2.5 py-1.5 text-xs text-[#a198ac] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBrd(b.id)}
                          className="w-11 h-11 sm:w-8 sm:h-8 shrink-0 rounded-full bg-white/8 hover:bg-[#d49a9e]/20 flex items-center justify-center text-[#a198ac] hover:text-[#dfb0b3] cursor-pointer"
                          aria-label="Recall broadcast"
                        >
                          <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-[#a198ac] leading-relaxed">{b.message}</p>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendBroadcast} className="xl:col-span-5 yume-panel rounded-[26px] sm:rounded-[28px] p-4 sm:p-5 space-y-4">
                <h3 className="font-display text-lg font-bold text-[#e4dfe9]">Broadcast Composer</h3>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Target Audience</span>
                  <select
                    value={brdTarget}
                    onChange={(e) => setBrdTarget(e.target.value)}
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    <option value="ALL">Everyone (All Artists)</option>
                    {artistUsers.map((u) => (
                      <option key={u.id} value={u.id}>{u.stageName} ({u.email})</option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['Info', 'Success', 'Warning', 'Critical'] as BroadcastSeverity[]).map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setBrdSeverity(sev)}
                      className={`min-h-[40px] py-2 rounded-full text-xs font-semibold cursor-pointer ${
                        brdSeverity === sev ? 'bg-[#cfa7b8] text-[#16141d]' : 'bg-white/8 text-[#a198ac]'
                      }`}
                    >
                      {sev}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  value={brdTitle}
                  onChange={(e) => setBrdTitle(e.target.value)}
                  placeholder="Headline"
                  className="w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                />
                <textarea
                  rows={4}
                  required
                  value={brdMessage}
                  onChange={(e) => setBrdMessage(e.target.value)}
                  placeholder="Announcement text..."
                  className="w-full yume-input rounded-xl px-3.5 py-2.5 text-sm resize-none"
                />
                <button
                  type="submit"
                  className="w-full min-h-[46px] yume-cta rounded-full py-2.5 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Dispatch Broadcast</span>
                </button>
              </form>
            </div>
          )}

          {/* 8. C & P LINE TAGS */}
          {activeTab === 'cp-lines' && (
            <div className="space-y-4">
              <div className="relative max-w-md">
                <Search className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={cpSearch}
                  onChange={(e) => setCpSearch(e.target.value)}
                  placeholder="Search members..."
                  className="w-full yume-input rounded-full pl-10 pr-4 py-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {artistUsers
                  .filter((u) => {
                    const q = cpSearch.trim().toLowerCase();
                    if (!q) return true;
                    return u.stageName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
                  })
                  .map((u) => {
                    const draft = cpDrafts[u.id] || {
                      c: u.authorizedCLines.join('\n'),
                      p: u.authorizedPLines.join('\n'),
                    };
                    return (
                      <div key={u.id} className="yume-panel rounded-[26px] p-4 sm:p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-display text-base font-bold text-[#e4dfe9] truncate">{u.stageName}</p>
                            <p className="text-xs text-[#a198ac] truncate">{u.email}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => saveCpLines(u)}
                            className="min-h-[40px] shrink-0 yume-cta rounded-full px-4 py-2 text-xs font-bold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                        <label className="block">
                          <span className="text-[11px] text-[#cfa7b8] font-semibold">Allowed C-Lines (one per line)</span>
                          <textarea
                            rows={2}
                            value={draft.c}
                            onChange={(e) =>
                              setCpDrafts((m) => ({ ...m, [u.id]: { ...draft, c: e.target.value } }))
                            }
                            placeholder="© 2026 Artist Label"
                            className="mt-1 w-full yume-input rounded-xl px-3 py-2 text-xs resize-none"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] text-[#c4d1ca] font-semibold">Allowed P-Lines (one per line)</span>
                          <textarea
                            rows={2}
                            value={draft.p}
                            onChange={(e) =>
                              setCpDrafts((m) => ({ ...m, [u.id]: { ...draft, p: e.target.value } }))
                            }
                            placeholder="℗ 2026 Artist Label"
                            className="mt-1 w-full yume-input rounded-xl px-3 py-2 text-xs resize-none"
                          />
                        </label>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* 9. IMPRINT LABELS */}
          {activeTab === 'labels' && (
            <div className="space-y-4">
              <form onSubmit={handleAddLabel} className="yume-panel rounded-[26px] p-4 sm:p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                <input
                  type="text"
                  required
                  value={newLabelName}
                  onChange={(e) => setNewLabelName(e.target.value)}
                  placeholder="New imprint label name..."
                  className="flex-1 w-full yume-input rounded-full px-4 py-2.5 text-sm"
                />
                <label className="min-h-[40px] inline-flex items-center gap-2 text-xs text-[#a198ac] whitespace-nowrap cursor-pointer px-1">
                  <input
                    type="checkbox"
                    checked={newLabelGlobal}
                    onChange={(e) => setNewLabelGlobal(e.target.checked)}
                    className="w-4 h-4 accent-[#cfa7b8]"
                  />
                  <span>Global label</span>
                </label>
                <button type="submit" className="w-full sm:w-auto min-h-[44px] yume-cta rounded-full px-5 py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer">
                  <Plus className="w-4 h-4" />
                  <span>Add Label</span>
                </button>
              </form>
              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={labelSearch}
                  onChange={(e) => setLabelSearch(e.target.value)}
                  placeholder="Search labels..."
                  className="w-full yume-input rounded-full pl-10 pr-4 py-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {snapshot.labels
                  .filter((l) => l.name.toLowerCase().includes(labelSearch.toLowerCase()))
                  .map((l) => (
                    <div key={l.id} className="yume-card rounded-[22px] p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[#e4dfe9] truncate">{l.name}</p>
                        <p className="text-xs text-[#a198ac]">
                          {l.isGlobal ? 'Global Imprint' : l.ownerName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteLabel(l.id)}
                        className="w-11 h-11 sm:w-8 sm:h-8 shrink-0 rounded-full bg-white/8 hover:bg-[#d49a9e]/20 flex items-center justify-center text-[#a198ac] hover:text-[#dfb0b3] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* 10. ARTISTS DIRECTORY */}
          {activeTab === 'artists' && (
            <div className="space-y-4">
              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={artistDirSearch}
                  onChange={(e) => setArtistDirSearch(e.target.value)}
                  placeholder="Search artists directory..."
                  className="w-full yume-input rounded-full pl-10 pr-4 py-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {snapshot.artists
                  .filter((a) => a.name.toLowerCase().includes(artistDirSearch.toLowerCase()))
                  .map((a) => {
                    const owner = snapshot.users.find((u) => u.id === a.userId);
                    const artistRows = [
                      { label: 'Spotify', value: a.spotifyUrl, isLink: true },
                      { label: 'Apple Music', value: a.appleMusicUrl, isLink: true },
                      { label: 'Instagram', value: a.instagramUrl, isLink: true },
                      { label: 'Default C-Line', value: a.defaultCLine, isLink: false },
                      { label: 'Default P-Line', value: a.defaultPLine, isLink: false },
                    ];
                    const artistAllText = [
                      `Artist: ${a.name}`,
                      `Owner Email: ${owner?.email || '—'}`,
                      `Spotify: ${a.spotifyUrl || '—'}`,
                      `Apple Music: ${a.appleMusicUrl || '—'}`,
                      `Instagram: ${a.instagramUrl || '—'}`,
                      `Default C-Line: ${a.defaultCLine || '—'}`,
                      `Default P-Line: ${a.defaultPLine || '—'}`,
                    ].join('\n');

                    return (
                      <div key={a.id} className="yume-panel rounded-[26px] p-4 sm:p-5 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="font-display text-lg font-bold text-[#e4dfe9] truncate">{a.name}</h3>
                            <p className="text-xs text-[#a198ac] truncate">{owner?.email || 'Unknown owner'}</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => copyText(artistAllText, `${a.name} details`)}
                              className="min-h-[42px] sm:min-h-[38px] rounded-full px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/16 text-[#e4dfe9] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy All</span>
                            </button>
                            {owner && owner.role !== 'admin' && (
                              <button
                                type="button"
                                onClick={() => onImpersonate(owner)}
                                className="min-h-[42px] sm:min-h-[38px] rounded-full px-3.5 py-1.5 text-xs font-bold bg-[#cfa7b8] text-[#16141d] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <LogIn className="w-3 h-3" />
                                <span>Access</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          {artistRows.map((row) => (
                            <div
                              key={row.label}
                              className="flex items-center justify-between gap-2 rounded-xl bg-[#14121b]/55 border border-white/8 px-3 py-2"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">{row.label}</p>
                                <p className="text-xs text-[#e4dfe9] truncate">{row.value || 'Not added'}</p>
                              </div>
                              {row.value && (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {row.isLink && (
                                    <a
                                      href={row.value}
                                      target="_blank"
                                      rel="noreferrer"
                                      aria-label={`Open ${row.label}`}
                                      className="w-11 h-11 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#c4d1ca]"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => copyText(row.value, `${a.name} ${row.label}`)}
                                    aria-label={`Copy ${row.label}`}
                                    className="w-11 h-11 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#e4dfe9] cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Full Specs Modal with complete release/track/artist details, copy buttons, & ISRC/UPC editing */}
      <Modal
        open={Boolean(specsRelease)}
        onClose={() => setSpecsRelease(null)}
        title={specsRelease ? `${specsRelease.releaseName} — Full Specs` : 'Full Specs'}
        subtitle="Inspect every release, artist link, and track detail, copy anything, or assign/update ISRC & UPC anytime (before approval, after approval, or live)."
        maxWidth="max-w-4xl"
      >
        {specsRelease && (() => {
          const referencedArtistNames = new Set(
            [
              specsRelease.mainArtist,
              ...specsRelease.featuredArtists.split(','),
              ...specsRelease.tracks.flatMap((t) => [t.mainArtist, ...t.featuredArtists.split(',')]),
            ]
              .map((n) => n.trim().toLowerCase())
              .filter(Boolean),
          );
          const linkedArtists = snapshot.artists.filter((a) =>
            referencedArtistNames.has(a.name.trim().toLowerCase()),
          );

          const specsStatusLabel =
            specsRelease.status === 'Submitted' && specsRelease.resubmitted
              ? 'Re-Submitted'
              : specsRelease.resubmitted && specsRelease.status !== 'Rejected' && specsRelease.status !== 'Live'
                ? `${specsRelease.status} (Re-Submitted)`
                : specsRelease.status;

          const releaseFields: Array<{ label: string; value: string; mono?: boolean }> = [
            { label: 'Release Name', value: specsRelease.releaseName },
            { label: 'Release Type', value: specsRelease.releaseType },
            { label: 'Status', value: specsStatusLabel },
            { label: 'Main Artist', value: specsRelease.mainArtist },
            { label: 'Featured Artists', value: specsRelease.featuredArtists },
            { label: 'Other Artists / Contributors', value: specsRelease.otherArtists },
            { label: 'Imprint Label', value: specsRelease.labelName },
            { label: 'Primary Genre', value: specsRelease.primaryGenre },
            { label: 'Sub-Genre', value: specsRelease.subGenre },
            { label: 'Language', value: specsRelease.language },
            { label: 'Content Type', value: specsRelease.contentType },
            { label: 'Content ID (Release)', value: specsRelease.contentId ? 'Yes' : 'No' },
            { label: 'Release Date', value: specsRelease.releaseDate, mono: true },
            { label: 'C-Line (©)', value: specsRelease.cLine },
            { label: 'P-Line (℗)', value: specsRelease.pLine },
            { label: 'Artist Account Email', value: specsRelease.artistEmail },
            { label: 'Submitted At', value: formatDate(specsRelease.submittedAt) },
            ...(specsRelease.resubmittedAt
              ? [{ label: 'Re-Submitted At', value: formatDate(specsRelease.resubmittedAt) }]
              : []),
            { label: 'Updated At', value: formatDate(specsRelease.updatedAt) },
          ];

          const fullReleaseText = [
            `=== RELEASE DETAILS ===`,
            `Release Name: ${specsRelease.releaseName}`,
            `Format: ${specsRelease.releaseType}`,
            `Status: ${specsStatusLabel}`,
            `UPC: ${specsUpc || '—'}`,
            `Main Artist: ${specsRelease.mainArtist}`,
            `Featured Artists: ${specsRelease.featuredArtists || '—'}`,
            `Other Artists: ${specsRelease.otherArtists || '—'}`,
            `Label: ${specsRelease.labelName}`,
            `Primary Genre: ${specsRelease.primaryGenre}`,
            `Sub-Genre: ${specsRelease.subGenre || '—'}`,
            `Language: ${specsRelease.language}`,
            `Content Type: ${specsRelease.contentType}`,
            `Content ID: ${specsRelease.contentId ? 'Yes' : 'No'}`,
            `Release Date: ${specsRelease.releaseDate}`,
            `C-Line: ${specsRelease.cLine}`,
            `P-Line: ${specsRelease.pLine}`,
            `Artist Email: ${specsRelease.artistEmail}`,
            `Cover Art URL: ${specsRelease.coverArtUrl || '—'}`,
            `Pitching Note: ${specsRelease.pitchingNote || '—'}`,
            `Reviewer Feedback: ${specsRelease.reviewerFeedback || '—'}`,
            ...linkedArtists.flatMap((a) => [
              ``,
              `--- ARTIST PROFILE: ${a.name} ---`,
              `Spotify: ${a.spotifyUrl || '—'}`,
              `Apple Music: ${a.appleMusicUrl || '—'}`,
              `Instagram: ${a.instagramUrl || '—'}`,
              `Default C-Line: ${a.defaultCLine || '—'}`,
              `Default P-Line: ${a.defaultPLine || '—'}`,
            ]),
            ...specsRelease.tracks.flatMap((t, i) => [
              ``,
              `=== TRACK ${i + 1}: ${t.trackName} ===`,
              `Track Name: ${t.trackName}`,
              `ISRC: ${specsIsrcs[t.id] ?? t.isrc}`,
              `CRBT Cut: ${t.crbtCut || '—'}`,
              `Main Artist: ${t.mainArtist}`,
              `Featured Artists: ${t.featuredArtists || '—'}`,
              `Other Artists: ${t.otherArtists || '—'}`,
              `Genre: ${t.genre}`,
              `Sub-Genre: ${t.subGenre || '—'}`,
              `Language: ${t.language}`,
              `Producer: ${t.producer || '—'}`,
              `Lyricist: ${t.lyricist || '—'}`,
              `Composer: ${t.composer || '—'}`,
              `Explicit: ${t.explicit ? 'Yes' : 'No'}`,
              `Content ID: ${t.contentId ? 'Yes' : 'No'}`,
              `Audio File: ${t.audioFileName || '—'}`,
              `Audio URL: ${t.audioUrl || '—'}`,
              `Drive Link: ${t.driveLink || '—'}`,
              `Lyrics:\n${t.lyrics || 'No lyrics provided.'}`,
            ]),
          ].join('\n');

          return (
            <div className="space-y-5">
              {/* Pear AI-Generated Cover Check (Admin Only) */}
              {specsRelease.pearCoverReview && (
                <div className="rounded-2xl bg-[#14121b]/70 border border-white/10 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PearMark className="w-4 h-4 text-[#c4d1ca]" />
                      <span className="text-xs font-bold text-[#e4dfe9]">Pear Cover Authenticity &amp; Rules</span>
                    </div>
                    <span
                      className={`rounded-md px-2.5 py-1 text-[11px] font-bold border ${
                        specsRelease.pearCoverReview.source === 'manual-fallback'
                          ? 'bg-[#e3c38f]/18 border-[#e3c38f]/45 text-[#edd2a4]'
                          : specsRelease.pearCoverReview.aiGeneratedLikelihood === 'likely_ai'
                            ? 'bg-[#e3c38f]/18 border-[#e3c38f]/45 text-[#edd2a4]'
                            : specsRelease.pearCoverReview.aiGeneratedLikelihood === 'likely_human'
                              ? 'bg-[#c4d1ca]/16 border-[#c4d1ca]/35 text-[#c4d1ca]'
                              : 'bg-white/10 border-white/20 text-[#e4dfe9]'
                      }`}
                    >
                      {specsRelease.pearCoverReview.source === 'manual-fallback'
                        ? 'Manual Review Requested'
                        : specsRelease.pearCoverReview.aiGeneratedLikelihood === 'likely_ai'
                          ? `Likely AI-Generated · ${specsRelease.pearCoverReview.aiConfidence ?? 0}%`
                          : specsRelease.pearCoverReview.aiGeneratedLikelihood === 'likely_human'
                            ? `Likely Human-Made · ${specsRelease.pearCoverReview.aiConfidence ?? 0}%`
                            : `Uncertain · ${specsRelease.pearCoverReview.aiConfidence ?? 0}%`}
                    </span>
                  </div>
                  <p className="text-xs text-[#a198ac]">{specsRelease.pearCoverReview.summary}</p>
                  {specsRelease.pearCoverReview.aiSignals && specsRelease.pearCoverReview.aiSignals.length > 0 && (
                    <ul className="list-disc pl-5 space-y-1 text-xs text-[#e4dfe9]/90">
                      {specsRelease.pearCoverReview.aiSignals.map((sig, i) => (
                        <li key={i}>{sig}</li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {[
                      { label: 'Song Name', ok: specsRelease.pearCoverReview.checks.hasSongName },
                      { label: 'Artist Name', ok: specsRelease.pearCoverReview.checks.hasArtistName },
                      { label: 'Feat / Ft Prefix', ok: specsRelease.pearCoverReview.checks.featuredPrefixOk },
                      { label: 'No Company Logo', ok: specsRelease.pearCoverReview.checks.noCompanyLogo },
                      { label: 'No Phone No.', ok: specsRelease.pearCoverReview.checks.noNumbers },
                    ].map((item) => (
                      <span
                        key={item.label}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 border font-semibold ${
                          item.ok
                            ? 'bg-[#c4d1ca]/12 border-[#c4d1ca]/25 text-[#c4d1ca]'
                            : 'bg-[#d49a9e]/15 border-[#d49a9e]/35 text-[#dfb0b3]'
                        }`}
                      >
                        {item.ok ? <Check className="w-2.5 h-2.5" /> : <X className="w-2.5 h-2.5" />}
                        {item.label}
                      </span>
                    ))}
                    {specsRelease.pearCoverReview.checks.hasParentalAdvisory && (
                      <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 bg-white/10 border border-white/15 text-[#e4dfe9] font-semibold">
                        Parental Advisory (Allowed)
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Header bar with Cover + Copy All */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#14121b]/60 border border-white/10 p-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <CoverArt
                    src={specsRelease.coverArtUrl}
                    thumbnailUrl={specsRelease.thumbnailUrl}
                    fallbackUrl={specsRelease.thumbnailFallbackUrl}
                    alt={specsRelease.releaseName}
                    className="w-16 h-16 rounded-xl shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-display text-base font-bold text-[#e4dfe9] truncate">
                      {specsRelease.releaseName}
                    </p>
                    <p className="text-xs text-[#cfa7b8] truncate">
                      {specsRelease.mainArtist}
                      {specsRelease.featuredArtists ? ` feat. ${specsRelease.featuredArtists}` : ''}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {specsRelease.coverArtUrl && (
                        <>
                          <button
                            type="button"
                            onClick={() => downloadCover(specsRelease)}
                            className="min-h-[40px] sm:min-h-[36px] rounded-full px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/16 text-[#e4dfe9] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Cover</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => copyText(specsRelease.coverArtUrl, 'Cover Art URL')}
                            className="min-h-[40px] sm:min-h-[36px] rounded-full px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/16 text-[#e4dfe9] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Cover URL</span>
                          </button>
                          {specsRelease.driveFileId ? (
                            <a
                              href={`https://drive.google.com/file/d/${specsRelease.driveFileId}/view`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[40px] sm:min-h-[36px] rounded-full px-3 py-1.5 text-[11px] font-semibold bg-[#c4d1ca]/18 hover:bg-[#c4d1ca]/28 text-[#c4d1ca] inline-flex items-center gap-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Drive Thumb</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              disabled={driveBusy}
                              onClick={() => void handleBackupOneRelease(specsRelease)}
                              className="min-h-[40px] sm:min-h-[36px] rounded-full px-3 py-1.5 text-[11px] font-semibold bg-[#c4d1ca]/18 hover:bg-[#c4d1ca]/28 text-[#c4d1ca] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <CloudUpload className="w-3 h-3" />
                              <span>{driveBusy ? 'Backing up…' : 'Backup to Drive'}</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(fullReleaseText, 'all release & track details')}
                  className="w-full sm:w-auto min-h-[44px] yume-cta rounded-full px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy All Details</span>
                </button>
              </div>

              {/* Editable UPC + Release Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2 lg:col-span-1 rounded-xl bg-[#14121b]/60 border border-white/10 px-3 py-2">
                  <span className="text-[10px] uppercase tracking-wider text-[#a198ac]">UPC Code</span>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="text"
                      value={specsUpc}
                      onChange={(e) => setSpecsUpc(e.target.value)}
                      className="flex-1 min-w-0 yume-input rounded-lg px-2.5 py-1.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(specsUpc, 'UPC')}
                      className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/18 text-[#e4dfe9] cursor-pointer shrink-0"
                      aria-label="Copy UPC"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {releaseFields.map((field) => (
                  <div
                    key={field.label}
                    className="rounded-xl bg-[#14121b]/55 border border-white/8 px-3 py-2 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">{field.label}</p>
                      <p className={`text-xs text-[#e4dfe9] mt-0.5 break-words ${field.mono ? 'font-mono' : ''}`}>
                        {field.value || '—'}
                      </p>
                    </div>
                    {field.value && (
                      <button
                        type="button"
                        onClick={() => copyText(field.value, field.label)}
                        aria-label={`Copy ${field.label}`}
                        className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#e4dfe9] shrink-0 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Pitching Note & Reviewer Feedback */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#14121b]/55 border border-white/10 p-3 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">Pitching / Editorial Note</p>
                    <p className="text-xs text-[#e4dfe9] mt-1 whitespace-pre-wrap break-words">
                      {specsRelease.pitchingNote || 'None provided.'}
                    </p>
                  </div>
                  {specsRelease.pitchingNote && (
                    <button
                      type="button"
                      onClick={() => copyText(specsRelease.pitchingNote, 'Pitching Note')}
                      className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#e4dfe9] shrink-0 cursor-pointer"
                      aria-label="Copy Pitching Note"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="rounded-xl bg-[#14121b]/55 border border-white/10 p-3 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">Reviewer Feedback</p>
                    <p className="text-xs text-[#e4dfe9] mt-1 whitespace-pre-wrap break-words">
                      {specsRelease.reviewerFeedback || 'None yet.'}
                    </p>
                  </div>
                  {specsRelease.reviewerFeedback && (
                    <button
                      type="button"
                      onClick={() => copyText(specsRelease.reviewerFeedback, 'Reviewer Feedback')}
                      className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#e4dfe9] shrink-0 cursor-pointer"
                      aria-label="Copy Reviewer Feedback"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Linked Artist Social Profiles */}
              {linkedArtists.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#c4d1ca]">
                    Artist Social Profiles
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {linkedArtists.map((a) => (
                      <div key={a.id} className="rounded-2xl bg-[#14121b]/55 border border-white/10 p-3.5 space-y-2">
                        <p className="text-sm font-bold text-[#e4dfe9]">{a.name}</p>
                        {[
                          { label: 'Spotify', value: a.spotifyUrl, isLink: true },
                          { label: 'Apple Music', value: a.appleMusicUrl, isLink: true },
                          { label: 'Instagram', value: a.instagramUrl, isLink: true },
                        ].map((row) => (
                          <div
                            key={row.label}
                            className="flex items-center justify-between gap-2 rounded-xl bg-white/4 border border-white/8 px-3 py-1.5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-[10px] text-[#a198ac]">{row.label}</p>
                              <p className="text-xs text-[#e4dfe9] truncate">{row.value || 'Not added'}</p>
                            </div>
                            {row.value && (
                              <div className="flex items-center gap-1 shrink-0">
                                {row.isLink && (
                                  <a
                                    href={row.value}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#c4d1ca]"
                                    aria-label={`Open ${row.label}`}
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => copyText(row.value, `${a.name} ${row.label}`)}
                                  className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#e4dfe9] cursor-pointer"
                                  aria-label={`Copy ${row.label}`}
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tracks Full Detail Cards */}
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-[#cfa7b8]">
                  Tracks ({specsRelease.tracks.length})
                </p>
                {specsRelease.tracks.map((t, i) => {
                  const trackIsrc = specsIsrcs[t.id] ?? t.isrc;
                  const trackFields: Array<{ label: string; value: string; mono?: boolean; isLink?: boolean }> = [
                    { label: 'Track Name', value: t.trackName },
                    { label: 'Main Artist', value: t.mainArtist },
                    { label: 'Featured Artists', value: t.featuredArtists },
                    { label: 'Other Artists', value: t.otherArtists },
                    { label: 'Genre', value: t.genre },
                    { label: 'Sub-Genre', value: t.subGenre },
                    { label: 'Language', value: t.language },
                    { label: 'CRBT Cut', value: t.crbtCut || '', mono: true },
                    { label: 'Producer', value: t.producer },
                    { label: 'Lyricist', value: t.lyricist },
                    { label: 'Composer', value: t.composer },
                    { label: 'Explicit', value: t.explicit ? 'Yes' : 'No' },
                    { label: 'Content ID', value: t.contentId ? 'Yes' : 'No' },
                    { label: 'Audio File Name', value: t.audioFileName },
                    { label: 'Audio URL', value: t.audioUrl, isLink: true },
                    { label: 'Drive Link', value: t.driveLink, isLink: true },
                  ];
                  const trackAllText = [
                    `Track ${i + 1}: ${t.trackName}`,
                    `ISRC: ${trackIsrc || '—'}`,
                    ...trackFields.map((f) => `${f.label}: ${f.value || '—'}`),
                    `Lyrics:\n${t.lyrics || 'No lyrics provided.'}`,
                  ].join('\n');

                  return (
                    <div key={t.id} className="yume-card rounded-2xl p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-white/10">
                        <p className="text-sm font-bold text-[#e4dfe9]">
                          {i + 1}. {t.trackName}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1.5 w-full sm:w-auto">
                            <span className="text-[10px] uppercase text-[#a198ac] shrink-0">ISRC</span>
                            <input
                              type="text"
                              value={trackIsrc}
                              placeholder="Assign ISRC"
                              onChange={(e) =>
                                setSpecsIsrcs((m) => ({ ...m, [t.id]: e.target.value.toUpperCase() }))
                              }
                              className="flex-1 sm:w-36 min-w-0 yume-input rounded-lg px-2.5 py-1.5 text-xs font-mono uppercase"
                            />
                            <button
                              type="button"
                              onClick={() => copyText(trackIsrc, `Track ${i + 1} ISRC`)}
                              className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/18 text-[#e4dfe9] cursor-pointer shrink-0"
                              aria-label="Copy ISRC"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(trackAllText, `Track ${i + 1} details`)}
                            className="min-h-[40px] sm:min-h-[36px] rounded-full px-3.5 py-1.5 text-[11px] font-semibold bg-[#c4d1ca]/18 hover:bg-[#c4d1ca]/28 text-[#c4d1ca] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Copy Track</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {trackFields.map((field) => (
                          <div
                            key={field.label}
                            className="rounded-xl bg-[#14121b]/55 border border-white/8 px-3 py-2 flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">{field.label}</p>
                              <p className={`text-xs text-[#e4dfe9] mt-0.5 break-all ${field.mono ? 'font-mono' : ''}`}>
                                {field.value || '—'}
                              </p>
                            </div>
                            {field.value && (
                              <div className="flex items-center gap-1 shrink-0">
                                {field.isLink && (
                                  <a
                                    href={field.value}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#c4d1ca]"
                                    aria-label={`Open ${field.label}`}
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => copyText(field.value, `Track ${i + 1} ${field.label}`)}
                                  className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-[#e4dfe9] cursor-pointer"
                                  aria-label={`Copy ${field.label}`}
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      <div className="rounded-xl bg-[#14121b]/65 border border-white/10 p-3">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <p className="text-[11px] font-semibold text-[#cfa7b8]">Lyrics</p>
                          {t.lyrics && (
                            <button
                              type="button"
                              onClick={() => copyText(t.lyrics, `Track ${i + 1} lyrics`)}
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-white/10 hover:bg-white/18 text-[#e4dfe9] cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy Lyrics</span>
                            </button>
                          )}
                        </div>
                        <pre className="whitespace-pre-wrap text-xs text-[#e4dfe9]/90 font-sans leading-relaxed">
                          {t.lyrics || 'No lyrics provided.'}
                        </pre>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSpecsRelease(null)}
                  className="min-h-[44px] rounded-full px-5 py-2.5 text-xs font-semibold bg-white/8 text-[#a198ac] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={saveSpecs}
                  className="min-h-[44px] yume-cta rounded-full px-6 py-2.5 text-xs font-bold cursor-pointer"
                >
                  Save ISRC / UPC
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Edit Member Modal */}
      <Modal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={editingMember ? `Edit ${editingMember.stageName}` : 'Edit Member'}
        subtitle="Update artist plan (Free / Pro), access status, plan dates, or reset password."
        maxWidth="max-w-md"
      >
        {editingMember && (
          <form onSubmit={saveMemberEdit} className="space-y-4">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[#a198ac]">Artist Plan Tier</span>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#14121b]/75 border border-white/10">
                {(['Free', 'Pro'] as PlanTier[]).map((tier) => {
                  const cfg = getPlanConfig(tier);
                  const active = memberEditDraft.plan === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setMemberEditDraft((d) => ({ ...d, plan: tier }))}
                      className={`rounded-lg px-3 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? tier === 'Pro'
                            ? 'bg-[#c4d1ca] text-[#16141d]'
                            : 'bg-[#cfa7b8] text-[#16141d]'
                          : 'text-[#a198ac] hover:text-[#e4dfe9]'
                      }`}
                    >
                      <span className="block text-xs font-bold">{cfg.label}</span>
                      <span className={`block text-[10px] ${active ? 'text-[#16141d]/80' : 'text-[#a198ac]/75'}`}>
                        {cfg.releaseDays}-day · {cfg.royaltyPercent}% royalty
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Approval Status</span>
              <select
                value={memberEditDraft.status}
                onChange={(e) =>
                  setMemberEditDraft((d) => ({ ...d, status: e.target.value as UserProfile['status'] }))
                }
                className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
              >
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
              </select>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Plan Start</span>
                <input
                  type="date"
                  value={memberEditDraft.planStartDate}
                  onChange={(e) => setMemberEditDraft((d) => ({ ...d, planStartDate: e.target.value }))}
                  className="mt-1.5 w-full yume-input rounded-xl px-3 py-2.5 text-xs font-tabular"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Plan End</span>
                <input
                  type="date"
                  value={memberEditDraft.planEndDate}
                  onChange={(e) => setMemberEditDraft((d) => ({ ...d, planEndDate: e.target.value }))}
                  className="mt-1.5 w-full yume-input rounded-xl px-3 py-2.5 text-xs font-tabular"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Reset Password (optional)</span>
              <input
                type="password"
                minLength={6}
                value={memberEditDraft.newPassword}
                onChange={(e) => setMemberEditDraft((d) => ({ ...d, newPassword: e.target.value }))}
                placeholder="Leave blank to keep existing"
                className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
              />
              <span className="mt-1 block text-[11px] text-[#a198ac]/80">
                Existing passwords are encrypted one-way for security and cannot be viewed. Set a new password here to reset access anytime.
              </span>
            </label>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="min-h-[44px] rounded-full px-4 py-2.5 text-xs font-semibold bg-white/8 text-[#a198ac] cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="min-h-[44px] yume-cta rounded-full px-5 py-2.5 text-xs font-bold cursor-pointer">
                Save Changes
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
