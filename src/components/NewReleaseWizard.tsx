import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Lock,
  Music2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiRequest, uploadMediaFile } from '../lib/api';
import {
  generateSmallThumbnail,
  getCachedDriveToken,
  uploadThumbnailToGoogleDrive,
} from '../lib/googleDrive';
import { resizeImageForPearReview } from '../lib/pearImage';
import { CONTENT_TYPES, GENRES, LANGUAGES, SUB_GENRES_BY_GENRE, getPlanConfig } from '../lib/format';
import type {
  ArtistProfile,
  ContentType,
  LabelRecord,
  PearCoverReview,
  ReleaseRecord,
  ReleaseType,
  TrackItem,
  UserProfile,
} from '../types';
import { PearMark } from './PearAssistant';
import { CoverArt, Modal } from './ui';
import { ReleaseSuccessView } from './ReleaseSuccessView';

type AddArtistTarget =
  | { scope: 'release-main' }
  | { scope: 'release-featured' }
  | { scope: 'track-main'; trackIdx: number }
  | { scope: 'track-featured'; trackIdx: number };

const CUSTOM_SUB_GENRE = '__custom__';
const MAX_AUDIO_BYTES = 120 * 1024 * 1024;

function hasFullName(value: string): boolean {
  const clean = value.trim().replace(/\s+/g, ' ');
  if (clean.length < 5) return false;
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length < 2) return false;
  return parts.some((p) => p.replace(/[^a-zA-Z\u00C0-\u024F\u0900-\u0D7F]/g, '').length >= 2);
}

const CRBT_REGEX = /^\d{2}:[0-5]\d$/;

function isValidCrbtCut(value: string): boolean {
  return CRBT_REGEX.test(value.trim());
}

function formatCrbtInput(raw: string, prev: string): string {
  const cleaned = raw.replace(/[^\d:]/g, '');
  if (/^\d{4}$/.test(cleaned)) {
    return `${cleaned.slice(0, 2)}:${cleaned.slice(2, 4)}`;
  }
  if (cleaned.length === 2 && prev.length < cleaned.length && !cleaned.includes(':')) {
    return `${cleaned}:`;
  }
  return cleaned.slice(0, 5);
}

