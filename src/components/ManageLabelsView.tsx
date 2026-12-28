import { Building2, Lock } from 'lucide-react';
import { formatDate } from '../lib/format';
import type { LabelRecord } from '../types';

export function ManageLabelsView({
  labels,
}: {
  labels: LabelRecord[];
  impersonatingUserId?: string | null;
  onChanged?: () => void;
  onNotify?: (type: 'success' | 'error', message: string) => void;
}) {
  const assignedLabels = labels.filter((l) => l.isGlobal || l.userId !== null);

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="yume-panel rounded-[24px] sm:rounded-[30px] p-4 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#c4d1ca]/16 border border-[#c4d1ca]/35 px-3 py-1 text-xs font-semibold text-[#c4d1ca]">
            <Lock className="w-3.5 h-3.5" />
            <span>Locked to Damn Studios</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#e4dfe9]">Imprint Labels</h2>
          <p className="text-xs sm:text-sm text-[#a198ac] max-w-xl">
            Releases are distributed under <strong className="text-[#e4dfe9]">Damn Studios</strong>. Only administrators can add or assign additional imprint labels to your account.
          </p>
        </div>
      </div>

      <section className="yume-card rounded-[24px] sm:rounded-[28px] p-4 sm:p-6 space-y-4">
        <h3 className="font-display text-lg font-bold text-[#e4dfe9]">Available Imprint Labels</h3>
        {assignedLabels.length === 0 ? (
          <div className="py-6 text-sm text-[#a198ac]">
            Damn Studios is assigned as your default imprint label.
          </div>
        ) : (
          <div className="divide-y divide-white/8">
            {assignedLabels.map((lbl) => (
              <div key={lbl.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-[#4b3f5e]/35 border border-white/10 flex items-center justify-center text-[#c4d1ca] shrink-0">
                    <Building2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#e4dfe9] truncate">{lbl.name}</p>
                    <p className="text-xs text-[#a198ac]">
                      {lbl.isGlobal ? 'Global · Assigned to all artists' : 'Assigned by Admin'} · {formatDate(lbl.createdAt)}
                    </p>
                  </div>
                </div>
                <span className="self-start sm:self-auto inline-flex items-center gap-1 rounded-full bg-white/8 border border-white/10 px-3 py-1 text-[11px] font-semibold text-[#a198ac] shrink-0">
                  <Lock className="w-3 h-3" />
                  <span>Admin Managed</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
