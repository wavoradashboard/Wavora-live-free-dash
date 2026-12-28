import { useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Disc3, ExternalLink, Link2, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type {
  ArtistProfile,
  ReleaseRecord,
  SpotifyMappingRequest,
  UserProfile,
} from '../types';
import { StatusBadge } from './ui';

const CREATE_NEW_PROFILE_TEXT = 'Create A New Artist Profile';

function isSafeHttpUrl(raw: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(raw.trim());
}

export function SpotifyMappingView({
  user,
  releases,
  artists,
  mappings,
  impersonatingUserId,
  onChanged,
  onNotify,
}: {
  user: UserProfile;
  releases: ReleaseRecord[];
  artists: ArtistProfile[];
  mappings: SpotifyMappingRequest[];
  impersonatingUserId: string | null;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [registeredEmail, setRegisteredEmail] = useState(user.email);
  const [songName, setSongName] = useState('');
  const [songUrl, setSongUrl] = useState('');
  const [isrc, setIsrc] = useState('');
  const [spotifyArtistUrl, setSpotifyArtistUrl] = useState('');
  const [artistName, setArtistName] = useState(user.stageName);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const trackOptions = useMemo(() => {
    const items: Array<{
      id: string;
      trackName: string;
      artistName: string;
      isrc: string;
      releaseName: string;
    }> = [];
    for (const rel of releases) {
      for (const tr of rel.tracks) {
        items.push({
          id: `${rel.id}_${tr.id}`,
          trackName: tr.trackName,
          artistName: tr.mainArtist || rel.mainArtist,
          isrc: tr.isrc || '',
          releaseName: rel.releaseName,
        });
      }
    }
    return items;
  }, [releases]);

  const savedSpotifyArtists = useMemo(
    () => artists.filter((a) => isSafeHttpUrl(a.spotifyUrl)),
    [artists],
  );

  function applyTrackPreset(optionId: string) {
    const found = trackOptions.find((t) => t.id === optionId);
    if (!found) return;
    setSongName(found.trackName);
    setArtistName(found.artistName);
    if (found.isrc) {
      setIsrc(found.isrc.toUpperCase());
    }
    const matchedArtist = savedSpotifyArtists.find(
      (a) => a.name.trim().toLowerCase() === found.artistName.trim().toLowerCase(),
    );
    if (matchedArtist && !spotifyArtistUrl.trim()) {
      setSpotifyArtistUrl(matchedArtist.spotifyUrl);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!termsAccepted) {
      onNotify('error', 'Please accept the Terms & Conditions before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/spotify-mappings', {
        method: 'POST',
        body: JSON.stringify({
          asUserId: impersonatingUserId || undefined,
          registeredEmail: registeredEmail.trim(),
          songName: songName.trim(),
          songUrl: songUrl.trim(),
          isrc: isrc.trim().toUpperCase(),
          spotifyArtistUrl: spotifyArtistUrl.trim(),
          artistName: artistName.trim(),
          termsAccepted: true,
        }),
      });
      setSongName('');
      setSongUrl('');
      setIsrc('');
      setSpotifyArtistUrl('');
      setTermsAccepted(false);
      onNotify('success', 'Spotify Profile Mapping request submitted.');
      onChanged();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Unable to submit Spotify mapping request.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* Main Spotify Profile Mapping Form */}
        <section className="xl:col-span-7 yume-panel rounded-[24px] sm:rounded-[30px] p-4 sm:p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#c4d1ca]/15 border border-[#c4d1ca]/30 flex items-center justify-center shrink-0">
              <Link2 className="w-5 h-5 text-[#c4d1ca]" />
            </div>
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#e4dfe9]">
                Spotify Profile Mapping
              </h1>
              <p className="text-xs sm:text-sm text-[#a198ac] mt-0.5">
                Link your WAVORA LIVE release to your verified Spotify Artist page or request a new artist profile.
              </p>
            </div>
          </div>

          {trackOptions.length > 0 && (
            <div className="rounded-2xl bg-[#14121b]/55 border border-white/10 p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#c4d1ca]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Quick-fill from your WAVORA LIVE releases (optional)</span>
              </div>
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) applyTrackPreset(e.target.value);
                }}
                className="w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
              >
                <option value="">Select a released track to autofill Song Name, Artist & ISRC...</option>
                {trackOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.trackName} — {t.artistName}
                    {t.isrc ? ` (${t.isrc})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-[#e4dfe9]">
                Registered Email ID <span className="text-[#dfb0b3]">*</span>
              </span>
              <input
                type="email"
                required
                value={registeredEmail}
                onChange={(e) => setRegisteredEmail(e.target.value)}
                placeholder="Email Address"
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#e4dfe9]">
                Song Name <span className="text-[#dfb0b3]">*</span>
              </span>
              <input
                type="text"
                required
                value={songName}
                onChange={(e) => setSongName(e.target.value)}
                placeholder="Enter exact song title"
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#e4dfe9]">
                Song URL (Spotify) <span className="text-[#dfb0b3]">*</span>
              </span>
              <input
                type="url"
                required
                value={songUrl}
                onChange={(e) => setSongUrl(e.target.value)}
                placeholder="https://open.spotify.com/track/..."
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#e4dfe9]">
                ISRC <span className="text-[#dfb0b3]">*</span>
              </span>
              <input
                type="text"
                required
                value={isrc}
                onChange={(e) => setIsrc(e.target.value.toUpperCase())}
                placeholder="e.g. INYUM2600142"
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm font-mono uppercase"
              />
            </label>

            <div className="space-y-2">
              <label className="block">
                <span className="text-xs font-semibold text-[#e4dfe9]">
                  Spotify Artist URL (or write - &quot;{CREATE_NEW_PROFILE_TEXT}&quot;){' '}
                  <span className="text-[#dfb0b3]">*</span>
                </span>
                <input
                  type="text"
                  required
                  value={spotifyArtistUrl}
                  onChange={(e) => setSpotifyArtistUrl(e.target.value)}
                  placeholder={`https://open.spotify.com/artist/... or ${CREATE_NEW_PROFILE_TEXT}`}
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                />
              </label>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSpotifyArtistUrl(CREATE_NEW_PROFILE_TEXT)}
                  className="min-h-[44px] sm:min-h-[36px] rounded-full px-3.5 py-2 sm:py-1.5 text-xs font-semibold bg-[#cfa7b8]/18 hover:bg-[#cfa7b8]/28 text-[#cfa7b8] border border-[#cfa7b8]/35 cursor-pointer text-center sm:text-left"
                >
                  Use &quot;{CREATE_NEW_PROFILE_TEXT}&quot;
                </button>
                {savedSpotifyArtists.slice(0, 3).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setSpotifyArtistUrl(a.spotifyUrl);
                      if (!artistName.trim()) setArtistName(a.name);
                    }}
                    className="min-h-[44px] sm:min-h-[36px] rounded-full px-3.5 py-2 sm:py-1.5 text-xs font-semibold bg-white/8 hover:bg-white/14 text-[#c4d1ca] border border-white/10 cursor-pointer text-center sm:text-left"
                  >
                    Use {a.name}&apos;s Spotify URL
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-[#e4dfe9]">
                Artist Name <span className="text-[#dfb0b3]">*</span>
              </span>
              <input
                type="text"
                required
                value={artistName}
                onChange={(e) => setArtistName(e.target.value)}
                placeholder="Primary artist stage name"
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
              />
            </label>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#e4dfe9]">
                Terms &amp; Conditions <span className="text-[#dfb0b3]">*</span>
              </span>
              <label className="rounded-2xl bg-[#14121b]/65 border border-white/10 p-3.5 sm:p-4 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 w-5 h-5 shrink-0 accent-[#cfa7b8] rounded cursor-pointer"
                />
                <span className="text-xs text-[#e4dfe9]/90 leading-relaxed">
                  <strong>I Accept These Terms</strong> &ndash; 1) We link only those songs and profiles which
                  are released by WAVORA LIVE. 2) Artist Page should be verified on Spotify (or request
                  &quot;{CREATE_NEW_PROFILE_TEXT}&quot;). 3) It takes 24 hours to 48 hours and sometimes 3
                  days to 5 days; WAVORA LIVE recommends checking after 6 or 7 working days. 4) Filling this
                  form and submitting your information grants permission to WAVORA LIVE to link the song with
                  your Spotify Artist profile.
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto min-h-[48px] yume-cta rounded-full px-8 py-3 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'Submitting...' : 'Submit'}</span>
            </button>
          </form>
        </section>

        {/* Submitted Spotify Profile Mapping Requests */}
        <section className="xl:col-span-5 yume-card rounded-[24px] sm:rounded-[30px] p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#e4dfe9]">Mapping Requests</h2>
              <p className="text-xs text-[#a198ac]">Track the status of your Spotify profile linkings.</p>
            </div>
            <span className="rounded-full px-3 py-1 text-xs font-bold bg-white/10 text-[#c4d1ca] font-tabular">
              {mappings.length}
            </span>
          </div>

          {mappings.length === 0 ? (
            <div className="rounded-2xl bg-[#14121b]/45 border border-white/8 p-6 text-center space-y-2">
              <Disc3 className="w-7 h-7 text-[#cfa7b8]/70 mx-auto" />
              <p className="text-sm font-semibold text-[#e4dfe9]">No mapping requests yet</p>
              <p className="text-xs text-[#a198ac]">
                Submit the form whenever a WAVORA LIVE track needs linking to your Spotify Artist page.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {mappings.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#e4dfe9] truncate">{m.songName}</p>
                      <p className="text-xs text-[#cfa7b8] truncate">{m.artistName}</p>
                    </div>
                    <StatusBadge status={m.status} />
                  </div>

                  <div className="grid grid-cols-1 gap-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[#a198ac]">
                      <span>ISRC</span>
                      <span className="font-mono text-[#c4d1ca]">{m.isrc}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[#a198ac]">
                      <span>Submitted</span>
                      <span className="font-tabular">{formatDate(m.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    {isSafeHttpUrl(m.songUrl) && (
                      <a
                        href={m.songUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[42px] sm:min-h-[34px] inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 bg-white/8 hover:bg-white/15 text-[#c4d1ca]"
                      >
                        <span>Song Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {isSafeHttpUrl(m.spotifyArtistUrl) ? (
                      <a
                        href={m.spotifyArtistUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[42px] sm:min-h-[34px] inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 bg-white/8 hover:bg-white/15 text-[#cfa7b8]"
                      >
                        <span>Artist Profile</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span className="rounded-full px-3 py-1.5 bg-[#cfa7b8]/15 text-[#cfa7b8] text-[11px] font-semibold">
                        {m.spotifyArtistUrl}
                      </span>
                    )}
                  </div>

                  {m.adminNote && (
                    <div className="rounded-xl bg-[#4b3f5e]/28 border border-[#cfa7b8]/25 p-3 text-xs text-[#e4dfe9]">
                      <p className="font-semibold text-[#c4d1ca] mb-0.5">Admin Note</p>
                      <p>{m.adminNote}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
