import React, { useState } from 'react';
import { Link2, Calendar, Building2, X } from 'lucide-react';
import { AGENCIES, INTENT_TAXONOMY } from '../data/syntheticData';
import { IntentCode, Priority, RoleProfile } from '../types/ticketmind';

interface NewTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentRole: RoleProfile;
  onCreateTicket: (input: {
    title: string;
    description: string;
    agencyId: string;
    tboh: string;
    priority: Priority;
    manualIntent: IntentCode | 'auto';
    checkInDate: string;
    lcdDate: string;
    hotelOrSupplier: string;
    urgentSlaSim: boolean;
  }) => void;
}

export const NewTicketModal: React.FC<NewTicketModalProps> = ({
  isOpen,
  onClose,
  currentRole,
  onCreateTicket,
}) => {
  const [title, setTitle] = useState('Follow-up: TBOH-88421 wallet refund still pending before LCD');
  const [description, setDescription] = useState(
    'Opening another ticket on booking TBOH-88421 at Hilton Dubai Jumeirah. Refund of $4,850 is still not credited to our agency wallet and replacement booking LCD is today.'
  );
  const [agencyId, setAgencyId] = useState(currentRole.agencyId || 'AGN-101');
  const [tboh, setTboh] = useState('TBOH-88421');
  const [priority, setPriority] = useState<Priority>('P1');
  const [manualIntent, setManualIntent] = useState<IntentCode | 'auto'>('auto');
  const [checkInDate, setCheckInDate] = useState('Jan 20, 2025');
  const [lcdDate, setLcdDate] = useState('Jan 18, 2025');
  const [hotelOrSupplier, setHotelOrSupplier] = useState('Hilton Dubai Jumeirah');
  const [urgentSlaSim, setUrgentSlaSim] = useState(true);

  if (!isOpen) return null;

  return (
    <div className="animate-backdrop fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="animate-modal w-full max-w-2xl rounded-card bg-elevated border border-subtle p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-primary">Create Context-Rich Ticket (MVP-1)</h3>
            <p className="text-xs text-secondary mt-0.5">
              All six agent outputs compute immediately upon ticket creation
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-btn flex items-center justify-center text-secondary hover:text-primary hover:bg-hover"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Preset Quick Fillers */}
        <div className="p-3 rounded-card bg-surface border border-subtle flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-secondary font-medium flex items-center gap-1.5">
            <Link2 className="w-4 h-4 text-secondary" strokeWidth={1.75} />
            <span>Demo Presets</span>
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTitle('4th Contact: Refund still missing on TBOH-88421');
                setDescription(
                  'Urgent refund delay on TBOH-88421 ($4,850 at Hilton Dubai Jumeirah). Need instant wallet credit before Jan 18 LCD cutoff.'
                );
                setAgencyId('AGN-101');
                setTboh('TBOH-88421');
                setPriority('P1');
                setManualIntent('auto');
                setCheckInDate('Jan 20, 2025');
                setLcdDate('Jan 18, 2025');
                setHotelOrSupplier('Hilton Dubai Jumeirah');
                setUrgentSlaSim(true);
              }}
              className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium"
            >
              Preset 1: Repeat TBOH-88421 Refund (Links 3 Tickets)
            </button>
            <button
              type="button"
              onClick={() => {
                setTitle('Guest at Hotel Lobby — Dropped XML PNR Confirmation');
                setDescription(
                  'Inventory sync dropped hotel confirmation for TBOH-77304 at Marina Bay Sands. Check-in is today.'
                );
                setAgencyId('AGN-103');
                setTboh('TBOH-77304');
                setPriority('P1');
                setManualIntent('auto');
                setCheckInDate('Jan 18, 2025 (Today)');
                setLcdDate('Jan 16, 2025');
                setHotelOrSupplier('Marina Bay Sands');
                setUrgentSlaSim(true);
              }}
              className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium"
            >
              Preset 2: APAC Inventory Sync Emergency
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-secondary">Ticket Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full mt-1.5 px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-secondary flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Agency Identity</span>
            </label>
            <select
              value={agencyId}
              disabled={currentRole.id === 'requester'}
              onChange={(e) => setAgencyId(e.target.value)}
              className="w-full mt-1.5 px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
            >
              {AGENCIES.map((ag) => (
                <option key={ag.id} value={ag.id}>
                  {ag.name} ({ag.region} · {ag.tier})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-secondary">TBOH Booking Reference</label>
            <input
              value={tboh}
              onChange={(e) => setTboh(e.target.value)}
              placeholder="e.g. TBOH-88421"
              className="w-full mt-1.5 px-3 py-2 rounded-card bg-surface border border-subtle text-xs font-mono text-primary"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-secondary">Intent Classification</label>
            <select
              value={manualIntent}
              onChange={(e) => setManualIntent(e.target.value as IntentCode | 'auto')}
              className="w-full mt-1.5 px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
            >
              <option value="auto">Auto-Classify (Hybrid Rule + Model)</option>
              {(Object.keys(INTENT_TAXONOMY) as IntentCode[]).map((code) => (
                <option key={code} value={code}>
                  Manual: {INTENT_TAXONOMY[code].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-secondary">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="w-full mt-1.5 px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
            >
              <option value="P1">P1 · High (Critical Travel Impact)</option>
              <option value="P2">P2 · Medium</option>
              <option value="P3">P3 · Low</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-secondary flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Check-in Date</span>
            </label>
            <input
              value={checkInDate}
              onChange={(e) => setCheckInDate(e.target.value)}
              className="w-full mt-1.5 px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-secondary flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>LCD (Last Cancellation Date)</span>
            </label>
            <input
              value={lcdDate}
              onChange={(e) => setLcdDate(e.target.value)}
              className="w-full mt-1.5 px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
            />
          </div>

          <div className="md:col-span-2">
            <label className="text-xs font-medium text-secondary">Description & Travel Context</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="w-full mt-1.5 px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <label className="flex items-center gap-2 text-xs text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={urgentSlaSim}
              onChange={(e) => setUrgentSlaSim(e.target.checked)}
              className="rounded accent-[#ECECEC]"
            />
            <span>Simulate Check-in / LCD within 4h cutoff (SLA At-Risk)</span>
          </label>

          <div className="flex gap-2">
            <button onClick={onClose} className="px-3 py-2 rounded-btn text-xs text-secondary hover:text-primary">
              Cancel
            </button>
            <button
              onClick={() => {
                if (!title.trim() || !tboh.trim()) return;
                onCreateTicket({
                  title,
                  description,
                  agencyId,
                  tboh,
                  priority,
                  manualIntent,
                  checkInDate,
                  lcdDate,
                  hotelOrSupplier,
                  urgentSlaSim,
                });
                onClose();
              }}
              className="px-4 py-2 rounded-btn bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] text-xs font-medium"
            >
              Create Ticket
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