function makePearMetaKey(title: string, main: string, feat: string): string {
  const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${norm(title)}|${norm(main)}|${norm(feat)}`;
}

interface ReleaseDraft {
  id: string;
  step: 1 | 2 | 3 | 4;
  releaseType: ReleaseType;
  releaseName: string;
  mainArtist: string;
  featuredArtists: string;
  otherArtists: string;
  language: string;
  contentType: ContentType;
  primaryGenre: string;
  subGenre: string;
  labelName: string;
  upc: string;
  contentId: boolean;
  cLine: string;
  pLine: string;
  releaseDate: string;
  coverArtUrl: string;
  thumbnailUrl?: string;
  driveFileId?: string;
  thumbnailFallbackUrl?: string;
  pearReview?: PearCoverReview | null;
  pearReviewToken?: string;
  pearCheckedMetaKey?: string;
  pitchingNote: string;
  tracks: TrackItem[];
  savedAt: string;
}

function parseArtistCsv(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function toggleArtistInCsv(currentCsv: string, name: string): string {
  const list = parseArtistCsv(currentCsv);
  const lower = name.toLowerCase();
  if (list.some((item) => item.toLowerCase() === lower)) {
    return list.filter((item) => item.toLowerCase() !== lower).join(', ');
  }
  return [...list, name].join(', ');
}

function createDefaultReleaseDate(daysAhead = 14): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

function createBlankTrack(defaultArtist: string, genre: string, language: string): TrackItem {
  return {
    id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    trackName: '',
    mainArtist: defaultArtist,
    featuredArtists: '',
    otherArtists: '',
    genre,
    subGenre: '',
    language,
    producer: '',
    lyricist: '',
    composer: '',
    isrc: '',
    crbtCut: '',
    explicit: false,
    contentId: true,
    lyrics: '',
    audioUrl: '',
    audioFileName: '',
    driveLink: '',
  };
}

export function NewReleaseWizard({
  user,
  labels,
  artists,
  impersonatingUserId,
  editingRelease = null,
  onCreated,
  onUpdated,
  onCancelEdit,
  onArtistAdded,
  onOpenPoster,
  onGoCatalogue,
  onGoArtists,
  onNotify,
}: {
  user: UserProfile;
  labels: LabelRecord[];
  artists: ArtistProfile[];
  impersonatingUserId: string | null;
  editingRelease?: ReleaseRecord | null;
  onCreated: (release: ReleaseRecord) => void;
  onUpdated?: (release: ReleaseRecord) => void;
  onCancelEdit?: () => void;
  onArtistAdded: (artist: ArtistProfile) => void;
  onOpenPoster: (release: ReleaseRecord) => void;
  onGoCatalogue: () => void;
  onGoArtists: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const draftsKey = `wavora_release_drafts_${user.id}`;
  const legacyDraftKey = `wavora_release_draft_${user.id}`;
  const hydratedDraftKeyRef = useRef<string | null>(null);
  const activeDraftIdRef = useRef<string | null>(null);
  const savedDraftsRef = useRef<ReleaseDraft[]>([]);

  const uniqueArtistNames = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const a of artists) {
      const trimmed = a.name.trim();
      const lower = trimmed.toLowerCase();
      if (trimmed && !seen.has(lower)) {
        seen.add(lower);
        names.push(trimmed);
      }
    }
    return names;
  }, [artists]);

  const currentYear = new Date().getFullYear();
  const defaultLabel =
    labels.find((l) => l.name.toLowerCase() === 'damn studios')?.name ||
    labels[0]?.name ||
    'Damn Studios';
  const firstRosterArtist = uniqueArtistNames[0] || '';

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [submittedRelease, setSubmittedRelease] = useState<ReleaseRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadCoverProgress, setUploadCoverProgress] = useState(0);
  const [uploadingTrackIdx, setUploadingTrackIdx] = useState<number | null>(null);
  const [uploadTrackProgress, setUploadTrackProgress] = useState(0);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [restoredFromDraft, setRestoredFromDraft] = useState(false);
  const [savedDrafts, setSavedDrafts] = useState<ReleaseDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);

  const [releaseType, setReleaseType] = useState<ReleaseType>(() => editingRelease?.releaseType || 'Single');
  const [releaseName, setReleaseName] = useState(() => editingRelease?.releaseName || '');
  const [mainArtist, setMainArtist] = useState(() => editingRelease?.mainArtist || firstRosterArtist);
  const [featuredArtists, setFeaturedArtists] = useState(() => editingRelease?.featuredArtists || '');
  const [otherArtists, setOtherArtists] = useState(() => editingRelease?.otherArtists || '');
  const [language, setLanguage] = useState(() => editingRelease?.language || 'English');
  const [contentType, setContentType] = useState<ContentType>(() => editingRelease?.contentType || 'Original');
  const [primaryGenre, setPrimaryGenre] = useState(() => editingRelease?.primaryGenre || 'Pop');
  const [subGenre, setSubGenre] = useState(() => editingRelease?.subGenre || '');
  const [labelName, setLabelName] = useState(() => editingRelease?.labelName || defaultLabel);
  const [upc, setUpc] = useState(() => editingRelease?.upc || '');
  const [contentId, setContentId] = useState(() =>
    editingRelease ? Boolean(editingRelease.contentId) : true,
  );
  const lockedCLine = `© ${currentYear} ${labelName || defaultLabel}`;
  const lockedPLine = `℗ ${currentYear} ${labelName || defaultLabel}`;
  const planConfig = getPlanConfig(user.plan);
  const defaultReleaseDays = planConfig.tier === 'Pro' ? 7 : 14;
  const recommendedMinReleaseDate = useMemo(
    () => createDefaultReleaseDate(planConfig.releaseDays),
    [planConfig.releaseDays],
  );
  const [releaseDate, setReleaseDate] = useState(
    () => editingRelease?.releaseDate || createDefaultReleaseDate(defaultReleaseDays),
  );
  const [coverArtUrl, setCoverArtUrl] = useState(() =>
    editingRelease?.coverArtUrl && !editingRelease.coverArtUrl.startsWith('/api/art/')
      ? editingRelease.coverArtUrl
      : '',
  );
  const [thumbnailUrl, setThumbnailUrl] = useState(() => editingRelease?.thumbnailUrl || '');
  const [driveFileId, setDriveFileId] = useState(() => editingRelease?.driveFileId || '');
  const [thumbnailFallbackUrl, setThumbnailFallbackUrl] = useState(
    () => editingRelease?.thumbnailFallbackUrl || '',
  );
  const [reviewingCover, setReviewingCover] = useState(false);
  const [pearReview, setPearReview] = useState<PearCoverReview | null>(
    () => editingRelease?.pearCoverReview || null,
  );
  const [pearReviewToken, setPearReviewToken] = useState('');
  const [pearCheckedMetaKey, setPearCheckedMetaKey] = useState(() =>
    editingRelease?.pearCoverReview?.approved
      ? makePearMetaKey(
          editingRelease.releaseName,
          editingRelease.mainArtist,
          editingRelease.featuredArtists,
        )
      : '',
  );
  const [pearModalOpen, setPearModalOpen] = useState(false);
  const [pearModalPhase, setPearModalPhase] = useState<'checking' | 'approved' | 'rejected' | 'error'>('checking');
  const [pearModalError, setPearModalError] = useState('');
  const [pearManualPermit, setPearManualPermit] = useState('');
  const [pearScanStage, setPearScanStage] = useState<'primary' | 'backup'>('primary');
  const [submittingManualCover, setSubmittingManualCover] = useState(false);
  const [pearPendingFile, setPearPendingFile] = useState<File | null>(null);
  const [pearPreviewUrl, setPearPreviewUrl] = useState('');
  const [pearElapsedMs, setPearElapsedMs] = useState(0);
  const [pearDurationMs, setPearDurationMs] = useState<number | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const pearPreviewUrlRef = useRef('');
  const pearAttemptRef = useRef(0);
  const pearAbortRef = useRef<AbortController | null>(null);
  const [pitchingNote, setPitchingNote] = useState(() => editingRelease?.pitchingNote || '');
  const [tracks, setTracks] = useState<TrackItem[]>(() =>
    editingRelease?.tracks?.length
      ? editingRelease.tracks.map((t) => ({
          ...t,
          crbtCut: t.crbtCut || '',
          isrc: t.isrc || '',
          lyrics: t.lyrics || '',
          audioUrl: t.audioUrl || '',
          audioFileName: t.audioFileName || '',
          driveLink: t.driveLink || '',
        }))
      : [createBlankTrack(firstRosterArtist, 'Pop', 'English')],
  );

  // Quick-add artist popup state
  const [addArtistOpen, setAddArtistOpen] = useState(false);
  const [addArtistTarget, setAddArtistTarget] = useState<AddArtistTarget>({ scope: 'release-main' });
  const [newArtistName, setNewArtistName] = useState('');
  const [newArtistSpotify, setNewArtistSpotify] = useState('');
  const [newArtistApple, setNewArtistApple] = useState('');
  const [newArtistInstagram, setNewArtistInstagram] = useState('');
  const [savingArtist, setSavingArtist] = useState(false);

  // Track custom sub-genre input mode when "Other (Custom)" is chosen
  const [releaseCustomSubGenre, setReleaseCustomSubGenre] = useState(() => {
    if (!editingRelease?.subGenre) return false;
    const presets = SUB_GENRES_BY_GENRE[editingRelease.primaryGenre] || [];
    return !presets.includes(editingRelease.subGenre);
  });
  const [trackCustomSubGenres, setTrackCustomSubGenres] = useState<Record<string, boolean>>(() => {
    if (!editingRelease?.tracks) return {};
    const next: Record<string, boolean> = {};
    for (const t of editingRelease.tracks) {
      const presets = SUB_GENRES_BY_GENRE[t.genre] || [];
      if (t.subGenre && !presets.includes(t.subGenre)) {
        next[t.id] = true;
      }
    }
    return next;
  });

  function openAddArtistModal(target: AddArtistTarget) {
    setAddArtistTarget(target);
    setNewArtistName('');
    setNewArtistSpotify('');
    setNewArtistApple('');
    setNewArtistInstagram('');
    setAddArtistOpen(true);
  }

  async function handleQuickAddArtist(e: FormEvent) {
    e.preventDefault();
    const trimmedName = newArtistName.trim();
    if (!trimmedName) {
      onNotify('error', 'Artist name is required.');
      return;
    }
    setSavingArtist(true);
    try {
      const res = await apiRequest<{ artist: ArtistProfile }>('/api/artists', {
        method: 'POST',
        body: JSON.stringify({
          asUserId: impersonatingUserId || undefined,
          name: trimmedName,
          spotifyUrl: newArtistSpotify.trim(),
          appleMusicUrl: newArtistApple.trim(),
          instagramUrl: newArtistInstagram.trim(),
        }),
      });
      const created = res.artist;
      onArtistAdded(created);

      if (addArtistTarget.scope === 'release-main') {
        setMainArtist(created.name);
        setFeaturedArtists((prev) =>
          parseArtistCsv(prev)
            .filter((n) => n.toLowerCase() !== created.name.toLowerCase())
            .join(', '),
        );
        setTracks((prev) => prev.map((t) => (t.mainArtist ? t : { ...t, mainArtist: created.name })));
      } else if (addArtistTarget.scope === 'release-featured') {
        if (created.name.toLowerCase() !== mainArtist.toLowerCase()) {
          setFeaturedArtists((prev) => toggleArtistInCsv(prev, created.name));
        }
      } else if (addArtistTarget.scope === 'track-main') {
        const idx = addArtistTarget.trackIdx;
        setTracks((prev) =>
          prev.map((t, i) =>
            i === idx
              ? {
                  ...t,
                  mainArtist: created.name,
                  featuredArtists: parseArtistCsv(t.featuredArtists)
                    .filter((n) => n.toLowerCase() !== created.name.toLowerCase())
                    .join(', '),
                }
              : t,
          ),
        );
      } else if (addArtistTarget.scope === 'track-featured') {
        const idx = addArtistTarget.trackIdx;
        setTracks((prev) =>
          prev.map((t, i) => {
            if (i !== idx || created.name.toLowerCase() === t.mainArtist.toLowerCase()) return t;
            return {
              ...t,
              featuredArtists: toggleArtistInCsv(t.featuredArtists, created.name),
            };
          }),
        );
      }

      setAddArtistOpen(false);
      onNotify('success', `${created.name} added to Manage Artists.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to add artist.');
    } finally {
      setSavingArtist(false);
    }
  }

  // Helper to filter any CSV list strictly to the current Manage Artists roster
  function filterToRoster(csv: string, excludeLower?: string): string {
    const allowedMap = new Map(uniqueArtistNames.map((n) => [n.toLowerCase(), n]));
    return parseArtistCsv(csv)
      .map((n) => n.toLowerCase())
      .filter((lower) => lower !== excludeLower && allowedMap.has(lower))
      .map((lower) => allowedMap.get(lower)!)
      .join(', ');
  }

  function updateSavedDrafts(next: ReleaseDraft[]) {
    savedDraftsRef.current = next;
    setSavedDrafts(next);
    try {
      localStorage.setItem(draftsKey, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  function setCurrentDraftId(id: string | null) {
    activeDraftIdRef.current = id;
    setActiveDraftId(id);
  }

  function normalizeDraftObject(raw: Partial<ReleaseDraft>, fallbackId: string): ReleaseDraft | null {
    if (!raw || typeof raw !== 'object') return null;
    const validType: ReleaseType =
      raw.releaseType === 'Single' || raw.releaseType === 'EP' || raw.releaseType === 'Album'
        ? raw.releaseType
        : 'Single';
    const validStep: 1 | 2 | 3 | 4 =
      raw.step === 1 || raw.step === 2 || raw.step === 3 || raw.step === 4 ? raw.step : 1;
    const cover =
      typeof raw.coverArtUrl === 'string' && !raw.coverArtUrl.startsWith('/api/art/')
        ? raw.coverArtUrl
        : '';
    const rawTracks =
      Array.isArray(raw.tracks) && raw.tracks.length > 0
        ? raw.tracks.map((t) => ({
            ...t,
            crbtCut: typeof t.crbtCut === 'string' ? t.crbtCut : '',
          }))
        : [createBlankTrack(uniqueArtistNames[0] || '', 'Pop', 'English')];
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : fallbackId,
      step: validStep,
      releaseType: validType,
      releaseName: typeof raw.releaseName === 'string' ? raw.releaseName : '',
      mainArtist: typeof raw.mainArtist === 'string' ? raw.mainArtist : uniqueArtistNames[0] || '',
      featuredArtists: typeof raw.featuredArtists === 'string' ? raw.featuredArtists : '',
      otherArtists: typeof raw.otherArtists === 'string' ? raw.otherArtists : '',
      language: typeof raw.language === 'string' ? raw.language : 'English',
      contentType: raw.contentType || 'Original',
      primaryGenre: typeof raw.primaryGenre === 'string' ? raw.primaryGenre : 'Pop',
      subGenre: typeof raw.subGenre === 'string' ? raw.subGenre : '',
      labelName: typeof raw.labelName === 'string' ? raw.labelName : defaultLabel,
      upc: typeof raw.upc === 'string' ? raw.upc : '',
      contentId: typeof raw.contentId === 'boolean' ? raw.contentId : true,
      cLine: typeof raw.cLine === 'string' ? raw.cLine : `© ${currentYear} ${defaultLabel}`,
      pLine: typeof raw.pLine === 'string' ? raw.pLine : `℗ ${currentYear} ${defaultLabel}`,
      releaseDate:
        typeof raw.releaseDate === 'string'
          ? raw.releaseDate
          : createDefaultReleaseDate(defaultReleaseDays),
      coverArtUrl: cover,
      thumbnailUrl: typeof raw.thumbnailUrl === 'string' ? raw.thumbnailUrl : undefined,
      driveFileId: typeof raw.driveFileId === 'string' ? raw.driveFileId : undefined,
      thumbnailFallbackUrl:
        typeof raw.thumbnailFallbackUrl === 'string' ? raw.thumbnailFallbackUrl : undefined,
      pearReview: raw.pearReview && typeof raw.pearReview === 'object' ? raw.pearReview : null,
      pearReviewToken: typeof raw.pearReviewToken === 'string' ? raw.pearReviewToken : '',
      pearCheckedMetaKey: typeof raw.pearCheckedMetaKey === 'string' ? raw.pearCheckedMetaKey : '',
      pitchingNote: typeof raw.pitchingNote === 'string' ? raw.pitchingNote : '',
      tracks: rawTracks,
      savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : new Date().toISOString(),
    };
  }

  // Load saved drafts list (with one-time migration from legacy single-draft key)
  // Always start on a clean blank form so artists can immediately release another track.
  useEffect(() => {
    hydratedDraftKeyRef.current = null;
    setCurrentDraftId(null);
    setRestoredFromDraft(false);
    setDraftSavedAt(null);

    const loaded: ReleaseDraft[] = [];
    let migrated = false;
    try {
      const rawList = localStorage.getItem(draftsKey);
      if (rawList) {
        const parsed = JSON.parse(rawList);
        if (Array.isArray(parsed)) {
          parsed.forEach((item, idx) => {
            const norm = normalizeDraftObject(item, `draft_loaded_${idx}_${Date.now()}`);
            if (norm) loaded.push(norm);
          });
        }
      }
      const legacyRaw = localStorage.getItem(legacyDraftKey);
      if (legacyRaw) {
        const parsedLegacy = JSON.parse(legacyRaw) as Partial<ReleaseDraft>;
        const migratedDraft = normalizeDraftObject(parsedLegacy, `draft_legacy_${Date.now()}`);
        if (migratedDraft && !loaded.some((d) => d.id === migratedDraft.id)) {
          loaded.unshift(migratedDraft);
        }
        localStorage.removeItem(legacyDraftKey);
        migrated = true;
      }
    } catch {
      // Ignore corrupt draft JSON
    }

    loaded.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
    savedDraftsRef.current = loaded;
    setSavedDrafts(loaded);
    if (migrated) {
      try {
        localStorage.setItem(draftsKey, JSON.stringify(loaded));
      } catch {
        // Ignore storage errors
      }
    }
    hydratedDraftKeyRef.current = draftsKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftsKey]);

  // Keep selected artists strictly synced to Manage Artists roster
  useEffect(() => {
    const allowedMap = new Map(uniqueArtistNames.map((n) => [n.toLowerCase(), n]));
    if (mainArtist && !allowedMap.has(mainArtist.toLowerCase())) {
      setMainArtist(uniqueArtistNames[0] || '');
    } else if (!mainArtist && uniqueArtistNames.length > 0) {
      setMainArtist(uniqueArtistNames[0]);
    }
    const cleanFeatured = filterToRoster(featuredArtists, mainArtist.toLowerCase());
    if (cleanFeatured !== featuredArtists) {
      setFeaturedArtists(cleanFeatured);
    }
    setTracks((prev) => {
      let changed = false;
      const next = prev.map((t) => {
        const validMain = allowedMap.get(t.mainArtist.toLowerCase()) || uniqueArtistNames[0] || '';
        const validFeatured = filterToRoster(t.featuredArtists, validMain.toLowerCase());
        if (validMain !== t.mainArtist || validFeatured !== t.featuredArtists) {
          changed = true;
          return { ...t, mainArtist: validMain, featuredArtists: validFeatured };
        }
        return t;
      });
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uniqueArtistNames]);

  const hasDraftContent = Boolean(
    step > 1 ||
      releaseName.trim() ||
      coverArtUrl ||
      featuredArtists.trim() ||
      otherArtists.trim() ||
      subGenre.trim() ||
      upc.trim() ||
      pitchingNote.trim() ||
      tracks.some(
        (t) =>
          t.trackName.trim() ||
          t.audioUrl ||
          t.audioFileName ||
          t.driveLink.trim() ||
          t.lyrics.trim() ||
          t.producer.trim() ||
          t.lyricist.trim() ||
          t.composer.trim() ||
          (t.crbtCut || '').trim(),
      ),
  );

  function persistDraftNow(showToast = false) {
    const savedAt = new Date().toISOString();
    const id =
      activeDraftIdRef.current || `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (!activeDraftIdRef.current) {
      setCurrentDraftId(id);
    }
    const payload: ReleaseDraft = {
      id,
      step,
      releaseType,
      releaseName,
      mainArtist,
      featuredArtists,
      otherArtists,
      language,
      contentType,
      primaryGenre,
      subGenre,
      labelName,
      upc,
      contentId,
      cLine: lockedCLine,
      pLine: lockedPLine,
      releaseDate,
      coverArtUrl,
      thumbnailUrl: thumbnailUrl || undefined,
      driveFileId: driveFileId || undefined,
      thumbnailFallbackUrl: thumbnailFallbackUrl || undefined,
      pearReview: pearReview || undefined,
      pearReviewToken: pearReviewToken || undefined,
      pearCheckedMetaKey: pearCheckedMetaKey || undefined,
      pitchingNote,
      tracks,
      savedAt,
    };
    try {
      const nextDrafts = [payload, ...savedDraftsRef.current.filter((d) => d.id !== id)];
      savedDraftsRef.current = nextDrafts;
      localStorage.setItem(draftsKey, JSON.stringify(nextDrafts));
      setSavedDrafts(nextDrafts);
      setDraftSavedAt(savedAt);
      if (showToast) {
        onNotify('success', 'Draft saved. You can start another release or resume this draft anytime.');
      }
    } catch {
      if (showToast) {
        onNotify('error', 'Could not save draft in browser storage.');
      }
    }
  }

  function loadDraftIntoForm(draft: ReleaseDraft) {
    // Save current edits first so switching drafts never loses work
    if (hasDraftContent && activeDraftIdRef.current !== draft.id) {
      persistDraftNow(false);
    }
    const presets = SUB_GENRES_BY_GENRE[draft.primaryGenre] || [];
    const customRelSub = Boolean(draft.subGenre && !presets.includes(draft.subGenre));
    const nextTrackCustom: Record<string, boolean> = {};
    for (const t of draft.tracks) {
      const tPresets = SUB_GENRES_BY_GENRE[t.genre] || [];
      if (t.subGenre && !tPresets.includes(t.subGenre)) {
        nextTrackCustom[t.id] = true;
      }
    }

    setStep(draft.step);
    setReleaseType(draft.releaseType);
    setReleaseName(draft.releaseName);
    setMainArtist(draft.mainArtist);
    setFeaturedArtists(draft.featuredArtists);
    setOtherArtists(draft.otherArtists);
    setLanguage(draft.language);
    setContentType(draft.contentType);
    setPrimaryGenre(draft.primaryGenre);
    setSubGenre(draft.subGenre);
    setReleaseCustomSubGenre(customRelSub);
    setTrackCustomSubGenres(nextTrackCustom);
    setLabelName(draft.labelName || defaultLabel);
    setUpc(draft.upc);
    setContentId(draft.contentId);
    setReleaseDate(draft.releaseDate || createDefaultReleaseDate(defaultReleaseDays));
    setCoverArtUrl(draft.coverArtUrl);
    setThumbnailUrl(draft.thumbnailUrl || '');
    setDriveFileId(draft.driveFileId || '');
    setThumbnailFallbackUrl(draft.thumbnailFallbackUrl || '');
    setPearReview(draft.pearReview || null);
    setPearReviewToken(draft.pearReviewToken || '');
    setPearCheckedMetaKey(draft.pearCheckedMetaKey || '');
    setPitchingNote(draft.pitchingNote);
    setTracks(draft.tracks);
    setCurrentDraftId(draft.id);
    setDraftSavedAt(draft.savedAt || null);
    setRestoredFromDraft(true);
  }

  function deleteDraftById(id: string, showToast = true) {
    const nextDrafts = savedDraftsRef.current.filter((d) => d.id !== id);
    updateSavedDrafts(nextDrafts);
    if (activeDraftIdRef.current === id) {
      resetWizard(false);
    }
    if (showToast) {
      onNotify('success', 'Draft deleted.');
    }
  }

  function startNewRelease() {
    const hadContent = hasDraftContent;
    if (hadContent) {
      persistDraftNow(false);
    }
    resetWizard(false);
    if (hadContent) {
      onNotify('success', 'Draft saved. You can now release a new track.');
    }
  }

  // Auto-save whenever user edits any field mid-distribution (disabled while editing an existing rejected release)
  useEffect(() => {
    if (hydratedDraftKeyRef.current !== draftsKey || submittedRelease || editingRelease) return;
    if (!hasDraftContent) return;
    const timer = window.setTimeout(() => {
      persistDraftNow(false);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    draftsKey,
    submittedRelease,
    editingRelease,
    hasDraftContent,
    step,
    releaseType,
    releaseName,
    mainArtist,
    featuredArtists,
    otherArtists,
    language,
    contentType,
    primaryGenre,
    subGenre,
    labelName,
    upc,
    contentId,
    lockedCLine,
    lockedPLine,
    releaseDate,
    coverArtUrl,
    pearReview,
    pearReviewToken,
    pearCheckedMetaKey,
    pitchingNote,
    tracks,
  ]);

  function resetWizard(clearActiveDraftFromStorage: boolean) {
    if (clearActiveDraftFromStorage && activeDraftIdRef.current) {
      const nextDrafts = savedDraftsRef.current.filter((d) => d.id !== activeDraftIdRef.current);
      updateSavedDrafts(nextDrafts);
    }
    setCurrentDraftId(null);
    setStep(1);
    setReleaseType('Single');
    setReleaseName('');
    setMainArtist(uniqueArtistNames[0] || '');
    setFeaturedArtists('');
    setOtherArtists('');
    setLanguage('English');
    setContentType('Original');
    setPrimaryGenre('Pop');
    setSubGenre('');
    setReleaseCustomSubGenre(false);
    setTrackCustomSubGenres({});
    setLabelName(defaultLabel);
    setUpc('');
    setContentId(true);
    setReleaseDate(createDefaultReleaseDate(defaultReleaseDays));
    setCoverArtUrl('');
    setThumbnailUrl('');
    setDriveFileId('');
    setThumbnailFallbackUrl('');
    setPearReview(null);
    setPearReviewToken('');
    setPearCheckedMetaKey('');
    setPearPendingFile(null);
    setPearModalOpen(false);
    setPearModalError('');
    setPearDurationMs(null);
    if (pearPreviewUrlRef.current) {
      URL.revokeObjectURL(pearPreviewUrlRef.current);
      pearPreviewUrlRef.current = '';
    }
    setPearPreviewUrl('');
    setPitchingNote('');
    setTracks([createBlankTrack(uniqueArtistNames[0] || '', 'Pop', 'English')]);
    setDraftSavedAt(null);
    setRestoredFromDraft(false);
  }

  function handleSelectType(type: ReleaseType) {
    setReleaseType(type);
    if (type === 'Single' && tracks.length > 1) {
      setTracks([tracks[0]]);
    } else if (type === 'EP' && tracks.length < 2) {
      setTracks([...tracks, createBlankTrack(mainArtist, primaryGenre, language)]);
    } else if (type === 'Album' && tracks.length < 3) {
      const needed = 3 - tracks.length;
      setTracks([
        ...tracks,
        ...Array.from({ length: needed }, () => createBlankTrack(mainArtist, primaryGenre, language)),
      ]);
    }
  }

  function updateTrack(index: number, patch: Partial<TrackItem>) {
    setTracks((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  }

  // Live 10-second countdown timer while Pear scans cover artwork in popup
  useEffect(() => {
    if (!pearModalOpen || pearModalPhase !== 'checking') return;
    const startedAt = Date.now();
    setPearElapsedMs(0);
    const intervalId = window.setInterval(() => {
      setPearElapsedMs(Math.min(10000, Date.now() - startedAt));
    }, 100);
    return () => window.clearInterval(intervalId);
  }, [pearModalOpen, pearModalPhase, pearPendingFile]);

  // Cleanup preview object URL and abort in-flight review on unmount
  useEffect(() => {
    return () => {
      pearAbortRef.current?.abort();
      if (pearPreviewUrlRef.current) {
        URL.revokeObjectURL(pearPreviewUrlRef.current);
        pearPreviewUrlRef.current = '';
      }
    };
  }, []);

  function setActivePearPreview(file: File) {
    if (pearPreviewUrlRef.current) {
      URL.revokeObjectURL(pearPreviewUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(file);
    pearPreviewUrlRef.current = nextUrl;
    setPearPreviewUrl(nextUrl);
  }

  function triggerCoverFilePicker() {
    if (uploadingCover || reviewingCover) return;
    coverInputRef.current?.click();
  }

  async function runPearCoverCheck(file: File) {
    const attemptId = ++pearAttemptRef.current;
    pearAbortRef.current?.abort();
    pearAbortRef.current = null;

    // Immediately show popup and lock out old artwork/token until Pear approves
    setPearPendingFile(file);
    setActivePearPreview(file);
    setPearModalOpen(true);
    setPearModalPhase('checking');
    setPearModalError('');
    setPearManualPermit('');
    setPearScanStage('primary');
    setPearDurationMs(null);
    setPearElapsedMs(0);
    setReviewingCover(true);
    setPearReview(null);
    setPearReviewToken('');
    setPearCheckedMetaKey('');
    setCoverArtUrl('');
    setThumbnailUrl('');
    setDriveFileId('');
    setThumbnailFallbackUrl('');

    const currentMetaKey = makePearMetaKey(releaseName, mainArtist, featuredArtists);
    const startedAt = Date.now();
    let approvedToken = '';
    try {
      // Automatic dual-pass scan: Pass 1 (768px sharp OCR) -> silent Pass 2 (576px compact backup) on any transient failure
      const passes: Array<{ size: number; quality: number; timeoutMs: number; stage: 'primary' | 'backup' }> = [
        { size: 768, quality: 0.82, timeoutMs: 32000, stage: 'primary' },
        { size: 576, quality: 0.76, timeoutMs: 28000, stage: 'backup' },
      ];

      let reviewRes: {
        review: PearCoverReview;
        reviewToken: string;
        metaKey?: string;
        manualFallbackPermit?: string;
      } | null = null;
      let lastErr: unknown = null;
      let issuedPermit = '';

      for (let i = 0; i < passes.length; i++) {
        const pass = passes[i];
        if (attemptId !== pearAttemptRef.current) return;
        setPearScanStage(pass.stage);
        const passController = new AbortController();
        pearAbortRef.current = passController;
        const timer = window.setTimeout(() => passController.abort(), pass.timeoutMs);

        try {
          const resized = await resizeImageForPearReview(file, pass.size, pass.quality);
          if (attemptId !== pearAttemptRef.current) return;

          reviewRes = await apiRequest<{
            review: PearCoverReview;
            reviewToken: string;
            metaKey?: string;
            manualFallbackPermit?: string;
          }>(
            '/api/pear/review-cover',
            {
              method: 'POST',
              signal: passController.signal,
              body: JSON.stringify({
                imageBase64: resized.base64,
                mimeType: resized.mimeType,
                releaseName: releaseName.trim(),
                mainArtist: mainArtist.trim(),
                featuredArtists: featuredArtists.trim(),
              }),
            },
          );
          break;
        } catch (passErr) {
          lastErr = passErr;
          if (
            passErr instanceof ApiError &&
            passErr.data &&
            typeof passErr.data === 'object' &&
            'manualFallbackPermit' in passErr.data &&
            typeof (passErr.data as { manualFallbackPermit?: unknown }).manualFallbackPermit === 'string'
          ) {
            issuedPermit = (passErr.data as { manualFallbackPermit: string }).manualFallbackPermit;
          }
          // Stop retrying immediately if user cancelled/replaced upload, API key auth failed, or server hit rate limits
          if (attemptId !== pearAttemptRef.current) return;
          if (passErr instanceof ApiError && (passErr.status === 403 || passErr.status === 429)) break;
          if (i < passes.length - 1) {
            await new Promise((r) => window.setTimeout(r, 350));
          }
        } finally {
          window.clearTimeout(timer);
        }
      }

      if (attemptId !== pearAttemptRef.current) return;
      if (!reviewRes) {
        if (issuedPermit) {
          setPearManualPermit(issuedPermit);
        }
        throw lastErr || new Error('Pear could not finish the cover scan. Please retry.');
      }

      const elapsed = Date.now() - startedAt;
      setPearDurationMs(elapsed);
      setPearReview(reviewRes.review);

      if (!reviewRes.review.approved) {
        setPearReviewToken('');
        setPearCheckedMetaKey('');
        setPearManualPermit(reviewRes.manualFallbackPermit || '');
        setPearModalPhase('rejected');
        onNotify(
          'error',
          reviewRes.review.reasons[0] ||
            'Pear rejected this cover art. Upload a compliant cover or submit for manual review.',
        );
        return;
      }

      approvedToken = reviewRes.reviewToken;
      if (!approvedToken) {
        throw new Error('Pear verification token missing. Please click Retry Check.');
      }
      setPearManualPermit('');
      setPearReviewToken(approvedToken);
      setPearCheckedMetaKey(reviewRes.metaKey || currentMetaKey);
      setPearModalPhase('approved');
    } catch (err) {
      if (attemptId !== pearAttemptRef.current) return;
      const elapsed = Date.now() - startedAt;
      setPearDurationMs(elapsed);
      const msg =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'Pear backup scan timed out. Please click Retry Check.'
          : err instanceof Error
            ? err.message
            : 'Pear could not verify the cover art right now. Please click Retry Check.';
      setPearReviewToken('');
      setPearCheckedMetaKey('');
      setPearModalError(msg);
      setPearModalPhase('error');
      onNotify('error', msg);
      return;
    } finally {
      if (attemptId === pearAttemptRef.current) {
        setReviewingCover(false);
      }
    }

    await uploadCoverMaster(file, attemptId, false);
  }

  async function uploadCoverMaster(file: File, attemptId: number, isManualFallback: boolean) {
    // Step B: Upload 3000x3000 JPG master to cloud storage
    setUploadingCover(true);
    setUploadCoverProgress(0);
    try {
      const res = await uploadMediaFile(file, {
        onProgress: (pct) => setUploadCoverProgress(pct),
        artistName: mainArtist || user.stageName || user.name,
        songTitle: releaseName.trim() || file.name.replace(/\.[^.]+$/, ''),
      });
      if (attemptId !== pearAttemptRef.current) return;
      setCoverArtUrl(res.url);

      // Always create a tiny 160x160 px JPEG backup (~4-8 KB) so artwork stays visible
      // even if the high-res 3000x3000 master is deleted from Cloudflare R2.
      try {
        const tiny = await generateSmallThumbnail(file, 160, 0.62);
        setThumbnailFallbackUrl(tiny.dataUrl);
        const driveToken = getCachedDriveToken();
        if (driveToken) {
          try {
            const driveRes = await uploadThumbnailToGoogleDrive(
              tiny.blob,
              releaseName.trim() || file.name.replace(/\.[^.]+$/, ''),
              driveToken,
            );
            setThumbnailUrl(driveRes.directEmbedUrl);
            setDriveFileId(driveRes.fileId);
            onNotify(
              'success',
              isManualFallback
                ? 'Cover uploaded for manual admin review + backup saved.'
                : 'Pear verified cover + saved backup to Google Drive.',
            );
          } catch (driveErr) {
            setThumbnailUrl(tiny.dataUrl);
            console.warn('Google Drive thumbnail upload skipped:', driveErr);
            onNotify(
              'success',
              isManualFallback
                ? 'Cover uploaded for manual admin review.'
                : 'Pear verified & uploaded 3000 × 3000 JPG cover.',
            );
          }
        } else {
          setThumbnailUrl(tiny.dataUrl);
          onNotify(
            'success',
            isManualFallback
              ? 'Cover uploaded for manual admin review.'
              : 'Pear verified & uploaded 3000 × 3000 JPG cover.',
          );
        }
      } catch {
        onNotify(
          'success',
          isManualFallback
            ? 'Cover uploaded for manual admin review.'
            : 'Pear verified & uploaded 3000 × 3000 JPG cover.',
        );
      }
    } catch (err) {
      if (attemptId !== pearAttemptRef.current) return;
      const uploadErr = err instanceof Error ? err.message : 'Cover upload failed.';
      setPearModalError(uploadErr);
      onNotify('error', uploadErr);
    } finally {
      if (attemptId === pearAttemptRef.current) {
        setUploadingCover(false);
        setUploadCoverProgress(0);
      }
    }
  }

  async function submitCoverForManualReview() {
    if (!pearPendingFile || !pearManualPermit || submittingManualCover || uploadingCover) return;
    const attemptId = ++pearAttemptRef.current;
    const currentMetaKey = makePearMetaKey(releaseName, mainArtist, featuredArtists);
    setPearModalOpen(true);
    setSubmittingManualCover(true);
    setPearModalError('');
    try {
      const manualRes = await apiRequest<{
        review: PearCoverReview;
        reviewToken: string;
        metaKey?: string;
      }>('/api/pear/manual-review-token', {
        method: 'POST',
        body: JSON.stringify({
          releaseName: releaseName.trim(),
          mainArtist: mainArtist.trim(),
          featuredArtists: featuredArtists.trim(),
          manualFallbackPermit: pearManualPermit,
          rejectedSummary:
            pearReview && !pearReview.approved ? pearReview.summary : undefined,
          rejectedReasons:
            pearReview && !pearReview.approved ? pearReview.reasons : undefined,
        }),
      });
      if (attemptId !== pearAttemptRef.current) return;
      setPearManualPermit('');
      setPearReview(manualRes.review);
      setPearReviewToken(manualRes.reviewToken);
      setPearCheckedMetaKey(manualRes.metaKey || currentMetaKey);
      setPearModalPhase('approved');
      await uploadCoverMaster(pearPendingFile, attemptId, true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not submit cover art for manual review. Please retry.';
      setPearModalError(msg);
      onNotify('error', msg);
    } finally {
      setSubmittingManualCover(false);
    }
  }

  async function handleCoverUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const isJpeg =
      file.type === 'image/jpeg' || /\.(jpe?g)$/i.test(file.name);
    if (!isJpeg) {
      e.target.value = '';
      onNotify('error', 'Cover artwork must be a JPG / JPEG image (3000 × 3000 px).');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => reject(new Error('Could not read image dimensions.'));
        img.src = objectUrl;
      });
      if (dims.width !== 3000 || dims.height !== 3000) {
        onNotify(
          'error',
          `Cover art must be exactly 3000 × 3000 px (yours is ${dims.width} × ${dims.height} px). Use the resize link below.`,
        );
        return;
      }
    } catch {
      onNotify('error', 'Could not read image file. Upload a valid 3000 × 3000 JPG.');
      return;
    } finally {
      URL.revokeObjectURL(objectUrl);
      e.target.value = '';
    }

    await runPearCoverCheck(file);
  }

  async function handleAudioUpload(index: number, e: ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    const isAllowedExt = /\.(wav|wave|mp3|flac)$/i.test(lower);
    const isAllowedMime = /audio\/(wav|x-wav|wave|vnd\.wave|x-pn-wav|l16|mpeg|mp3|flac|x-flac)/i.test(
      file.type || '',
    );
    if (!isAllowedExt && !isAllowedMime) {
      input.value = '';
      onNotify('error', 'Upload a valid WAV, FLAC, or MP3 audio file.');
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      input.value = '';
      onNotify('error', 'Audio file exceeds 120 MB limit. Upload a smaller file or use a Google Drive link.');
      return;
    }

    setUploadingTrackIdx(index);
    setUploadTrackProgress(0);
    try {
      const res = await uploadMediaFile(file, {
        onProgress: (pct) => setUploadTrackProgress(pct),
        artistName: tracks[index]?.mainArtist || mainArtist || user.stageName || user.name,
        songTitle:
          tracks[index]?.trackName?.trim() ||
          releaseName.trim() ||
          file.name.replace(/\.[^.]+$/, ''),
      });
      updateTrack(index, { audioUrl: res.url, audioFileName: res.name });
      onNotify('success', `Uploaded ${res.name} (100%)`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Audio upload failed.');
    } finally {
      input.value = '';
      setUploadingTrackIdx(null);
      setUploadTrackProgress(0);
    }
  }

  const editInitialMetaKey = editingRelease
    ? makePearMetaKey(
        editingRelease.releaseName,
        editingRelease.mainArtist,
        editingRelease.featuredArtists,
      )
    : '';
  const currentPearMetaKey = makePearMetaKey(releaseName, mainArtist, featuredArtists);
  const canReuseExistingPearReview = Boolean(
    editingRelease &&
      !pearReviewToken &&
      coverArtUrl.trim() &&
      coverArtUrl.trim() === (editingRelease.coverArtUrl || '').trim() &&
      editingRelease.pearCoverReview?.approved &&
      currentPearMetaKey === editInitialMetaKey,
  );
  const isPearMetaStale = Boolean(
    (pearReviewToken && pearCheckedMetaKey && pearCheckedMetaKey !== currentPearMetaKey) ||
      (editingRelease &&
        !pearReviewToken &&
        coverArtUrl.trim() &&
        coverArtUrl.trim() === (editingRelease.coverArtUrl || '').trim() &&
        currentPearMetaKey !== editInitialMetaKey),
  );

  function validateStep1(): string | null {
    if (uniqueArtistNames.length === 0) {
      return 'Add at least one artist in Manage Artists first.';
    }
    if (!releaseName.trim()) {
      return 'Release name is required.';
    }
    if (!mainArtist.trim()) {
      return 'Select a main artist from Manage Artists.';
    }
    if (!primaryGenre.trim() || !subGenre.trim()) {
      return 'Select both Primary Genre and Sub-Genre.';
    }
    if (!language.trim()) {
      return 'Select a release language.';
    }
    if (!releaseDate.trim()) {
      return 'Select a target release date.';
    }
    return null;
  }

  function validateStep2Cover(): string | null {
    if (reviewingCover) {
      return 'Wait a moment — Pear is reviewing your cover artwork.';
    }
    if (uploadingCover) {
      return 'Wait a moment — cover artwork is still uploading.';
    }
    if (pearReview && !pearReview.approved) {
      return 'Cover art was rejected by Pear. Upload a compliant 3000 × 3000 JPG first.';
    }
    if (!coverArtUrl.trim()) {
      return 'Upload a 3000 × 3000 JPG cover artwork before continuing.';
    }
    if (isPearMetaStale) {
      return 'Song title or artist name changed after Pear check. Please upload/re-verify your cover art.';
    }
    if (!pearReviewToken && !canReuseExistingPearReview) {
      return 'Pear cover art verification is required. Re-upload your 3000 × 3000 JPG so Pear can verify it.';
    }
    return null;
  }

  function validateStep3Tracks(): string | null {
    if (uniqueArtistNames.length === 0) {
      return 'Add at least one artist in Manage Artists first.';
    }
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      const label = `Track ${i + 1}`;
      if (!t.trackName.trim()) return `${label}: Track name is required.`;
      if (!t.mainArtist.trim()) return `${label}: Select a main artist.`;
      if (!t.producer.trim()) return `${label}: Producer name is required.`;
      if (!t.lyricist.trim()) return `${label}: Lyricist full name is required.`;
      if (!hasFullName(t.lyricist)) {
        return `${label}: Enter Lyricist full name (first and last name, e.g., Amitabh Bhattacharya).`;
      }
      if (!t.composer.trim()) return `${label}: Composer full name is required.`;
      if (!hasFullName(t.composer)) {
        return `${label}: Enter Composer full name (first and last name, e.g., Pritam Chakraborty).`;
      }
      if (!t.genre.trim() || !t.subGenre.trim()) {
        return `${label}: Select both Genre and Sub-Genre.`;
      }
      if (!t.language.trim()) return `${label}: Select a language.`;
      const crbt = (t.crbtCut || '').trim();
      if (!crbt) {
        return `${label}: CRBT Cut timestamp is required in 00:00 format (e.g., 00:45).`;
      }
      if (!isValidCrbtCut(crbt)) {
        return `${label}: Enter CRBT Cut in strict 00:00 (MM:SS) format (e.g., 00:45 or 01:15).`;
      }
      const hasAudio = Boolean(t.audioUrl.trim());
      const drive = t.driveLink.trim();
      const hasDrive = Boolean(drive);
      if (!hasAudio && !hasDrive) {
        return `${label}: Upload an audio master (WAV/FLAC/MP3) OR provide a Google Drive link.`;
      }
      if (hasDrive && !/^https?:\/\//i.test(drive)) {
        return `${label}: Google Drive link must start with https:// or http://.`;
      }
    }
    return null;
  }

  function nextFromStep1() {
    const err = validateStep1();
    if (err) {
      onNotify('error', err);
      return;
    }
    setTracks((prev) =>
      prev.map((t, i) => ({
        ...t,
        trackName: i === 0 && !t.trackName && releaseType === 'Single' ? releaseName : t.trackName,
        mainArtist: t.mainArtist || mainArtist,
        genre: t.genre || primaryGenre,
        subGenre: t.subGenre || subGenre,
        language: t.language || language,
      })),
    );
    setStep(2);
  }

  function nextFromStep2() {
    const err = validateStep2Cover();
    if (err) {
      onNotify('error', err);
      return;
    }
    setStep(3);
  }

  function nextFromStep3() {
    const err = validateStep3Tracks();
    if (err) {
      onNotify('error', err);
      return;
    }
    setStep(4);
  }

  async function handleSubmit() {
    const step1Err = validateStep1();
    if (step1Err) {
      onNotify('error', step1Err);
      setStep(1);
      return;
    }
    const step2Err = validateStep2Cover();
    if (step2Err) {
      onNotify('error', step2Err);
      setStep(2);
      return;
    }
    const step3Err = validateStep3Tracks();
    if (step3Err) {
      onNotify('error', step3Err);
      setStep(3);
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        asUserId: impersonatingUserId || undefined,
        releaseName,
        releaseType,
        mainArtist,
        featuredArtists,
        otherArtists,
        language,
        contentType,
        primaryGenre,
        subGenre,
        labelName,
        upc,
        contentId,
        cLine: lockedCLine,
        pLine: lockedPLine,
        releaseDate,
        coverArtUrl,
        thumbnailUrl: thumbnailUrl || undefined,
        driveFileId: driveFileId || undefined,
        thumbnailFallbackUrl: thumbnailFallbackUrl || undefined,
        pearReviewToken: pearReviewToken || undefined,
        pitchingNote,
        tracks,
      };

      if (editingRelease) {
        const res = await apiRequest<{ release: ReleaseRecord }>(
          `/api/releases/${editingRelease.id}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          },
        );
        setSubmittedRelease(res.release);
        onUpdated?.(res.release);
        onNotify(
          'success',
          `Release updated and re-submitted for ${planConfig.releaseDays}-day review.`,
        );
      } else {
        const res = await apiRequest<{ release: ReleaseRecord }>('/api/releases', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (activeDraftIdRef.current) {
          const nextDrafts = savedDraftsRef.current.filter((d) => d.id !== activeDraftIdRef.current);
          updateSavedDrafts(nextDrafts);
        }
        setCurrentDraftId(null);
        setDraftSavedAt(null);
        setRestoredFromDraft(false);
        setSubmittedRelease(res.release);
        onCreated(res.release);
        onNotify('success', `Release submitted for ${planConfig.releaseDays}-day release review.`);
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : editingRelease
            ? 'Could not resubmit release.'
            : 'Could not submit release.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedRelease) {
    return (
      <ReleaseSuccessView
        release={submittedRelease}
        user={user}
        onSubmitAnother={() => {
          setSubmittedRelease(null);
          if (editingRelease) {
            onCancelEdit?.();
          } else {
            resetWizard(false);
          }
        }}
        onViewCatalogue={onGoCatalogue}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Stepper */}
      <div className="yume-card rounded-[22px] sm:rounded-[26px] p-3.5 sm:p-5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 sm:gap-4">
        <div className="grid grid-cols-4 sm:flex sm:items-center gap-1.5 sm:gap-2.5 w-full sm:w-auto">
          {[
            { num: 1 as const, shortLabel: 'Details', label: 'Release Details' },
            { num: 2 as const, shortLabel: 'Cover', label: 'Cover Art' },
            { num: 3 as const, shortLabel: 'Tracks', label: 'Tracklist & Masters' },
            { num: 4 as const, shortLabel: 'Review', label: editingRelease ? 'Review & Resubmit' : 'Review & Submit' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => s.num < step && setStep(s.num)}
              className={`min-h-[44px] sm:min-h-[40px] px-1.5 sm:px-3.5 py-2 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap cursor-pointer text-center ${
                step === s.num
                  ? 'bg-[#cfa7b8] text-[#16141d]'
                  : step > s.num
                    ? 'bg-[#c4d1ca]/20 text-[#c4d1ca]'
                    : 'bg-white/6 text-[#a198ac]'
              }`}
            >
              <span className="sm:hidden">{s.num}. {s.shortLabel}</span>
              <span className="hidden sm:inline">{s.num}. {s.label}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col xs:flex-row sm:flex-row sm:flex-wrap items-start xs:items-center justify-between sm:justify-end gap-2 sm:gap-3 text-xs text-[#a198ac]">
          {!editingRelease && draftSavedAt && (
            <span className="inline-flex items-center gap-1.5 text-[#c4d1ca] font-medium">
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>
                Draft auto-saved{' '}
                {new Date(draftSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </span>
          )}
          {(editingRelease || !draftSavedAt) && (
            <span className="text-[11px] sm:text-xs leading-snug">
              {planConfig.badgeLabel} · {planConfig.releaseTimeText} · {planConfig.royaltyText}
            </span>
          )}
          {editingRelease && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="w-full xs:w-auto inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 min-h-[44px] sm:min-h-[36px] py-1.5 text-xs sm:text-[11px] font-semibold bg-white/8 hover:bg-white/14 border border-white/12 text-[#e4dfe9] cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Cancel Edit</span>
            </button>
          )}
          {!editingRelease && (hasDraftContent || activeDraftId !== null) && (
            <button
              type="button"
              onClick={startNewRelease}
              className="w-full xs:w-auto inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 min-h-[44px] sm:min-h-[36px] py-1.5 text-xs sm:text-[11px] font-semibold bg-[#cfa7b8]/15 hover:bg-[#cfa7b8]/25 border border-[#cfa7b8]/30 text-[#e4dfe9] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Start New Release</span>
            </button>
          )}
        </div>
      </div>

      {/* Rejected Release Edit Banner */}
      {editingRelease && (
        <div className="rounded-2xl bg-[#d49a9e]/12 border border-[#d49a9e]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#e4dfe9] min-w-0">
            <AlertCircle className="w-4 h-4 text-[#dfb0b3] shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <p className="font-bold text-[#dfb0b3]">
                Editing Rejected Release: {editingRelease.releaseName}
              </p>
              <p className="text-[#e4dfe9]/90 leading-relaxed break-words">
                {editingRelease.reviewerFeedback
                  ? `Rejection Reason: ${editingRelease.reviewerFeedback}`
                  : 'Update the metadata, cover art, or track audio and re-submit to send it back to Admin review.'}
              </p>
            </div>
          </div>
          {onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="shrink-0 min-h-[38px] rounded-full px-4 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/16 text-[#e4dfe9] cursor-pointer"
            >
              Back to Catalogue
            </button>
          )}
        </div>
      )}

      {/* Active Draft Editing Banner */}
      {!editingRelease && restoredFromDraft && activeDraftId && (
        <div className="rounded-2xl bg-[#c4d1ca]/10 border border-[#c4d1ca]/25 p-3.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-xs text-[#e4dfe9] min-w-0">
            <Save className="w-4 h-4 text-[#c4d1ca] shrink-0 mt-0.5 sm:mt-0" />
            <span className="leading-relaxed">
              Editing saved draft:{' '}
              <strong>{releaseName.trim() || 'Untitled Draft'}</strong>
              {draftSavedAt
                ? ` (${new Date(draftSavedAt).toLocaleString([], {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })})`
                : ''}
              . Other drafts remain safe.
            </span>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={startNewRelease}
              className="min-h-[44px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs sm:text-[11px] font-semibold text-[#16141d] bg-[#c4d1ca] hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Release</span>
            </button>
            <button
              type="button"
              onClick={() => deleteDraftById(activeDraftId, true)}
              className="min-h-[44px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs sm:text-[11px] font-semibold text-[#dfb0b3] bg-[#d49a9e]/12 hover:bg-[#d49a9e]/22 border border-[#d49a9e]/25 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Delete Draft</span>
            </button>
          </div>
        </div>
      )}

      {/* Saved Drafts List — allows releasing more tracks while drafts stay saved */}
      {!editingRelease && savedDrafts.length > 0 && (
        <div className="yume-card rounded-[24px] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Save className="w-4 h-4 text-[#cfa7b8]" />
              <h3 className="text-sm font-semibold text-[#e4dfe9]">
                Saved Drafts ({savedDrafts.length})
              </h3>
            </div>
            <span className="text-[11px] text-[#a198ac]">
              Start and submit another release anytime without losing your saved drafts.
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedDrafts.map((d) => {
              const isEditing = d.id === activeDraftId;
              return (
                <div
                  key={d.id}
                  className={`rounded-2xl p-3 flex flex-col xs:flex-row xs:items-center justify-between gap-3 border transition-colors ${
                    isEditing
                      ? 'bg-[#c4d1ca]/10 border-[#c4d1ca]/35'
                      : 'bg-white/[0.03] border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {d.coverArtUrl ? (
                      <CoverArt
                        src={d.coverArtUrl}
                        thumbnailUrl={d.thumbnailUrl}
                        fallbackUrl={d.thumbnailFallbackUrl}
                        alt={d.releaseName || 'Draft cover'}
                        className="w-11 h-11 rounded-xl shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-white/6 border border-white/10 flex items-center justify-center shrink-0">
                        <Music2 className="w-4 h-4 text-[#a198ac]" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold text-[#e4dfe9] truncate">
                          {d.releaseName.trim() || 'Untitled Draft'}
                        </p>
                        {isEditing && (
                          <span className="text-[10px] font-semibold text-[#c4d1ca] shrink-0">
                            Editing
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#a198ac] truncate">
                        {d.releaseType} · {d.mainArtist || 'No artist'} · {d.tracks.length}{' '}
                        {d.tracks.length === 1 ? 'track' : 'tracks'}
                        {d.savedAt
                          ? ` · ${new Date(d.savedAt).toLocaleString([], {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => loadDraftIntoForm(d)}
                        className="flex-1 xs:flex-initial min-h-[44px] sm:min-h-[34px] rounded-full px-4 sm:px-3 py-1.5 text-xs sm:text-[11px] font-semibold bg-[#cfa7b8]/18 hover:bg-[#cfa7b8]/30 text-[#e4dfe9] cursor-pointer"
                      >
                        Resume
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteDraftById(d.id, true)}
                      title="Delete draft"
                      aria-label={`Delete draft ${d.releaseName.trim() || 'Untitled Draft'}`}
                      className="w-11 h-11 sm:w-8 sm:h-8 rounded-full inline-flex items-center justify-center text-[#dfb0b3] bg-[#d49a9e]/10 hover:bg-[#d49a9e]/22 border border-[#d49a9e]/20 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Empty Manage Artists Roster Notice */}
      {uniqueArtistNames.length === 0 && (
        <div className="rounded-2xl bg-[#d49a9e]/10 border border-[#d49a9e]/30 p-3.5 sm:px-4 sm:py-3.5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-xs text-[#e4dfe9]">
            <Users className="w-4 h-4 text-[#dfb0b3] shrink-0 mt-0.5 sm:mt-0" />
            <span className="leading-relaxed">
              Add artists first — only artists from your <strong>Manage Artists</strong> roster can be used as Main or Featured Artist.
            </span>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => openAddArtistModal({ scope: 'release-main' })}
              className="min-h-[44px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold bg-[#cfa7b8] text-[#16141d] cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Artist</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (hasDraftContent) persistDraftNow(false);
                onGoArtists();
              }}
              className="min-h-[44px] sm:min-h-[34px] rounded-full px-3.5 py-1.5 text-xs font-semibold bg-white/8 hover:bg-white/14 border border-white/12 text-[#e4dfe9] cursor-pointer whitespace-nowrap"
            >
              Manage Artists
            </button>
          </div>
        </div>
      )}

      {/* Step 1: Release Metadata */}
      {step === 1 && (
        <div className="yume-panel rounded-[24px] sm:rounded-[30px] p-4 sm:p-8 space-y-5 sm:space-y-6">
          {/* Format selector */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 sm:gap-4">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#e4dfe9]">Release Format & Metadata</h2>
              <p className="text-xs text-[#a198ac] mt-1">
                Choose Single, EP, or Album and fill your song &amp; artist details first so Pear can match your cover art next.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#14121b]/70 border border-white/10 w-full sm:w-auto">
              {(['Single', 'EP', 'Album'] as ReleaseType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleSelectType(type)}
                  className={`flex-1 sm:flex-initial min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    releaseType === type
                      ? 'bg-[#cfa7b8] text-[#16141d]'
                      : 'text-[#a198ac] hover:text-[#e4dfe9]'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:gap-6">
            {/* Metadata fields (Full-width before Cover Art Step) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-[#a198ac]">Album / Release Name *</span>
                <input
                  type="text"
                  value={releaseName}
                  onChange={(e) => setReleaseName(e.target.value)}
                  placeholder="Midnight Reverie"
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                />
              </label>

              <div className="block">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#a198ac]">Main Artist *</span>
                  <button
                    type="button"
                    onClick={() => openAddArtistModal({ scope: 'release-main' })}
                    className="inline-flex items-center gap-1 rounded-full bg-white/6 hover:bg-white/12 px-2.5 py-1 min-h-[34px] sm:min-h-0 sm:bg-transparent sm:px-1 sm:py-0 text-[11px] font-semibold text-[#c4d1ca] hover:text-[#e4dfe9] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Artist</span>
                  </button>
                </div>
                <select
                  value={mainArtist}
                  onChange={(e) => {
                    const nextMain = e.target.value;
                    setMainArtist(nextMain);
                    setFeaturedArtists((prev) => filterToRoster(prev, nextMain.toLowerCase()));
                  }}
                  disabled={uniqueArtistNames.length === 0}
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm disabled:opacity-60"
                >
                  {uniqueArtistNames.length === 0 ? (
                    <option value="">No artists in Manage Artists</option>
                  ) : (
                    <>
                      <option value="">Select artist...</option>
                      {uniqueArtistNames.map((name) => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </>
                  )}
                </select>
              </div>

              <div className="block">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#a198ac]">Featured Artists (Optional)</span>
                  <div className="flex items-center gap-1.5 sm:gap-2.5">
                    <button
                      type="button"
                      onClick={() => openAddArtistModal({ scope: 'release-featured' })}
                      className="inline-flex items-center gap-1 rounded-full bg-white/6 hover:bg-white/12 px-2.5 py-1 min-h-[34px] sm:min-h-0 sm:bg-transparent sm:px-1 sm:py-0 text-[11px] font-semibold text-[#c4d1ca] hover:text-[#e4dfe9] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Artist</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (hasDraftContent) persistDraftNow(false);
                        onGoArtists();
                      }}
                      className="rounded-full bg-white/6 hover:bg-white/12 px-2.5 py-1 min-h-[34px] sm:min-h-0 sm:bg-transparent sm:px-1 sm:py-0 text-[11px] font-semibold text-[#cfa7b8] hover:underline cursor-pointer"
                    >
                      Manage
                    </button>
                  </div>
                </div>
                {(() => {
                  const featCandidates = uniqueArtistNames.filter(
                    (n) => n.toLowerCase() !== mainArtist.toLowerCase(),
                  );
                  const selectedSet = new Set(
                    parseArtistCsv(featuredArtists).map((n) => n.toLowerCase()),
                  );
                  if (featCandidates.length === 0) {
                    return (
                      <div className="mt-1.5 rounded-xl bg-[#14121b]/45 border border-white/10 px-3.5 py-2.5 text-xs text-[#a198ac]">
                        {uniqueArtistNames.length === 0
                          ? 'Add artists in Manage Artists first.'
                          : 'Add more artists in Manage Artists to feature them.'}
                      </div>
                    );
                  }
                  return (
                    <div className="mt-1.5 flex flex-wrap gap-2 sm:gap-1.5 rounded-xl bg-[#14121b]/45 border border-white/10 p-2.5 sm:p-2 min-h-[44px]">
                      {featCandidates.map((name) => {
                        const active = selectedSet.has(name.toLowerCase());
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setFeaturedArtists((prev) => toggleArtistInCsv(prev, name))}
                            className={`inline-flex items-center gap-1 rounded-full min-h-[38px] sm:min-h-[30px] px-3.5 sm:px-3 py-1.5 sm:py-1 text-xs font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#c4d1ca] text-[#16141d]'
                                : 'bg-white/8 text-[#a198ac] hover:text-[#e4dfe9] hover:bg-white/14'
                            }`}
                          >
                            {active && <Check className="w-3 h-3" />}
                            <span>{name}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Other Artists / Contributors</span>
                <input
                  type="text"
                  value={otherArtists}
                  onChange={(e) => setOtherArtists(e.target.value)}
                  placeholder="Remixer, producer, etc."
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Imprint Label (Locked by Admin)</span>
                {labels.length <= 1 ? (
                  <div className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-2 text-[#e4dfe9] opacity-90 cursor-not-allowed">
                    <span className="font-semibold truncate">{defaultLabel}</span>
                    <Lock className="w-3.5 h-3.5 text-[#c4d1ca] shrink-0" />
                  </div>
                ) : (
                  <select
                    value={labelName}
                    onChange={(e) => setLabelName(e.target.value)}
                    className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                  >
                    {labels.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.name} {l.isGlobal ? '(Global)' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Primary Genre *</span>
                <select
                  value={primaryGenre}
                  onChange={(e) => {
                    const nextGenre = e.target.value;
                    setPrimaryGenre(nextGenre);
                    const allowedSubs = SUB_GENRES_BY_GENRE[nextGenre] || [];
                    if (subGenre && !allowedSubs.includes(subGenre)) {
                      setSubGenre('');
                      setReleaseCustomSubGenre(false);
                    }
                  }}
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                >
                  {GENRES.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </label>
              <div className="block">
                <span className="text-xs font-medium text-[#a198ac]">Sub-Genre *</span>
                {(() => {
                  const subOptions = SUB_GENRES_BY_GENRE[primaryGenre] || [];
                  const isCustom =
                    releaseCustomSubGenre || (Boolean(subGenre) && !subOptions.includes(subGenre));
                  return (
                    <div className="mt-1.5 space-y-2">
                      <select
                        value={isCustom ? CUSTOM_SUB_GENRE : subGenre}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === CUSTOM_SUB_GENRE) {
                            setReleaseCustomSubGenre(true);
                            if (subOptions.includes(subGenre)) setSubGenre('');
                          } else {
                            setReleaseCustomSubGenre(false);
                            setSubGenre(val);
                          }
                        }}
                        className="w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                      >
                        <option value="">Select sub-genre...</option>
                        {subOptions.map((sg) => (
                          <option key={sg} value={sg}>{sg}</option>
                        ))}
                        <option value={CUSTOM_SUB_GENRE}>Other (Custom)</option>
                      </select>
                      {isCustom && (
                        <input
                          type="text"
                          value={subGenre}
                          onChange={(e) => setSubGenre(e.target.value)}
                          placeholder="Enter custom sub-genre..."
                          className="w-full yume-input rounded-xl px-4 py-2 text-sm"
                        />
                      )}
                    </div>
                  );
                })()}
              </div>

              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Language *</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Content Type *</span>
                <select
                  value={contentType}
                  onChange={(e) => setContentType(e.target.value as ContentType)}
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                >
                  {CONTENT_TYPES.map((ct) => (
                    <option key={ct} value={ct}>{ct}</option>
                  ))}
                </select>
              </label>

              <div className="block">
                <span className="text-xs font-medium text-[#a198ac]">C-Line (© — Locked to Label)</span>
                <div className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-2 text-[#e4dfe9] opacity-90 cursor-not-allowed">
                  <span className="font-semibold truncate">{lockedCLine}</span>
                  <Lock className="w-3.5 h-3.5 text-[#c4d1ca] shrink-0" />
                </div>
              </div>

              <div className="block">
                <span className="text-xs font-medium text-[#a198ac]">P-Line (℗ — Locked to Label)</span>
                <div className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-2 text-[#e4dfe9] opacity-90 cursor-not-allowed">
                  <span className="font-semibold truncate">{lockedPLine}</span>
                  <Lock className="w-3.5 h-3.5 text-[#c4d1ca] shrink-0" />
                </div>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Target Release Date *</span>
                <input
                  type="date"
                  value={releaseDate}
                  onChange={(e) => setReleaseDate(e.target.value)}
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm font-tabular"
                />
                <span className="mt-1 block text-[11px] text-[#a198ac]">
                  {planConfig.label}: {planConfig.releaseTimeText} (earliest recommended: {recommendedMinReleaseDate})
                </span>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">UPC (Optional)</span>
                <input
                  type="text"
                  value={upc}
                  onChange={(e) => setUpc(e.target.value)}
                  placeholder="Leave blank if none"
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm font-mono font-tabular"
                />
              </label>

              <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 rounded-2xl bg-[#14121b]/55 border border-white/10 px-4 py-3.5 sm:py-3">
                <div>
                  <p className="text-sm font-semibold text-[#e4dfe9]">Content ID Protection</p>
                  <p className="text-xs text-[#a198ac]">Enable automated audio fingerprinting on eligible original tracks.</p>
                </div>
                <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 rounded-full bg-[#1a1723] border border-white/10 p-1 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    aria-pressed={contentId}
                    onClick={() => setContentId(true)}
                    className={`min-h-[40px] sm:min-h-0 rounded-full px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      contentId
                        ? 'bg-[#c4d1ca] text-[#16141d]'
                        : 'text-[#a198ac] hover:text-[#e4dfe9]'
                    }`}
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    aria-pressed={!contentId}
                    onClick={() => setContentId(false)}
                    className={`min-h-[40px] sm:min-h-0 rounded-full px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      !contentId
                        ? 'bg-[#cfa7b8] text-[#16141d]'
                        : 'text-[#a198ac] hover:text-[#e4dfe9]'
                    }`}
                  >
                    No
                  </button>
                </div>
              </div>

              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-[#a198ac]">Special Pitching / Editorial Note</span>
                <textarea
                  rows={3}
                  value={pitchingNote}
                  onChange={(e) => setPitchingNote(e.target.value)}
                  placeholder="Describe the story, mood, marketing plan, or playlist fit for reviewers..."
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm resize-none"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pt-2">
            {!editingRelease ? (
              <button
                type="button"
                onClick={() => persistDraftNow(true)}
                className="w-full sm:w-auto rounded-full px-5 min-h-[46px] py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 border border-white/10 text-[#e4dfe9] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-[#c4d1ca]" />
                <span>Save Draft</span>
              </button>
            ) : (
              <div />
            )}
            <button
              type="button"
              onClick={nextFromStep1}
              className="w-full sm:w-auto yume-cta rounded-full px-6 min-h-[48px] py-3 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Continue to Cover Art</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Cover Art & Pear Verification (after Release Name & Artist are entered) */}
      {step === 2 && (
        <div className="yume-panel rounded-[24px] sm:rounded-[30px] p-4 sm:p-8 space-y-5 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#e4dfe9]">Cover Artwork &amp; Pear Check</h2>
              <p className="text-xs text-[#a198ac] mt-1">
                Pear matches your 3000 × 3000 JPG directly against the release title &amp; artists you entered in Step 1.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-full bg-white/8 hover:bg-white/14 border border-white/10 px-3.5 min-h-[40px] py-1.5 text-xs font-semibold text-[#e4dfe9] cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Edit Details</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
            {/* Artwork Upload Card */}
            <div className="lg:col-span-5 space-y-3">
              <div className="yume-card rounded-3xl p-4 sm:p-5 space-y-3.5 w-full">
                <CoverArt
                  src={coverArtUrl}
                  thumbnailUrl={thumbnailUrl}
                  fallbackUrl={thumbnailFallbackUrl}
                  alt="Release cover preview"
                  className="w-full max-w-[260px] sm:max-w-[300px] lg:max-w-none mx-auto aspect-square rounded-2xl"
                />
                <label className={`flex items-center justify-center gap-2 w-full rounded-full min-h-[48px] py-2.5 px-4 border text-xs font-bold transition-colors ${
                  reviewingCover || uploadingCover
                    ? 'bg-white/6 border-white/10 text-[#a198ac] cursor-wait'
                    : (pearReview && !pearReview.approved) || isPearMetaStale
                      ? 'bg-[#d49a9e]/20 hover:bg-[#d49a9e]/30 border-[#d49a9e]/45 text-[#dfb0b3] cursor-pointer'
                      : 'bg-white/10 hover:bg-white/18 border-white/12 text-[#e4dfe9] cursor-pointer'
                }`}>
                  {reviewingCover ? (
                    <PearMark className="w-4 h-4 text-[#c4d1ca] animate-pulse" />
                  ) : (
                    <Upload className="w-4 h-4 text-[#cfa7b8]" />
                  )}
                  <span>
                    {reviewingCover
                      ? 'Pear is checking cover…'
                      : uploadingCover
                        ? `Uploading ${uploadCoverProgress}%`
                        : pearReview && !pearReview.approved
                          ? 'Upload New Cover Art'
                          : isPearMetaStale
                            ? 'Upload / Re-verify Cover Art'
                            : coverArtUrl
                              ? 'Replace 3000×3000 JPG'
                              : 'Upload 3000×3000 JPG'}
                  </span>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/jpeg,.jpg,.jpeg"
                    disabled={uploadingCover || reviewingCover}
                    onChange={handleCoverUpload}
                    className="sr-only"
                  />
                </label>

                {reviewingCover && (
                  <button
                    type="button"
                    onClick={() => setPearModalOpen(true)}
                    className="w-full text-[11px] text-center text-[#c4d1ca] underline underline-offset-2 cursor-pointer"
                  >
                    Pear is checking in popup… Tap to open
                  </button>
                )}

                {uploadingCover && (
                  <div className="space-y-1">
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#cfa7b8] transition-all duration-150"
                        style={{ width: `${uploadCoverProgress}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-center text-[#c4d1ca] font-tabular">
                      Uploading cover art… {uploadCoverProgress}%
                    </p>
                  </div>
                )}

                {isPearMetaStale && pearPendingFile && !reviewingCover && !uploadingCover && (
                  <button
                    type="button"
                    onClick={() => void runPearCoverCheck(pearPendingFile)}
                    className="w-full min-h-[44px] rounded-full py-2 px-4 text-xs font-bold text-[#16141d] bg-[#dfc28a] hover:bg-[#e8cfa0] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Re-verify Current Artwork with Pear</span>
                  </button>
                )}

                {coverArtUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoverArtUrl('');
                      setThumbnailUrl('');
                      setDriveFileId('');
                      setThumbnailFallbackUrl('');
                      setPearReview(null);
                      setPearReviewToken('');
                      setPearCheckedMetaKey('');
                      setPearPendingFile(null);
                      setPearDurationMs(null);
                      setPearModalError('');
                      if (pearPreviewUrlRef.current) {
                        URL.revokeObjectURL(pearPreviewUrlRef.current);
                        pearPreviewUrlRef.current = '';
                      }
                      setPearPreviewUrl('');
                    }}
                    className="w-full min-h-[42px] sm:min-h-[38px] rounded-full py-2 px-4 text-xs font-semibold text-[#dfb0b3] bg-[#d49a9e]/10 hover:bg-[#d49a9e]/20 border border-[#d49a9e]/25 transition-colors cursor-pointer"
                  >
                    Remove Artwork
                  </button>
                )}

                <a
                  href="https://imresizer.com/resize-image-to-3000x3000"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 w-full min-h-[42px] sm:min-h-[38px] rounded-xl bg-[#14121b]/65 hover:bg-[#14121b] border border-[#c4d1ca]/25 px-3 py-2 text-[11px] font-semibold text-[#c4d1ca] transition-colors"
                >
                  <span>Resize / Convert to 3000×3000 JPG</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
            </div>

            {/* Locked Metadata + Pear Checklist Column */}
            <div className="lg:col-span-7 space-y-4">
              <div className="yume-card rounded-3xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#c4d1ca]">
                  <PearMark className="w-4 h-4 shrink-0" />
                  <h3 className="text-xs font-bold uppercase tracking-wider">Pear Will Match Against</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3 min-w-0">
                    <p className="text-[11px] text-[#a198ac]">Song / Release Name</p>
                    <p className="font-bold text-[#e4dfe9] mt-0.5 break-words">{releaseName || '—'}</p>
                  </div>
                  <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3 min-w-0">
                    <p className="text-[11px] text-[#a198ac]">Main Artist</p>
                    <p className="font-bold text-[#cfa7b8] mt-0.5 break-words">{mainArtist || '—'}</p>
                  </div>
                  <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3 min-w-0">
                    <p className="text-[11px] text-[#a198ac]">Featured Artist(s)</p>
                    <p className="font-semibold text-[#e4dfe9] mt-0.5 break-words">
                      {featuredArtists.trim() ? `feat. ${featuredArtists.trim()}` : 'None'}
                    </p>
                  </div>
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[11px] text-[#a198ac]">
                  <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#c4d1ca] shrink-0" /> Exact 3000 × 3000 px JPG</li>
                  <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#c4d1ca] shrink-0" /> Main artist without ft. / feat. / featuring</li>
                  <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#c4d1ca] shrink-0" /> Featured artist requires ft. / feat. / featuring</li>
                  <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#c4d1ca] shrink-0" /> No company logos (Parental Advisory OK)</li>
                  <li className="flex items-center gap-1.5 sm:col-span-2"><Check className="w-3.5 h-3.5 text-[#c4d1ca] shrink-0" /> Normal numbers OK — no phone / WhatsApp numbers, QR, or barcodes</li>
                </ul>
              </div>

              {pearReview && !pearReview.approved && (
                <div className="rounded-3xl bg-[#d49a9e]/12 border border-[#d49a9e]/35 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-[#dfb0b3]">
                    <PearMark className="w-4 h-4 shrink-0" />
                    <span className="text-sm font-bold">Pear Rejected Cover Art</span>
                  </div>
                  <p className="text-xs text-[#e4dfe9]/90 leading-snug">
                    {pearReview.summary}
                  </p>
                  {pearReview.reasons.length > 0 && (
                    <ul className="space-y-1.5 text-xs text-[#dfb0b3]">
                      {pearReview.reasons.map((reason, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <X className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span className="leading-snug">{reason}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1 text-[11px]">
                    {[
                      { label: 'Song Name', ok: pearReview.checks.hasSongName },
                      { label: 'Artist Name', ok: pearReview.checks.hasArtistName },
                      { label: 'Feat / Ft Prefix', ok: pearReview.checks.featuredPrefixOk },
                      { label: 'No Company Logo', ok: pearReview.checks.noCompanyLogo },
                      { label: 'No Phone No.', ok: pearReview.checks.noNumbers },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 border ${
                          item.ok
                            ? 'bg-[#c4d1ca]/10 border-[#c4d1ca]/25 text-[#c4d1ca]'
                            : 'bg-[#d49a9e]/15 border-[#d49a9e]/35 text-[#dfb0b3]'
                        }`}
                      >
                        {item.ok ? <Check className="w-3.5 h-3.5 shrink-0" /> : <X className="w-3.5 h-3.5 shrink-0" />}
                        <span className="truncate">{item.label}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 pt-1">
                    {pearPendingFile && pearManualPermit && (
                      <button
                        type="button"
                        disabled={submittingManualCover || uploadingCover}
                        onClick={() => void submitCoverForManualReview()}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full px-4 min-h-[40px] py-1.5 text-xs font-bold bg-[#dfc28a]/18 hover:bg-[#dfc28a]/28 border border-[#dfc28a]/45 text-[#dfc28a] cursor-pointer disabled:opacity-60"
                      >
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>{submittingManualCover ? 'Submitting…' : 'Submit for Manual Review'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={submittingManualCover || uploadingCover}
                      onClick={triggerCoverFilePicker}
                      className="inline-flex items-center justify-center gap-1.5 rounded-full px-4 min-h-[40px] py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/16 text-[#e4dfe9] cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload New Cover Art</span>
                    </button>
                  </div>
                </div>
              )}

              {isPearMetaStale && (
                <div className="rounded-3xl bg-[#dfc28a]/12 border border-[#dfc28a]/35 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-[#dfc28a]">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span className="text-sm font-bold">Re-verify Required</span>
                  </div>
                  <p className="text-xs text-[#e4dfe9]/90 leading-snug">
                    You edited the song title or artist name after Pear checked this artwork. Re-verify so Pear matches the updated names.
                  </p>
                </div>
              )}

              {pearReview && pearReview.approved && coverArtUrl && !isPearMetaStale && (
                pearReview.source === 'manual-fallback' ? (
                  <div className="rounded-3xl bg-[#dfc28a]/12 border border-[#dfc28a]/35 p-4 space-y-2">
                    <div className="flex items-center gap-2 text-[#dfc28a]">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span className="text-sm font-bold">Submitted for Manual Cover Review</span>
                    </div>
                    <p className="text-xs text-[#e4dfe9]/90 leading-snug">
                      {pearReview.summary ||
                        'Your cover artwork has been uploaded and queued for manual review by our team during release approval.'}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-3xl bg-[#c4d1ca]/10 border border-[#c4d1ca]/30 p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-[#c4d1ca]">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span className="text-sm font-bold">Pear Verified Cover Art</span>
                    </div>
                    <p className="text-xs text-[#e4dfe9]/85">
                      Matched against <strong>{releaseName}</strong> by <strong>{mainArtist}</strong>
                      {featuredArtists.trim() ? <> feat. <strong>{featuredArtists.trim()}</strong></> : null}.
                    </p>
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-[#c4d1ca]">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#c4d1ca]/12 px-2 py-1">
                        <Check className="w-3 h-3" /> Title &amp; Artist Match
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#c4d1ca]/12 px-2 py-1">
                        <Check className="w-3 h-3" /> No Logo
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#c4d1ca]/12 px-2 py-1">
                        <Check className="w-3 h-3" /> No Phone No.
                      </span>
                      {pearReview.checks.hasParentalAdvisory && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[#e4dfe9]">
                          Parental Advisory OK
                        </span>
                      )}
                    </div>
                  </div>
                )
              )}

              {coverArtUrl && !pearReviewToken && !canReuseExistingPearReview && !isPearMetaStale && !reviewingCover && (
                <div className="rounded-3xl bg-[#dfc28a]/12 border border-[#dfc28a]/35 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-[#dfc28a]">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span className="text-sm font-bold">Pear Check Required</span>
                  </div>
                  <p className="text-xs text-[#e4dfe9]/85 leading-snug">
                    This cover artwork needs Pear verification before submission. Upload a 3000 × 3000 JPG so Pear can approve it.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pt-1">
            <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-full px-4 sm:px-5 min-h-[46px] py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 text-[#e4dfe9] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              {!editingRelease && (
                <button
                  type="button"
                  onClick={() => persistDraftNow(true)}
                  className="rounded-full px-4 sm:px-5 min-h-[46px] py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 border border-white/10 text-[#e4dfe9] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4 text-[#c4d1ca]" />
                  <span>Save Draft</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={nextFromStep2}
              className="w-full sm:w-auto yume-cta rounded-full px-6 min-h-[48px] py-3 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Continue to Tracks</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Tracklist & Audio Masters */}
      {step === 3 && (
        <div className="space-y-4 sm:space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#e4dfe9]">Tracklist & Audio Masters</h2>
              <p className="text-xs text-[#a198ac]">
                Enter an existing ISRC if you have one, or leave it blank — an administrator can assign it anytime.
              </p>
            </div>
            {releaseType !== 'Single' && (
              <button
                type="button"
                onClick={() =>
                  setTracks((prev) => [...prev, createBlankTrack(mainArtist, primaryGenre, language)])
                }
                className="w-full sm:w-auto rounded-full px-4 min-h-[44px] sm:min-h-0 py-2 text-xs font-semibold bg-white/10 hover:bg-white/18 border border-white/12 text-[#e4dfe9] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Track</span>
              </button>
            )}
          </div>

          {tracks.map((track, idx) => (
            <div key={track.id} className="yume-panel rounded-[24px] sm:rounded-[28px] p-4 sm:p-6 space-y-4 sm:space-y-5">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-[#cfa7b8]/20 text-[#cfa7b8] text-xs font-bold flex items-center justify-center font-tabular shrink-0">
                    {idx + 1}
                  </span>
                  <h3 className="font-display text-base sm:text-lg font-bold text-[#e4dfe9] truncate">
                    {track.trackName || `Track ${idx + 1}`}
                  </h3>
                </div>
                {tracks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setTracks((prev) => prev.filter((_, i) => i !== idx))}
                    className="w-11 h-11 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-[#a198ac] hover:text-[#dfb0b3] hover:bg-white/8 transition-colors cursor-pointer shrink-0"
                    aria-label="Remove track"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="block sm:col-span-2 lg:col-span-1">
                  <span className="text-xs font-medium text-[#a198ac]">Track Name *</span>
                  <input
                    type="text"
                    value={track.trackName}
                    onChange={(e) => updateTrack(idx, { trackName: e.target.value })}
                    placeholder="Song title"
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </label>
                <div className="block">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#a198ac]">Main Artist *</span>
                    <button
                      type="button"
                      onClick={() => openAddArtistModal({ scope: 'track-main', trackIdx: idx })}
                      className="inline-flex items-center gap-1 rounded-full bg-white/6 hover:bg-white/12 px-2.5 py-1 min-h-[34px] sm:min-h-0 sm:bg-transparent sm:px-1 sm:py-0 text-[11px] font-semibold text-[#c4d1ca] hover:text-[#e4dfe9] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Artist</span>
                    </button>
                  </div>
                  <select
                    value={track.mainArtist}
                    onChange={(e) => {
                      const nextMain = e.target.value;
                      updateTrack(idx, {
                        mainArtist: nextMain,
                        featuredArtists: filterToRoster(track.featuredArtists, nextMain.toLowerCase()),
                      });
                    }}
                    disabled={uniqueArtistNames.length === 0}
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm disabled:opacity-60"
                  >
                    {uniqueArtistNames.length === 0 ? (
                      <option value="">No artists available</option>
                    ) : (
                      <>
                        <option value="">Select artist...</option>
                        {uniqueArtistNames.map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </>
                    )}
                  </select>
                </div>
                <div className="block">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#a198ac]">Featured Artists</span>
                    <button
                      type="button"
                      onClick={() => openAddArtistModal({ scope: 'track-featured', trackIdx: idx })}
                      className="inline-flex items-center gap-1 rounded-full bg-white/6 hover:bg-white/12 px-2.5 py-1 min-h-[34px] sm:min-h-0 sm:bg-transparent sm:px-1 sm:py-0 text-[11px] font-semibold text-[#c4d1ca] hover:text-[#e4dfe9] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Artist</span>
                    </button>
                  </div>
                  {(() => {
                    const featCandidates = uniqueArtistNames.filter(
                      (n) => n.toLowerCase() !== track.mainArtist.toLowerCase(),
                    );
                    const selectedSet = new Set(
                      parseArtistCsv(track.featuredArtists).map((n) => n.toLowerCase()),
                    );
                    if (featCandidates.length === 0) {
                      return (
                        <div className="mt-1.5 rounded-xl bg-[#14121b]/45 border border-white/10 px-3.5 py-2.5 text-xs text-[#a198ac]">
                          No other roster artists
                        </div>
                      );
                    }
                    return (
                      <div className="mt-1.5 flex flex-wrap gap-2 sm:gap-1.5 rounded-xl bg-[#14121b]/45 border border-white/10 p-2.5 sm:p-2 min-h-[44px]">
                        {featCandidates.map((name) => {
                          const active = selectedSet.has(name.toLowerCase());
                          return (
                            <button
                              key={name}
                              type="button"
                              onClick={() =>
                                updateTrack(idx, {
                                  featuredArtists: toggleArtistInCsv(track.featuredArtists, name),
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-full min-h-[38px] sm:min-h-[30px] px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs sm:text-[11px] font-semibold transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#c4d1ca] text-[#16141d]'
                                  : 'bg-white/8 text-[#a198ac] hover:text-[#e4dfe9] hover:bg-white/14'
                              }`}
                            >
                              {active && <Check className="w-3 h-3" />}
                              <span>{name}</span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Producer *</span>
                  <input
                    type="text"
                    required
                    value={track.producer}
                    onChange={(e) => updateTrack(idx, { producer: e.target.value })}
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Lyricist (Full Name) *</span>
                  <input
                    type="text"
                    required
                    value={track.lyricist}
                    onChange={(e) => updateTrack(idx, { lyricist: e.target.value })}
                    placeholder="First Last"
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                  {track.lyricist.trim().length > 0 && !hasFullName(track.lyricist) && (
                    <span className="mt-1 block text-[11px] text-[#dfb0b3]">
                      Enter full legal name (first and last name).
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Composer (Full Name) *</span>
                  <input
                    type="text"
                    required
                    value={track.composer}
                    onChange={(e) => updateTrack(idx, { composer: e.target.value })}
                    placeholder="First Last"
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                  {track.composer.trim().length > 0 && !hasFullName(track.composer) && (
                    <span className="mt-1 block text-[11px] text-[#dfb0b3]">
                      Enter full legal name (first and last name).
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Genre *</span>
                  <select
                    value={track.genre}
                    onChange={(e) => {
                      const nextGenre = e.target.value;
                      const allowedSubs = SUB_GENRES_BY_GENRE[nextGenre] || [];
                      const resetSub = Boolean(track.subGenre) && !allowedSubs.includes(track.subGenre);
                      updateTrack(idx, {
                        genre: nextGenre,
                        ...(resetSub ? { subGenre: '' } : {}),
                      });
                      if (resetSub) {
                        setTrackCustomSubGenres((prev) => ({ ...prev, [track.id]: false }));
                      }
                    }}
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    {GENRES.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </label>
                <div className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Sub-Genre *</span>
                  {(() => {
                    const subOptions = SUB_GENRES_BY_GENRE[track.genre] || [];
                    const isCustom =
                      Boolean(trackCustomSubGenres[track.id]) ||
                      (Boolean(track.subGenre) && !subOptions.includes(track.subGenre));
                    return (
                      <div className="mt-1.5 space-y-2">
                        <select
                          value={isCustom ? CUSTOM_SUB_GENRE : track.subGenre}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === CUSTOM_SUB_GENRE) {
                              setTrackCustomSubGenres((prev) => ({ ...prev, [track.id]: true }));
                              if (subOptions.includes(track.subGenre)) {
                                updateTrack(idx, { subGenre: '' });
                              }
                            } else {
                              setTrackCustomSubGenres((prev) => ({ ...prev, [track.id]: false }));
                              updateTrack(idx, { subGenre: val });
                            }
                          }}
                          className="w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                        >
                          <option value="">Select sub-genre...</option>
                          {subOptions.map((sg) => (
                            <option key={sg} value={sg}>{sg}</option>
                          ))}
                          <option value={CUSTOM_SUB_GENRE}>Other (Custom)</option>
                        </select>
                        {isCustom && (
                          <input
                            type="text"
                            value={track.subGenre}
                            onChange={(e) => updateTrack(idx, { subGenre: e.target.value })}
                            placeholder="Enter custom sub-genre..."
                            className="w-full yume-input rounded-xl px-3.5 py-2 text-sm"
                          />
                        )}
                      </div>
                    );
                  })()}
                </div>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Language *</span>
                  <select
                    value={track.language}
                    onChange={(e) => updateTrack(idx, { language: e.target.value })}
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">CRBT Cut (00:00 Format) *</span>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={5}
                    value={track.crbtCut || ''}
                    onChange={(e) =>
                      updateTrack(idx, {
                        crbtCut: formatCrbtInput(e.target.value, track.crbtCut || ''),
                      })
                    }
                    placeholder="00:45"
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm font-mono font-tabular"
                  />
                  {(track.crbtCut || '').trim().length > 0 && !isValidCrbtCut(track.crbtCut || '') ? (
                    <span className="mt-1 block text-[11px] text-[#dfb0b3]">
                      Use exact 00:00 (MM:SS) format, e.g. 00:45 or 01:20.
                    </span>
                  ) : (
                    <span className="mt-1 block text-[11px] text-[#a198ac]">
                      Compulsory caller tune start time (MM:SS)
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">ISRC (Optional)</span>
                  <input
                    type="text"
                    maxLength={32}
                    value={track.isrc}
                    onChange={(e) => updateTrack(idx, { isrc: e.target.value.toUpperCase() })}
                    placeholder="Leave blank to assign later"
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#c4d1ca]">
                  Audio Source Required * — Upload WAV/FLAC/MP3 or paste a Google Drive link (at least one).
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label
                    className={`flex flex-col gap-2.5 rounded-2xl border border-dashed px-4 py-3.5 transition-colors ${
                      uploadingTrackIdx === idx
                        ? 'border-[#cfa7b8]/60 bg-[#cfa7b8]/12 cursor-wait'
                        : track.audioUrl
                          ? 'border-[#c4d1ca]/45 bg-[#c4d1ca]/10 cursor-pointer'
                          : 'border-[#cfa7b8]/35 bg-[#cfa7b8]/8 hover:bg-[#cfa7b8]/12 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Music2 className="w-5 h-5 text-[#cfa7b8] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#e4dfe9] truncate">
                            {uploadingTrackIdx === idx
                              ? `Uploading audio master… ${uploadTrackProgress}%`
                              : track.audioFileName || 'Upload Audio Master (WAV / FLAC / MP3)'}
                          </p>
                          <p className="text-[11px] text-[#a198ac]">
                            {uploadingTrackIdx === idx
                              ? 'Please keep this tab open until upload reaches 100%.'
                              : 'Recommended: 16-bit or 24-bit WAV (up to 120 MB)'}
                          </p>
                        </div>
                      </div>
                      {uploadingTrackIdx === idx && (
                        <span className="text-xs font-bold font-tabular text-[#c4d1ca] shrink-0">
                          {uploadTrackProgress}%
                        </span>
                      )}
                    </div>
                    {uploadingTrackIdx === idx && (
                      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-[#c4d1ca] transition-all duration-150"
                          style={{ width: `${uploadTrackProgress}%` }}
                        />
                      </div>
                    )}
                    <input
                      type="file"
                      disabled={uploadingTrackIdx !== null}
                      accept=".wav,.wave,.mp3,.flac,audio/wav,audio/x-wav,audio/wave,audio/vnd.wave,audio/x-pn-wav,audio/mpeg,audio/mp3,audio/flac,audio/x-flac"
                      onChange={(e) => handleAudioUpload(idx, e)}
                      className="sr-only"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-[#a198ac]">
                      Google Drive Master Link {!track.audioUrl ? '(or upload WAV)' : '(Optional)'}
                    </span>
                    <input
                      type="url"
                      value={track.driveLink}
                      onChange={(e) => updateTrack(idx, { driveLink: e.target.value })}
                      placeholder="https://drive.google.com/..."
                      className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#14121b]/55 border border-white/10 px-4 py-3">
                  <span className="text-xs font-semibold text-[#e4dfe9]">Explicit</span>
                  <div className="inline-flex items-center gap-1 rounded-full bg-[#1a1723] border border-white/10 p-1">
                    <button
                      type="button"
                      aria-pressed={track.explicit}
                      onClick={() => updateTrack(idx, { explicit: true })}
                      className={`min-h-[38px] sm:min-h-0 rounded-full px-4 sm:px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                        track.explicit
                          ? 'bg-[#d49a9e] text-[#16141d]'
                          : 'text-[#a198ac] hover:text-[#e4dfe9]'
                      }`}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      aria-pressed={!track.explicit}
                      onClick={() => updateTrack(idx, { explicit: false })}
                      className={`min-h-[38px] sm:min-h-0 rounded-full px-4 sm:px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                        !track.explicit
                          ? 'bg-[#cfa7b8] text-[#16141d]'
                          : 'text-[#a198ac] hover:text-[#e4dfe9]'
                      }`}
                    >
                      No
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#14121b]/55 border border-white/10 px-4 py-3">
                  <span className="text-xs font-semibold text-[#e4dfe9]">Content ID</span>
                  <div className="inline-flex items-center gap-1 rounded-full bg-[#1a1723] border border-white/10 p-1">
                    <button
                      type="button"
                      aria-pressed={track.contentId}
                      onClick={() => updateTrack(idx, { contentId: true })}
                      className={`min-h-[38px] sm:min-h-0 rounded-full px-4 sm:px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                        track.contentId
                          ? 'bg-[#c4d1ca] text-[#16141d]'
                          : 'text-[#a198ac] hover:text-[#e4dfe9]'
                      }`}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      aria-pressed={!track.contentId}
                      onClick={() => updateTrack(idx, { contentId: false })}
                      className={`min-h-[38px] sm:min-h-0 rounded-full px-4 sm:px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                        !track.contentId
                          ? 'bg-[#cfa7b8] text-[#16141d]'
                          : 'text-[#a198ac] hover:text-[#e4dfe9]'
                      }`}
                    >
                      No
                    </button>
                  </div>
                </div>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Lyrics (optional)</span>
                <textarea
                  rows={3}
                  value={track.lyrics}
                  onChange={(e) => updateTrack(idx, { lyrics: e.target.value })}
                  placeholder="Paste plain lyrics or type [Instrumental]"
                  className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm resize-none"
                />
              </label>
            </div>
          ))}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pt-1">
            <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-full px-4 sm:px-5 min-h-[46px] py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 text-[#e4dfe9] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              {!editingRelease && (
                <button
                  type="button"
                  onClick={() => persistDraftNow(true)}
                  className="rounded-full px-4 sm:px-5 min-h-[46px] py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 border border-white/10 text-[#e4dfe9] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4 text-[#c4d1ca]" />
                  <span>Save Draft</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={nextFromStep3}
              className="w-full sm:w-auto yume-cta rounded-full px-6 min-h-[48px] py-3 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Review Submission</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 4: Review */}
      {step === 4 && (
        <div className="yume-panel rounded-[24px] sm:rounded-[30px] p-4 sm:p-8 space-y-5 sm:space-y-6">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#e4dfe9]">
            {editingRelease ? 'Confirm & Re-Submit Release' : 'Confirm & Submit Release'}
          </h2>
          <div className="flex flex-col sm:flex-row gap-5 sm:gap-6 items-start">
            <CoverArt
              src={coverArtUrl}
              thumbnailUrl={thumbnailUrl}
              fallbackUrl={thumbnailFallbackUrl}
              alt={releaseName}
              className="w-32 h-32 sm:w-36 sm:h-36 rounded-2xl mx-auto sm:mx-0 shrink-0"
            />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 sm:gap-x-8 gap-y-3.5 sm:gap-y-4 text-sm w-full flex-1">
              <div className="min-w-0">
                <p className="text-[11px] text-[#a198ac]">Release</p>
                <p className="font-bold text-[#e4dfe9] break-words">{releaseName}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-[#a198ac]">Main Artist</p>
                <p className="font-semibold text-[#cfa7b8] break-words">{mainArtist}</p>
                {featuredArtists && (
                  <p className="text-[11px] text-[#a198ac] mt-0.5 break-words">feat. {featuredArtists}</p>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-[#a198ac]">Format</p>
                <p className="font-semibold text-[#e4dfe9]">{releaseType}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-[#a198ac]">Label</p>
                <p className="font-semibold text-[#e4dfe9] break-words">{labelName}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-[#a198ac]">Genre / Language</p>
                <p className="font-semibold text-[#e4dfe9] break-words">{primaryGenre} · {language}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-[#a198ac]">Release Date</p>
                <p className="font-semibold text-[#c4d1ca] font-tabular">{releaseDate}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-[#a198ac]">C-Line</p>
                <p className="text-xs text-[#e4dfe9] break-words">{lockedCLine}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-[#a198ac]">P-Line</p>
                <p className="text-xs text-[#e4dfe9] break-words">{lockedPLine}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-[#a198ac]">Content Type</p>
                <p className="text-xs text-[#e4dfe9]">{contentType}</p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-white/8 border-y border-white/10">
            {tracks.map((t, i) => (
              <div key={t.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 text-sm">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="text-xs text-[#a198ac] font-tabular shrink-0">{i + 1}.</span>
                  <span className="font-semibold text-[#e4dfe9] truncate">{t.trackName}</span>
                  <span className="text-xs text-[#a198ac] truncate hidden sm:inline">
                    {t.audioFileName || (t.driveLink ? 'Drive link attached' : 'No file yet')}
                  </span>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-2 pl-5 sm:pl-0">
                  <span className="text-[11px] text-[#a198ac] truncate sm:hidden">
                    {t.audioFileName || (t.driveLink ? 'Drive link attached' : 'No file yet')}
                  </span>
                  <span className="text-xs text-[#c4d1ca] font-mono font-tabular shrink-0">
                    CRBT: {t.crbtCut || '—'}
                  </span>
                  <span className="text-xs text-[#a198ac] font-tabular shrink-0">
                    {t.isrc.trim() ? `ISRC: ${t.isrc.trim().toUpperCase()}` : 'ISRC: Assigned by Admin'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="rounded-full px-4 sm:px-5 min-h-[46px] py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 text-[#e4dfe9] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Edit Tracks</span>
              </button>
              {!editingRelease && (
                <button
                  type="button"
                  onClick={() => persistDraftNow(true)}
                  className="rounded-full px-4 sm:px-5 min-h-[46px] py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 border border-white/10 text-[#e4dfe9] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4 text-[#c4d1ca]" />
                  <span>Save Draft</span>
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={submitting || uploadingCover || uploadingTrackIdx !== null}
              onClick={handleSubmit}
              className="w-full sm:w-auto yume-cta rounded-full px-8 min-h-[48px] py-3 text-sm font-bold disabled:opacity-65 cursor-pointer"
            >
              {submitting
                ? editingRelease
                  ? 'Re-Submitting Release...'
                  : 'Submitting Release...'
                : uploadingCover || uploadingTrackIdx !== null
                  ? 'Finishing Upload...'
                  : editingRelease
                    ? 'Re-Submit for Review'
                    : 'Submit for Review'}
            </button>
          </div>
        </div>
      )}

      {/* Dedicated Pear Cover Art Verification Popup (Max 10s Live Scan) */}
      <Modal
        open={pearModalOpen}
        onClose={() => {
          if (pearModalPhase === 'checking' || uploadingCover) return;
          setPearModalOpen(false);
        }}
        title={
          pearModalPhase === 'checking'
            ? 'Pear Cover Art Check'
            : pearModalPhase === 'approved'
              ? pearReview?.source === 'manual-fallback'
                ? 'Manual Review Requested'
                : 'Cover Art Approved by Pear'
              : pearModalPhase === 'rejected'
                ? 'Cover Art Rejected by Pear'
                : 'Pear Check Interrupted'
        }
        subtitle={
          pearModalPhase === 'checking'
            ? 'Fast verification in under 10 seconds · Mandatory before upload'
            : pearModalPhase === 'approved'
              ? pearReview?.source === 'manual-fallback'
                ? 'Pear could not complete the scan · Queued for admin cover approval'
                : pearDurationMs
                  ? `Verified in ${(pearDurationMs / 1000).toFixed(1)}s · All compliance rules passed`
                  : 'All compliance rules passed'
              : pearModalPhase === 'rejected'
                ? 'Please fix the issues below and upload a fresh 3000×3000 JPG.'
                : 'Retry Pear verification or submit your cover for manual admin review.'
        }
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
            {/* Artwork Preview + Animated Scanline */}
            <div className="sm:col-span-5">
              <div className="relative aspect-square w-full max-w-[200px] sm:max-w-none mx-auto rounded-2xl overflow-hidden border border-white/15 bg-[#14121b]">
                {pearPreviewUrl || coverArtUrl ? (
                  <img
                    src={pearPreviewUrl || coverArtUrl}
                    alt="Cover art under Pear review"
                    className={`w-full h-full object-cover transition-all duration-300 ${
                      pearModalPhase === 'checking'
                        ? 'brightness-90 scale-[1.01]'
                        : pearModalPhase === 'rejected'
                          ? 'grayscale-[35%] brightness-75'
                          : ''
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#a198ac]">
                    <PearMark className="w-10 h-10 opacity-40" />
                  </div>
                )}

                {pearModalPhase === 'checking' && (
                  <>
                    <div className="absolute inset-0 bg-[#14121b]/35" />
                    <motion.div
                      initial={{ top: '-10%' }}
                      animate={{ top: '105%' }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
                      className="absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-[#c4d1ca] to-transparent shadow-[0_0_18px_rgba(196,209,202,0.9)]"
                    />
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#14121b]/85 border border-white/15 px-2.5 py-1.5 backdrop-blur-sm">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#c4d1ca]">
                        <PearMark className="w-3.5 h-3.5 animate-pulse" />
                        {pearScanStage === 'backup' ? 'Backup scan…' : 'Scanning…'}
                      </span>
                      <span className="text-[11px] font-bold font-tabular text-[#e4dfe9]">
                        {pearScanStage === 'backup'
                          ? `${(pearElapsedMs / 1000).toFixed(0)}s`
                          : `${Math.max(0, Math.ceil((10000 - pearElapsedMs) / 1000))}s left`}
                      </span>
                    </div>
                  </>
                )}

                {pearModalPhase === 'approved' && (
                  pearReview?.source === 'manual-fallback' ? (
                    <div className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-[#2b2316]/90 border border-[#dfc28a]/50 px-2.5 py-1 text-[10px] font-bold text-[#dfc28a] backdrop-blur-sm">
                      <AlertCircle className="w-3 h-3" />
                      Manual Review
                    </div>
                  ) : (
                    <div className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-[#16201c]/90 border border-[#c4d1ca]/50 px-2.5 py-1 text-[10px] font-bold text-[#c4d1ca] backdrop-blur-sm">
                      <ShieldCheck className="w-3 h-3" />
                      Passed
                    </div>
                  )
                )}

                {pearModalPhase === 'rejected' && (
                  <div className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-[#2b171b]/90 border border-[#d49a9e]/50 px-2.5 py-1 text-[10px] font-bold text-[#dfb0b3] backdrop-blur-sm">
                    <X className="w-3 h-3" />
                    Rejected
                  </div>
                )}

                {pearModalPhase === 'error' && (
                  <div className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-[#2b2316]/90 border border-[#dfc28a]/50 px-2.5 py-1 text-[10px] font-bold text-[#dfc28a] backdrop-blur-sm">
                    <AlertCircle className="w-3 h-3" />
                    Retry Needed
                  </div>
                )}
              </div>
            </div>

            {/* 5-Rule Live Checklist */}
            <div className="sm:col-span-7 space-y-2.5">
              {pearModalPhase === 'checking' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#a198ac]">
                    <span>
                      {pearScanStage === 'backup'
                        ? 'Pear Backup Scan (auto-retry)'
                        : 'Pear AI Verification'}
                    </span>
                    <span className="font-tabular font-semibold text-[#c4d1ca]">
                      {pearScanStage === 'backup'
                        ? `${(pearElapsedMs / 1000).toFixed(1)}s`
                        : `${(pearElapsedMs / 1000).toFixed(1)}s / 10.0s`}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#c4d1ca] to-[#cfa7b8] transition-all duration-100"
                      style={{ width: `${Math.min(100, (pearElapsedMs / 10000) * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                {[
                  {
                    label: 'Song name clearly visible',
                    ok: pearReview?.checks.hasSongName,
                  },
                  {
                    label: 'Main artist visible (no ft. / feat. / featuring)',
                    ok: pearReview?.checks.hasArtistName,
                  },
                  {
                    label: 'Featured artist has compulsory ft. / feat. / featuring',
                    ok: pearReview?.checks.featuredPrefixOk,
                  },
                  {
                    label: 'No company / brand logo (Parental Advisory OK)',
                    ok: pearReview?.checks.noCompanyLogo,
                  },
                  {
                    label: 'No phone / contact numbers (normal numbers OK)',
                    ok: pearReview?.checks.noNumbers,
                  },
                ].map((rule) => {
                  const isChecking = pearModalPhase === 'checking';
                  const isError = pearModalPhase === 'error';
                  const isManual = pearReview?.source === 'manual-fallback';
                  const passed = !isChecking && !isError && !isManual && rule.ok === true;
                  const failed = !isChecking && !isError && !isManual && rule.ok === false;
                  return (
                    <div
                      key={rule.label}
                      className={`flex items-center gap-2 rounded-xl px-3 py-2 border text-xs transition-colors ${
                        passed
                          ? 'bg-[#c4d1ca]/12 border-[#c4d1ca]/30 text-[#c4d1ca]'
                          : failed
                            ? 'bg-[#d49a9e]/15 border-[#d49a9e]/35 text-[#dfb0b3]'
                            : 'bg-white/5 border-white/10 text-[#a198ac]'
                      }`}
                    >
                      {isChecking ? (
                        <span className="w-3.5 h-3.5 rounded-full border-2 border-[#c4d1ca]/40 border-t-[#c4d1ca] animate-spin shrink-0" />
                      ) : passed ? (
                        <Check className="w-3.5 h-3.5 shrink-0" />
                      ) : failed ? (
                        <X className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 opacity-70" />
                      )}
                      <span className="leading-snug">{rule.label}</span>
                    </div>
                  );
                })}
              </div>

              {pearReview?.checks.hasParentalAdvisory && pearModalPhase !== 'checking' && (
                <p className="text-[11px] text-[#c4d1ca] px-1">
                  Parental Advisory badge detected — allowed.
                </p>
              )}
            </div>
          </div>

          {/* Summary / Reasons / Upload Progress */}
          {pearModalPhase === 'rejected' && pearReview && (
            <div className="rounded-2xl bg-[#d49a9e]/12 border border-[#d49a9e]/35 p-3.5 space-y-2">
              <p className="text-xs font-bold text-[#dfb0b3]">
                {pearReview.summary || 'Pear rejected this cover art.'}
              </p>
              {pearReview.reasons.length > 0 && (
                <ul className="space-y-1.5 text-xs text-[#e4dfe9]/90">
                  {pearReview.reasons.map((reason, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <X className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#dfb0b3]" />
                      <span className="leading-snug">{reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {pearModalPhase === 'error' && (
            <div className="rounded-2xl bg-[#dfc28a]/12 border border-[#dfc28a]/35 p-3.5 space-y-1.5">
              <p className="text-xs font-bold text-[#dfc28a]">Verification did not finish</p>
              <p className="text-xs text-[#e4dfe9]/90 leading-snug">{pearModalError}</p>
            </div>
          )}

          {pearModalPhase === 'approved' && (
            <div
              className={`rounded-2xl p-3.5 space-y-2 border ${
                pearReview?.source === 'manual-fallback'
                  ? 'bg-[#dfc28a]/12 border-[#dfc28a]/35'
                  : 'bg-[#c4d1ca]/12 border-[#c4d1ca]/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-bold ${
                    pearReview?.source === 'manual-fallback' ? 'text-[#dfc28a]' : 'text-[#c4d1ca]'
                  }`}
                >
                  {uploadingCover
                    ? `Uploading 3000×3000 JPG master… ${uploadCoverProgress}%`
                    : coverArtUrl
                      ? pearReview?.source === 'manual-fallback'
                        ? 'Uploaded and queued for manual admin review.'
                        : 'Cover art verified & uploaded successfully.'
                      : pearModalError
                        ? 'Verification passed, but file upload failed.'
                        : 'Preparing secure upload…'}
                </span>
                {pearDurationMs !== null && pearReview?.source !== 'manual-fallback' && (
                  <span className="text-[11px] font-tabular text-[#c4d1ca]/80 shrink-0">
                    {(pearDurationMs / 1000).toFixed(1)}s
                  </span>
                )}
              </div>
              {uploadingCover && (
                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      pearReview?.source === 'manual-fallback' ? 'bg-[#dfc28a]' : 'bg-[#c4d1ca]'
                    }`}
                    style={{ width: `${uploadCoverProgress}%` }}
                  />
                </div>
              )}
              {!uploadingCover && !coverArtUrl && pearModalError && (
                <p className="text-xs text-[#dfb0b3]">{pearModalError}</p>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-1">
            {pearModalPhase === 'checking' && (
              <p className="text-[11px] text-[#a198ac] w-full text-center sm:text-left self-center">
                Please keep this popup open — Pear checks every cover art before upload.
              </p>
            )}

            {pearModalPhase === 'rejected' && (
              <div className="flex flex-col sm:flex-row sm:flex-wrap justify-end gap-2 w-full">
                <button
                  type="button"
                  disabled={submittingManualCover}
                  onClick={() => setPearModalOpen(false)}
                  className="rounded-full px-4 min-h-[44px] py-2 text-xs font-semibold bg-white/8 hover:bg-white/14 text-[#a198ac] cursor-pointer disabled:opacity-60"
                >
                  Close
                </button>
                {pearPendingFile && pearManualPermit && (
                  <button
                    type="button"
                    disabled={submittingManualCover}
                    onClick={() => void submitCoverForManualReview()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full px-4 min-h-[44px] py-2 text-xs font-bold bg-[#dfc28a]/18 hover:bg-[#dfc28a]/28 border border-[#dfc28a]/45 text-[#dfc28a] cursor-pointer disabled:opacity-60"
                  >
                    <AlertCircle className="w-3.5 h-3.5" />
                    {submittingManualCover ? 'Submitting…' : 'Submit for Manual Review'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={submittingManualCover}
                  onClick={triggerCoverFilePicker}
                  className="yume-cta inline-flex items-center justify-center gap-2 rounded-full px-5 min-h-[44px] py-2 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload New Cover Art
                </button>
              </div>
            )}

            {pearModalPhase === 'error' && (
              <div className="flex flex-col sm:flex-row sm:flex-wrap justify-end gap-2 w-full">
                <button
                  type="button"
                  disabled={submittingManualCover}
                  onClick={triggerCoverFilePicker}
                  className="rounded-full px-4 min-h-[44px] py-2 text-xs font-semibold bg-white/8 hover:bg-white/14 text-[#e4dfe9] cursor-pointer disabled:opacity-60"
                >
                  Upload Different Cover
                </button>
                {pearPendingFile && pearManualPermit && (
                  <button
                    type="button"
                    disabled={submittingManualCover}
                    onClick={() => void submitCoverForManualReview()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full px-4 min-h-[44px] py-2 text-xs font-bold bg-[#dfc28a]/18 hover:bg-[#dfc28a]/28 border border-[#dfc28a]/45 text-[#dfc28a] cursor-pointer disabled:opacity-60"
                  >
                    <AlertCircle className="w-3.5 h-3.5" />
                    {submittingManualCover ? 'Submitting…' : 'Submit for Manual Review'}
                  </button>
                )}
                {pearPendingFile && (
                  <button
                    type="button"
                    disabled={submittingManualCover}
                    onClick={() => void runPearCoverCheck(pearPendingFile)}
                    className="yume-cta inline-flex items-center justify-center gap-2 rounded-full px-5 min-h-[44px] py-2 text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry Check
                  </button>
                )}
              </div>
            )}

            {pearModalPhase === 'approved' && (
              <>
                {!uploadingCover && !coverArtUrl && pearPendingFile && (
                  <button
                    type="button"
                    onClick={() => void runPearCoverCheck(pearPendingFile)}
                    className="rounded-full px-4 min-h-[44px] py-2 text-xs font-semibold bg-white/10 hover:bg-white/16 text-[#e4dfe9] cursor-pointer"
                  >
                    Retry Upload
                  </button>
                )}
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => setPearModalOpen(false)}
                  className="yume-cta rounded-full px-6 min-h-[44px] py-2 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {uploadingCover ? `Uploading ${uploadCoverProgress}%…` : 'Done'}
                </button>
              </>
            )}
          </div>
        </div>
      </Modal>

      {/* Compact Quick-Add Artist Popup (syncs directly to Manage Artists) */}
      <Modal
        open={addArtistOpen}
        onClose={() => !savingArtist && setAddArtistOpen(false)}
        title="Add Artist"
        subtitle="Directly saves to your Manage Artists roster."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleQuickAddArtist} className="space-y-3.5">
          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Artist Name *</span>
            <input
              type="text"
              required
              autoFocus
              value={newArtistName}
              onChange={(e) => setNewArtistName(e.target.value)}
              placeholder="e.g. Aarya Verma"
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Spotify Artist URL (optional)</span>
            <input
              type="url"
              value={newArtistSpotify}
              onChange={(e) => setNewArtistSpotify(e.target.value)}
              placeholder="https://open.spotify.com/artist/..."
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Apple Music URL (optional)</span>
            <input
              type="url"
              value={newArtistApple}
              onChange={(e) => setNewArtistApple(e.target.value)}
              placeholder="https://music.apple.com/artist/..."
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Instagram URL (optional)</span>
            <input
              type="url"
              value={newArtistInstagram}
              onChange={(e) => setNewArtistInstagram(e.target.value)}
              placeholder="https://instagram.com/..."
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2 text-sm"
            />
          </label>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={savingArtist}
              onClick={() => setAddArtistOpen(false)}
              className="rounded-full px-4 min-h-[44px] py-2 text-xs font-semibold bg-white/8 hover:bg-white/14 text-[#a198ac] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingArtist}
              className="yume-cta rounded-full px-5 min-h-[44px] py-2 text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {savingArtist ? 'Saving...' : 'Save & Select'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
