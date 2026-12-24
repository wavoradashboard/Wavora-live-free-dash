import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Lock,
  Music2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { apiRequest, uploadMediaFile } from '../lib/api';
import { CONTENT_TYPES, GENRES, LANGUAGES } from '../lib/format';
import type {
  ArtistProfile,
  ContentType,
  LabelRecord,
  ReleaseRecord,
  ReleaseType,
  TrackItem,
  UserProfile,
} from '../types';
import { CoverArt } from './ui';

interface ReleaseDraft {
  step: 1 | 2 | 3;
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

function createDefaultReleaseDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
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
  onCreated,
  onOpenPoster,
  onGoCatalogue,
  onGoArtists,
  onNotify,
}: {
  user: UserProfile;
  labels: LabelRecord[];
  artists: ArtistProfile[];
  impersonatingUserId: string | null;
  onCreated: (release: ReleaseRecord) => void;
  onOpenPoster: (release: ReleaseRecord) => void;
  onGoCatalogue: () => void;
  onGoArtists: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const draftKey = `wavora_release_draft_${user.id}`;
  const hydratedDraftKeyRef = useRef<string | null>(null);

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

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submittedRelease, setSubmittedRelease] = useState<ReleaseRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingTrackIdx, setUploadingTrackIdx] = useState<number | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [restoredFromDraft, setRestoredFromDraft] = useState(false);

  const [releaseType, setReleaseType] = useState<ReleaseType>('Single');
  const [releaseName, setReleaseName] = useState('');
  const [mainArtist, setMainArtist] = useState(firstRosterArtist);
  const [featuredArtists, setFeaturedArtists] = useState('');
  const [otherArtists, setOtherArtists] = useState('');
  const [language, setLanguage] = useState('English');
  const [contentType, setContentType] = useState<ContentType>('Original');
  const [primaryGenre, setPrimaryGenre] = useState('Pop');
  const [subGenre, setSubGenre] = useState('');
  const [labelName, setLabelName] = useState(defaultLabel);
  const [upc, setUpc] = useState('');
  const [contentId, setContentId] = useState(true);
  const lockedCLine = `© ${currentYear} ${labelName || defaultLabel}`;
  const lockedPLine = `℗ ${currentYear} ${labelName || defaultLabel}`;
  const [releaseDate, setReleaseDate] = useState(createDefaultReleaseDate);
  const [coverArtUrl, setCoverArtUrl] = useState('');
  const [pitchingNote, setPitchingNote] = useState('');
  const [tracks, setTracks] = useState<TrackItem[]>([
    createBlankTrack(firstRosterArtist, 'Pop', 'English'),
  ]);

  // Helper to filter any CSV list strictly to the current Manage Artists roster
  function filterToRoster(csv: string, excludeLower?: string): string {
    const allowedMap = new Map(uniqueArtistNames.map((n) => [n.toLowerCase(), n]));
    return parseArtistCsv(csv)
      .map((n) => n.toLowerCase())
      .filter((lower) => lower !== excludeLower && allowedMap.has(lower))
      .map((lower) => allowedMap.get(lower)!)
      .join(', ');
  }

  // Restore saved draft once per user key on mount/user switch
  useEffect(() => {
    hydratedDraftKeyRef.current = null;
    setRestoredFromDraft(false);
    setDraftSavedAt(null);
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw) as Partial<ReleaseDraft>;
        if (draft && typeof draft === 'object') {
          if (draft.step === 1 || draft.step === 2 || draft.step === 3) setStep(draft.step);
          if (draft.releaseType === 'Single' || draft.releaseType === 'EP' || draft.releaseType === 'Album') {
            setReleaseType(draft.releaseType);
          }
          if (typeof draft.releaseName === 'string') setReleaseName(draft.releaseName);
          if (typeof draft.mainArtist === 'string') setMainArtist(draft.mainArtist);
          if (typeof draft.featuredArtists === 'string') setFeaturedArtists(draft.featuredArtists);
          if (typeof draft.otherArtists === 'string') setOtherArtists(draft.otherArtists);
          if (typeof draft.language === 'string') setLanguage(draft.language);
          if (draft.contentType) setContentType(draft.contentType);
          if (typeof draft.primaryGenre === 'string') setPrimaryGenre(draft.primaryGenre);
          if (typeof draft.subGenre === 'string') setSubGenre(draft.subGenre);
          if (typeof draft.labelName === 'string') setLabelName(draft.labelName);
          if (typeof draft.upc === 'string') setUpc(draft.upc);
          if (typeof draft.contentId === 'boolean') setContentId(draft.contentId);
          if (typeof draft.releaseDate === 'string') setReleaseDate(draft.releaseDate);
          if (typeof draft.coverArtUrl === 'string' && !draft.coverArtUrl.startsWith('/api/art/')) {
            setCoverArtUrl(draft.coverArtUrl);
          }
          if (typeof draft.pitchingNote === 'string') setPitchingNote(draft.pitchingNote);
          if (Array.isArray(draft.tracks) && draft.tracks.length > 0) setTracks(draft.tracks);
          if (typeof draft.savedAt === 'string') setDraftSavedAt(draft.savedAt);
          setRestoredFromDraft(true);
        }
      }
    } catch {
      // Ignore corrupt draft JSON
    }
    hydratedDraftKeyRef.current = draftKey;
  }, [draftKey]);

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
          t.composer.trim(),
      ),
  );

  function persistDraftNow(showToast = false) {
    const savedAt = new Date().toISOString();
    const payload: ReleaseDraft = {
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
      pitchingNote,
      tracks,
      savedAt,
    };
    try {
      localStorage.setItem(draftKey, JSON.stringify(payload));
      setDraftSavedAt(savedAt);
      if (showToast) {
        onNotify('success', 'Draft saved. You can leave safely and resume anytime.');
      }
    } catch {
      if (showToast) {
        onNotify('error', 'Could not save draft in browser storage.');
      }
    }
  }

  // Auto-save whenever user edits any field mid-distribution
  useEffect(() => {
    if (hydratedDraftKeyRef.current !== draftKey || submittedRelease) return;
    if (!hasDraftContent) return;
    const timer = window.setTimeout(() => {
      persistDraftNow(false);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    draftKey,
    submittedRelease,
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
    pitchingNote,
    tracks,
  ]);

  function resetWizard(clearStorage: boolean) {
    if (clearStorage) {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore storage errors
      }
    }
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
    setLabelName(defaultLabel);
    setUpc('');
    setContentId(true);
    setReleaseDate(createDefaultReleaseDate());
    setCoverArtUrl('');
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

  async function handleCoverUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const res = await uploadMediaFile(file);
      setCoverArtUrl(res.url);
      onNotify('success', 'Cover artwork uploaded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleAudioUpload(index: number, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingTrackIdx(index);
    try {
      const res = await uploadMediaFile(file);
      updateTrack(index, { audioUrl: res.url, audioFileName: res.name });
      onNotify('success', `Uploaded ${res.name}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Audio upload failed.');
    } finally {
      setUploadingTrackIdx(null);
    }
  }

  function nextFromStep1() {
    if (uniqueArtistNames.length === 0) {
      onNotify('error', 'Add at least one artist in Manage Artists first.');
      return;
    }
    if (!releaseName.trim() || !mainArtist.trim()) {
      onNotify('error', 'Fill in release name and select a main artist first.');
      return;
    }
    setTracks((prev) =>
      prev.map((t, i) => ({
        ...t,
        trackName: i === 0 && !t.trackName && releaseType === 'Single' ? releaseName : t.trackName,
        mainArtist: t.mainArtist || mainArtist,
      })),
    );
    setStep(2);
  }

  function nextFromStep2() {
    if (uniqueArtistNames.length === 0) {
      onNotify('error', 'Add at least one artist in Manage Artists first.');
      return;
    }
    const missing = tracks.find((t) => !t.trackName.trim());
    if (missing) {
      onNotify('error', 'Give every track a title before reviewing.');
      return;
    }
    const missingArtist = tracks.find((t) => !t.mainArtist.trim());
    if (missingArtist) {
      onNotify('error', 'Select a main artist from Manage Artists for every track.');
      return;
    }
    setStep(3);
  }

  async function handleSubmit() {
    setSubmitting(true);
    try {
      const res = await apiRequest<{ release: ReleaseRecord }>('/api/releases', {
        method: 'POST',
        body: JSON.stringify({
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
          pitchingNote,
          tracks,
        }),
      });
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore storage errors
      }
      setDraftSavedAt(null);
      setRestoredFromDraft(false);
      setSubmittedRelease(res.release);
      onCreated(res.release);
      onNotify('success', 'Release submitted for 10-day release review.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not submit release.');
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedRelease) {
    return (
      <div className="yume-panel rounded-[32px] p-8 sm:p-10 text-center max-w-2xl mx-auto space-y-6">
        <div className="w-16 h-16 rounded-full bg-[#c4d1ca]/20 border border-[#c4d1ca]/40 text-[#c4d1ca] flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="font-display text-3xl font-extrabold text-[#e4dfe9]">
            Release Submitted
          </h2>
          <p className="text-sm text-[#a198ac] max-w-md mx-auto">
            <strong className="text-[#e4dfe9]">{submittedRelease.releaseName}</strong> is now in our queue for the 10-day release time to Spotify, Apple Music, YouTube & Amazon Music.
          </p>
        </div>

        <div className="yume-card rounded-2xl p-4 inline-flex items-center gap-4 text-left">
          <CoverArt src={submittedRelease.coverArtUrl} alt={submittedRelease.releaseName} className="w-16 h-16 rounded-xl" />
          <div>
            <p className="text-sm font-bold text-[#e4dfe9]">{submittedRelease.releaseName}</p>
            <p className="text-xs text-[#cfa7b8]">{submittedRelease.mainArtist}</p>
            <p className="text-[11px] text-[#a198ac]">
              {submittedRelease.releaseType} · {submittedRelease.tracks.length} track{submittedRelease.tracks.length === 1 ? '' : 's'} · {submittedRelease.labelName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onOpenPoster(submittedRelease)}
            className="yume-cta rounded-full px-6 py-3 text-sm font-bold cursor-pointer"
          >
            Generate Releasing Soon Poster
          </button>
          <button
            type="button"
            onClick={onGoCatalogue}
            className="rounded-full px-5 py-3 text-sm font-semibold bg-white/10 hover:bg-white/16 border border-white/12 text-[#e4dfe9] cursor-pointer"
          >
            Open Music Catalogue
          </button>
          <button
            type="button"
            onClick={() => {
              setSubmittedRelease(null);
              resetWizard(true);
            }}
            className="rounded-full px-5 py-3 text-sm font-semibold text-[#a198ac] hover:text-[#e4dfe9] cursor-pointer"
          >
            Submit Another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stepper */}
      <div className="yume-card rounded-[26px] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 sm:gap-3">
          {[
            { num: 1 as const, label: 'Release Details' },
            { num: 2 as const, label: 'Tracklist & Masters' },
            { num: 3 as const, label: 'Review & Submit' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => s.num < step && setStep(s.num)}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                step === s.num
                  ? 'bg-[#cfa7b8] text-[#16141d]'
                  : step > s.num
                    ? 'bg-[#c4d1ca]/20 text-[#c4d1ca]'
                    : 'bg-white/6 text-[#a198ac]'
              }`}
            >
              {s.num}. {s.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[#a198ac]">
          {draftSavedAt && (
            <span className="inline-flex items-center gap-1.5 text-[#c4d1ca] font-medium">
              <Save className="w-3.5 h-3.5" />
              <span>
                Draft auto-saved{' '}
                {new Date(draftSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </span>
          )}
          {!draftSavedAt && (
            <span>Free Plan · ₹0 / Forever · 10-day release time · 70% royalties</span>
          )}
        </div>
      </div>

      {/* Restored Draft Banner */}
      {restoredFromDraft && (
        <div className="rounded-2xl bg-[#c4d1ca]/10 border border-[#c4d1ca]/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#e4dfe9]">
            <Save className="w-4 h-4 text-[#c4d1ca] shrink-0" />
            <span>
              Unfinished draft restored
              {draftSavedAt
                ? ` (${new Date(draftSavedAt).toLocaleString([], {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })})`
                : ''}
              . Continue right where you left off.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              resetWizard(true);
              onNotify('success', 'Draft discarded.');
            }}
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold text-[#dfb0b3] bg-[#d49a9e]/12 hover:bg-[#d49a9e]/22 border border-[#d49a9e]/25 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Discard Draft</span>
          </button>
        </div>
      )}

      {/* Empty Manage Artists Roster Notice */}
      {uniqueArtistNames.length === 0 && (
        <div className="rounded-2xl bg-[#d49a9e]/10 border border-[#d49a9e]/30 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#e4dfe9]">
            <Users className="w-4 h-4 text-[#dfb0b3] shrink-0" />
            <span>
              Add artists in <strong>Manage Artists</strong> first. Only artists from your roster can be used as Main or Featured Artist.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (hasDraftContent) persistDraftNow(false);
              onGoArtists();
            }}
            className="rounded-full px-4 py-1.5 text-xs font-bold bg-[#cfa7b8] text-[#16141d] cursor-pointer whitespace-nowrap"
          >
            Open Manage Artists
          </button>
        </div>
      )}

      {/* Step 1: Release Metadata */}
      {step === 1 && (
        <div className="yume-panel rounded-[30px] p-6 sm:p-8 space-y-6">
          {/* Format selector */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#e4dfe9]">Release Format & Metadata</h2>
              <p className="text-xs text-[#a198ac] mt-1">
                Choose Single, EP, or Album and complete your rights and artwork details.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#14121b]/70 border border-white/10">
              {(['Single', 'EP', 'Album'] as ReleaseType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleSelectType(type)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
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

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Cover Art Upload */}
            <div className="lg:col-span-4 space-y-3">
              <p className="text-xs font-medium text-[#a198ac]">Cover Artwork (Square PNG/JPG)</p>
              <div className="yume-card rounded-3xl p-4 space-y-3">
                <CoverArt src={coverArtUrl} alt="Release cover preview" className="w-full aspect-square rounded-2xl" />
                <label className="flex items-center justify-center gap-2 w-full rounded-full py-2.5 px-4 bg-white/10 hover:bg-white/18 border border-white/12 text-xs font-semibold text-[#e4dfe9] cursor-pointer transition-colors">
                  <Upload className="w-4 h-4 text-[#cfa7b8]" />
                  <span>{uploadingCover ? 'Uploading...' : coverArtUrl ? 'Replace Artwork' : 'Upload Artwork'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleCoverUpload}
                    className="sr-only"
                  />
                </label>
                {coverArtUrl ? (
                  <button
                    type="button"
                    onClick={() => setCoverArtUrl('')}
                    className="w-full rounded-full py-2 px-4 text-xs font-semibold text-[#dfb0b3] bg-[#d49a9e]/10 hover:bg-[#d49a9e]/20 border border-[#d49a9e]/25 transition-colors cursor-pointer"
                  >
                    Remove Artwork
                  </button>
                ) : (
                  <p className="text-[11px] text-center text-[#a198ac]">
                    No cover artwork uploaded yet.
                  </p>
                )}
              </div>
            </div>

            {/* Metadata fields */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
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

              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Main Artist (from Manage Artists) *</span>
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
              </label>

              <div className="block">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#a198ac]">Featured Artists (Optional)</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (hasDraftContent) persistDraftNow(false);
                      onGoArtists();
                    }}
                    className="text-[11px] font-semibold text-[#cfa7b8] hover:underline cursor-pointer"
                  >
                    + Manage
                  </button>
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
                    <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-xl bg-[#14121b]/45 border border-white/10 p-2 min-h-[42px]">
                      {featCandidates.map((name) => {
                        const active = selectedSet.has(name.toLowerCase());
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setFeaturedArtists((prev) => toggleArtistInCsv(prev, name))}
                            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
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
                <span className="text-xs font-medium text-[#a198ac]">Primary Genre</span>
                <select
                  value={primaryGenre}
                  onChange={(e) => setPrimaryGenre(e.target.value)}
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                >
                  {GENRES.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Sub-Genre</span>
                <input
                  type="text"
                  value={subGenre}
                  onChange={(e) => setSubGenre(e.target.value)}
                  placeholder="Dream Pop, Trap, Lo-Fi..."
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Language</span>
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
                <span className="text-xs font-medium text-[#a198ac]">Content Type</span>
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

              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#14121b]/55 border border-white/10 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-[#e4dfe9]">Content ID Protection</p>
                  <p className="text-xs text-[#a198ac]">Enable automated audio fingerprinting on eligible original tracks.</p>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#1a1723] border border-white/10 p-1">
                  <button
                    type="button"
                    aria-pressed={contentId}
                    onClick={() => setContentId(true)}
                    className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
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
                    className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => persistDraftNow(true)}
              className="rounded-full px-5 py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 border border-white/10 text-[#e4dfe9] inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4 text-[#c4d1ca]" />
              <span>Save Draft</span>
            </button>
            <button
              type="button"
              onClick={nextFromStep1}
              className="yume-cta rounded-full px-6 py-3 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Continue to Tracks</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Tracks */}
      {step === 2 && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#e4dfe9]">Tracklist & Audio Masters</h2>
              <p className="text-xs text-[#a198ac]">
                Blank ISRC codes are automatically generated on submission.
              </p>
            </div>
            {releaseType !== 'Single' && (
              <button
                type="button"
                onClick={() =>
                  setTracks((prev) => [...prev, createBlankTrack(mainArtist, primaryGenre, language)])
                }
                className="rounded-full px-4 py-2 text-xs font-semibold bg-white/10 hover:bg-white/18 border border-white/12 text-[#e4dfe9] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Track</span>
              </button>
            )}
          </div>

          {tracks.map((track, idx) => (
            <div key={track.id} className="yume-panel rounded-[28px] p-6 space-y-5">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-full bg-[#cfa7b8]/20 text-[#cfa7b8] text-xs font-bold flex items-center justify-center font-tabular">
                    {idx + 1}
                  </span>
                  <h3 className="font-display text-lg font-bold text-[#e4dfe9]">
                    {track.trackName || `Track ${idx + 1}`}
                  </h3>
                </div>
                {tracks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setTracks((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-full p-2 text-[#a198ac] hover:text-[#dfb0b3] hover:bg-white/8 transition-colors cursor-pointer"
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
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Main Artist (from Manage Artists)</span>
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
                </label>
                <div className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Featured Artists</span>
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
                      <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-xl bg-[#14121b]/45 border border-white/10 p-2 min-h-[42px]">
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
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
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
                  <span className="text-xs font-medium text-[#a198ac]">Producer</span>
                  <input
                    type="text"
                    value={track.producer}
                    onChange={(e) => updateTrack(idx, { producer: e.target.value })}
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Lyricist</span>
                  <input
                    type="text"
                    value={track.lyricist}
                    onChange={(e) => updateTrack(idx, { lyricist: e.target.value })}
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Composer</span>
                  <input
                    type="text"
                    value={track.composer}
                    onChange={(e) => updateTrack(idx, { composer: e.target.value })}
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Genre</span>
                  <select
                    value={track.genre}
                    onChange={(e) => updateTrack(idx, { genre: e.target.value })}
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    {GENRES.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Language</span>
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
                  <span className="text-xs font-medium text-[#a198ac]">ISRC (Auto-assign if blank)</span>
                  <input
                    type="text"
                    value={track.isrc}
                    onChange={(e) => updateTrack(idx, { isrc: e.target.value.toUpperCase() })}
                    placeholder="INYUM2600001"
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-[#cfa7b8]/35 bg-[#cfa7b8]/8 hover:bg-[#cfa7b8]/12 px-4 py-3.5 cursor-pointer transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <Music2 className="w-5 h-5 text-[#cfa7b8] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#e4dfe9] truncate">
                        {uploadingTrackIdx === idx
                          ? 'Uploading audio master...'
                          : track.audioFileName || 'Upload Audio Master (WAV / FLAC / MP3)'}
                      </p>
                      <p className="text-[11px] text-[#a198ac]">Recommended: 16-bit or 24-bit WAV</p>
                    </div>
                  </div>
                  <input
                    type="file"
                    accept="audio/wav,audio/x-wav,audio/mpeg,audio/flac,.wav,.mp3,.flac"
                    onChange={(e) => handleAudioUpload(idx, e)}
                    className="sr-only"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Optional Google Drive Master Link</span>
                  <input
                    type="url"
                    value={track.driveLink}
                    onChange={(e) => updateTrack(idx, { driveLink: e.target.value })}
                    placeholder="https://drive.google.com/..."
                    className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#14121b]/55 border border-white/10 px-4 py-3">
                  <span className="text-xs font-semibold text-[#e4dfe9]">Explicit</span>
                  <div className="inline-flex items-center gap-1 rounded-full bg-[#1a1723] border border-white/10 p-1">
                    <button
                      type="button"
                      aria-pressed={track.explicit}
                      onClick={() => updateTrack(idx, { explicit: true })}
                      className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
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
                      className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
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
                      className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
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
                      className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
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

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-full px-5 py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 text-[#e4dfe9] inline-flex items-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => persistDraftNow(true)}
                className="rounded-full px-5 py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 border border-white/10 text-[#e4dfe9] inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-[#c4d1ca]" />
                <span>Save Draft</span>
              </button>
            </div>
            <button
              type="button"
              onClick={nextFromStep2}
              className="yume-cta rounded-full px-6 py-3 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Review Submission</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Review */}
      {step === 3 && (
        <div className="yume-panel rounded-[30px] p-6 sm:p-8 space-y-6">
          <h2 className="font-display text-2xl font-bold text-[#e4dfe9]">Confirm & Submit Release</h2>
          <div className="flex flex-col sm:flex-row gap-6 items-start">
            <CoverArt src={coverArtUrl} alt={releaseName} className="w-36 h-36 rounded-2xl" />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-4 text-sm flex-1">
              <div>
                <p className="text-[11px] text-[#a198ac]">Release</p>
                <p className="font-bold text-[#e4dfe9]">{releaseName}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#a198ac]">Main Artist</p>
                <p className="font-semibold text-[#cfa7b8]">{mainArtist}</p>
                {featuredArtists && (
                  <p className="text-[11px] text-[#a198ac] mt-0.5">feat. {featuredArtists}</p>
                )}
              </div>
              <div>
                <p className="text-[11px] text-[#a198ac]">Format</p>
                <p className="font-semibold text-[#e4dfe9]">{releaseType}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#a198ac]">Label</p>
                <p className="font-semibold text-[#e4dfe9]">{labelName}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#a198ac]">Genre / Language</p>
                <p className="font-semibold text-[#e4dfe9]">{primaryGenre} · {language}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#a198ac]">Release Date</p>
                <p className="font-semibold text-[#c4d1ca] font-tabular">{releaseDate}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#a198ac]">C-Line</p>
                <p className="text-xs text-[#e4dfe9]">{lockedCLine}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#a198ac]">P-Line</p>
                <p className="text-xs text-[#e4dfe9]">{lockedPLine}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#a198ac]">Content Type</p>
                <p className="text-xs text-[#e4dfe9]">{contentType}</p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-white/8 border-y border-white/10">
            {tracks.map((t, i) => (
              <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#a198ac] font-tabular">{i + 1}.</span>
                  <span className="font-semibold text-[#e4dfe9]">{t.trackName}</span>
                  <span className="text-xs text-[#a198ac]">{t.audioFileName || (t.driveLink ? 'Drive link attached' : 'No file yet')}</span>
                </div>
                <span className="text-xs font-mono text-[#c4d1ca]">
                  {t.isrc || 'Auto-generated ISRC'}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-full px-5 py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 text-[#e4dfe9] inline-flex items-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Edit Tracks</span>
              </button>
              <button
                type="button"
                onClick={() => persistDraftNow(true)}
                className="rounded-full px-5 py-3 text-sm font-semibold bg-white/8 hover:bg-white/14 border border-white/10 text-[#e4dfe9] inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-[#c4d1ca]" />
                <span>Save Draft</span>
              </button>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="yume-cta rounded-full px-8 py-3 text-sm font-bold disabled:opacity-65 cursor-pointer"
            >
              {submitting ? 'Submitting Release...' : 'Submit for Review'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
