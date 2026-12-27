import { useState, type FormEvent } from 'react';
import { ExternalLink, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ArtistProfile } from '../types';
import { EmptyState, Modal } from './ui';

export function ManageArtistsView({
  artists,
  impersonatingUserId,
  onChanged,
  onNotify,
}: {
  artists: ArtistProfile[];
  impersonatingUserId: string | null;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ArtistProfile | null>(null);
  const [name, setName] = useState('');
  const [spotifyUrl, setSpotifyUrl] = useState('');
  const [appleMusicUrl, setAppleMusicUrl] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditing(null);
    setName('');
    setSpotifyUrl('');
    setAppleMusicUrl('');
    setInstagramUrl('');
    setModalOpen(true);
  }

  function openEdit(artist: ArtistProfile) {
    setEditing(artist);
    setName(artist.name);
    setSpotifyUrl(artist.spotifyUrl);
    setAppleMusicUrl(artist.appleMusicUrl);
    setInstagramUrl(artist.instagramUrl);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        asUserId: impersonatingUserId || undefined,
        name,
        spotifyUrl,
        appleMusicUrl,
        instagramUrl,
      };
      if (editing) {
        await apiRequest(`/api/artists/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Artist profile updated.');
      } else {
        await apiRequest('/api/artists', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Artist profile created.');
      }
      setModalOpen(false);
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save artist profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(artist: ArtistProfile) {
    try {
      await apiRequest(`/api/artists/${artist.id}`, { method: 'DELETE' });
      onNotify('success', `Removed ${artist.name}.`);
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete artist.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#e4dfe9]">Artist Profiles</h2>
          <p className="text-sm text-[#a198ac]">
            Manage artist names and streaming profile URLs (Spotify, Apple Music & Instagram).
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="w-full sm:w-auto yume-cta rounded-full px-5 min-h-[46px] sm:min-h-0 sm:py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Artist Profile</span>
        </button>
      </div>

      {artists.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title="No artist profiles yet"
          description="Save your artist name along with Spotify, Apple Music, and Instagram profile links."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="yume-cta rounded-full px-5 py-2.5 text-xs font-bold cursor-pointer"
            >
              Add First Artist
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {artists.map((artist) => (
            <div key={artist.id} className="yume-panel rounded-[24px] sm:rounded-[28px] p-4 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#e4dfe9] truncate">{artist.name}</h3>
                  <p className="text-xs text-[#a198ac] mt-1">
                    {[
                      artist.spotifyUrl && 'Spotify',
                      artist.appleMusicUrl && 'Apple Music',
                      artist.instagramUrl && 'Instagram',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'No social links added yet'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(artist)}
                    aria-label={`Edit ${artist.name}`}
                    className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#e4dfe9] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(artist)}
                    aria-label={`Delete ${artist.name}`}
                    className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-white/8 hover:bg-[#d49a9e]/20 flex items-center justify-center text-[#a198ac] hover:text-[#dfb0b3] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                {artist.spotifyUrl && (
                  <a
                    href={artist.spotifyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full px-3.5 min-h-[38px] py-1.5 text-xs bg-white/8 hover:bg-white/14 text-[#c4d1ca]"
                  >
                    <span>Spotify</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {artist.appleMusicUrl && (
                  <a
                    href={artist.appleMusicUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full px-3.5 min-h-[38px] py-1.5 text-xs bg-white/8 hover:bg-white/14 text-[#cfa7b8]"
                  >
                    <span>Apple Music</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {artist.instagramUrl && (
                  <a
                    href={artist.instagramUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full px-3.5 min-h-[38px] py-1.5 text-xs bg-white/8 hover:bg-white/14 text-[#b1a2c9]"
                  >
                    <span>Instagram</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Artist Profile' : 'New Artist Profile'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Artist Name *</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Spotify Artist URL</span>
            <input
              type="url"
              value={spotifyUrl}
              onChange={(e) => setSpotifyUrl(e.target.value)}
              placeholder="https://open.spotify.com/artist/..."
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Apple Music URL</span>
            <input
              type="url"
              value={appleMusicUrl}
              onChange={(e) => setAppleMusicUrl(e.target.value)}
              placeholder="https://music.apple.com/artist/..."
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Instagram URL</span>
            <input
              type="url"
              value={instagramUrl}
              onChange={(e) => setInstagramUrl(e.target.value)}
              placeholder="https://instagram.com/..."
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
            />
          </label>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 sm:gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-full px-5 min-h-[44px] py-2.5 text-xs font-semibold bg-white/8 text-[#a198ac] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="yume-cta rounded-full px-6 min-h-[44px] py-2.5 text-xs font-bold cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Artist'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
