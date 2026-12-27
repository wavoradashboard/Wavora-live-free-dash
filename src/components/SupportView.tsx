import { useState, type FormEvent } from 'react';
import { BadgeCheck, LifeBuoy, Send } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type { OACRequest, SupportTicket, UserProfile } from '../types';
import { StatusBadge } from './ui';

export function SupportView({
  user,
  tickets,
  oacRequests,
  impersonatingUserId,
  onChanged,
  onNotify,
}: {
  user: UserProfile;
  tickets: SupportTicket[];
  oacRequests: OACRequest[];
  impersonatingUserId: string | null;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Release Metadata');
  const [message, setMessage] = useState('');
  const [sendingTicket, setSendingTicket] = useState(false);

  const [artistName, setArtistName] = useState(user.stageName);
  const [legalName, setLegalName] = useState(user.name);
  const [spotifyUrl, setSpotifyUrl] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [sendingOac, setSendingOac] = useState(false);

  async function handleTicket(e: FormEvent) {
    e.preventDefault();
    setSendingTicket(true);
    try {
      await apiRequest('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          asUserId: impersonatingUserId || undefined,
          subject,
          category,
          message,
        }),
      });
      setSubject('');
      setMessage('');
      onNotify('success', 'Support ticket submitted.');
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to send ticket.');
    } finally {
      setSendingTicket(false);
    }
  }

  async function handleOac(e: FormEvent) {
    e.preventDefault();
    setSendingOac(true);
    try {
      await apiRequest('/api/oac', {
        method: 'POST',
        body: JSON.stringify({
          asUserId: impersonatingUserId || undefined,
          artistName,
          legalName,
          spotifyUrl,
          youtubeUrl,
        }),
      });
      setSpotifyUrl('');
      setYoutubeUrl('');
      onNotify('success', 'Official Artist Channel application submitted.');
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to submit OAC application.');
    } finally {
      setSendingOac(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6 items-start">
        {/* Support Ticket Form */}
        <section className="yume-panel rounded-[24px] sm:rounded-[30px] p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <LifeBuoy className="w-5 h-5 text-[#cfa7b8]" />
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#e4dfe9]">Submit Support Ticket</h2>
          </div>
          <form onSubmit={handleTicket} className="space-y-4">
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
              >
                <option>Release Metadata</option>
                <option>Royalties & Payouts</option>
                <option>Rights & C/P Lines</option>
                <option>Editorial & Assets</option>
                <option>Account Access</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Subject *</span>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of your question"
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Message *</span>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Share release title, UPC/ISRC, or details so our team can respond quickly..."
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm resize-none"
              />
            </label>
            <button
              type="submit"
              disabled={sendingTicket}
              className="w-full sm:w-auto yume-cta rounded-full px-6 min-h-[46px] py-3 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{sendingTicket ? 'Sending...' : 'Send Ticket'}</span>
            </button>
          </form>
        </section>

        {/* OAC Application Form */}
        <section className="yume-panel rounded-[24px] sm:rounded-[30px] p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <BadgeCheck className="w-5 h-5 text-[#c4d1ca]" />
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#e4dfe9]">YouTube OAC Application</h2>
              <p className="text-xs text-[#a198ac]">Apply for Official Artist Channel verification.</p>
            </div>
          </div>
          <form onSubmit={handleOac} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Artist Name *</span>
                <input
                  type="text"
                  required
                  value={artistName}
                  onChange={(e) => setArtistName(e.target.value)}
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Full Legal Name *</span>
                <input
                  type="text"
                  required
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Spotify Artist URL *</span>
              <input
                type="url"
                required
                value={spotifyUrl}
                onChange={(e) => setSpotifyUrl(e.target.value)}
                placeholder="https://open.spotify.com/artist/..."
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">YouTube Channel URL *</span>
              <input
                type="url"
                required
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://youtube.com/@yourchannel"
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={sendingOac}
              className="w-full sm:w-auto yume-cta rounded-full px-6 min-h-[46px] py-3 text-sm font-bold cursor-pointer"
            >
              {sendingOac ? 'Submitting...' : 'Submit OAC Application'}
            </button>
          </form>
        </section>
      </div>

      {/* History lists */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6">
        <section className="yume-card rounded-[24px] sm:rounded-[28px] p-4 sm:p-6 space-y-4">
          <h3 className="font-display text-lg font-bold text-[#e4dfe9]">Your Support Tickets</h3>
          {tickets.length === 0 ? (
            <p className="text-sm text-[#a198ac]">No tickets submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div key={t.id} className="rounded-2xl bg-[#14121b]/55 border border-white/10 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#e4dfe9]">{t.subject}</p>
                    <StatusBadge status={t.status} />
                  </div>
                  <p className="text-[11px] text-[#a198ac]">{t.category} · {formatDate(t.createdAt)}</p>
                  <p className="text-xs text-[#a198ac] leading-relaxed">{t.message}</p>
                  {t.adminReply && (
                    <div className="mt-2 rounded-xl bg-[#4b3f5e]/28 border border-[#cfa7b8]/25 p-3 text-xs text-[#e4dfe9]">
                      <p className="font-semibold text-[#c4d1ca] mb-0.5">Admin Reply</p>
                      <p>{t.adminReply}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="yume-card rounded-[24px] sm:rounded-[28px] p-4 sm:p-6 space-y-4">
          <h3 className="font-display text-lg font-bold text-[#e4dfe9]">OAC Verification Status</h3>
          {oacRequests.length === 0 ? (
            <p className="text-sm text-[#a198ac]">No OAC verification applications yet.</p>
          ) : (
            <div className="space-y-3">
              {oacRequests.map((o) => (
                <div key={o.id} className="rounded-2xl bg-[#14121b]/55 border border-white/10 p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#e4dfe9]">{o.artistName}</p>
                    <StatusBadge status={o.status} />
                  </div>
                  <p className="text-xs text-[#a198ac]">Legal Name: {o.legalName} · {formatDate(o.createdAt)}</p>
                  <p className="text-xs text-[#cfa7b8] truncate">{o.youtubeUrl}</p>
                  {o.adminNote && <p className="text-xs text-[#c4d1ca] pt-1">Note: {o.adminNote}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
