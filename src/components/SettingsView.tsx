import React from 'react';
import { RotateCcw, Shield, Clock } from 'lucide-react';

interface SettingsViewProps {
  onResetDemoData: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onResetDemoData }) => {
  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 max-w-[1100px] mx-auto space-y-6 animate-page">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-primary">Platform Configuration & Demo Controls</h1>
          <p className="text-xs text-secondary mt-1">
            Configure Travel-Aware SLA buffers, Side-Thread Guard policies, and reset synthetic demo data
          </p>
        </div>

        <button
          onClick={onResetDemoData}
          className="px-3.5 py-2 rounded-btn bg-btn hover:bg-hover-strong border border-subtle text-primary text-xs font-medium flex items-center gap-2"
        >
          <RotateCcw className="w-4 h-4 text-secondary" strokeWidth={1.75} />
          <span>Reset Demo Seed Data</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="stagger-item stagger-1 p-5 rounded-card bg-surface border border-subtle space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <Clock className="w-4 h-4 text-secondary" strokeWidth={1.75} />
            <span>Travel-Aware SLA Formula Buffers (MVP-4)</span>
          </div>
          <p className="text-xs text-secondary">
            <code className="text-primary font-mono">
              Effective Deadline = min(Standard_Priority_SLA, CheckIn_Date - 6h, LCD_Cutoff - 4h)
            </code>
          </p>
          <div className="text-xs text-secondary space-y-1">
            <div>At-Risk Warning Threshold: ≥ 70% of effective window elapsed</div>
            <div>First-Class Escalation Target: Duty Escalation Manager Queue (Rajesh Mehta)</div>
          </div>
        </div>

        <div className="stagger-item stagger-2 p-5 rounded-card bg-surface border border-subtle space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <Shield className="w-4 h-4 text-secondary" strokeWidth={1.75} />
            <span>Side-Thread Guard Policy (MVP-3)</span>
          </div>
          <p className="text-xs text-secondary">
            Explicit recipient lists are stored at the thread level rather than inheriting ticket group defaults.
          </p>
          <div className="text-xs text-secondary space-y-1">
            <div>On Ticket Transfer: Retain external supplier/agency recipients and append new owner</div>
            <div>Internal Notes vs External Replies: Enforced visual and role isolation</div>
          </div>
        </div>
      </div>
    </div>
  );
};
