import React, { useState } from 'react';
import {
  Home,
  FileText,
  Cpu,
  BarChart3,
  Settings,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { RoleId, RoleProfile } from '../types/ticketmind';
import { ROLES } from '../data/syntheticData';

export type NavTab = 'home' | 'tickets' | 'agents' | 'insights' | 'settings';

interface SidebarProps {
  activeNav: NavTab;
  onSelectNav: (nav: NavTab) => void;
  currentRole: RoleProfile;
  onSelectRole: (roleId: RoleId) => void;
  escalatedCount: number;
  atRiskCount: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  currentRole,
  onSelectRole,
  escalatedCount,
  atRiskCount,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: string | number;
  }[] = [
    { id: 'home', label: 'Overview', icon: <Home className="w-4 h-4 shrink-0" strokeWidth={1.75} /> },
    {
      id: 'tickets',
      label: 'Tickets',
      icon: <FileText className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
      badge: atRiskCount > 0 ? atRiskCount : undefined,
    },
    {
      id: 'agents',
      label: 'Agents',
      icon: <Cpu className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
    },
    {
      id: 'insights',
      label: 'Insights',
      icon: <BarChart3 className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
    },
  ];

  const handleNavClick = (id: NavTab) => {
    onSelectNav(id);
    onCloseMobile();
  };

  const renderSidebarContent = (isCollapsedDesktop: boolean) => (
    <div className="h-full flex flex-col justify-between select-none">
      {/* Top Header + Navigation */}
      <div>
        <div
          className={`h-14 px-3 border-b border-subtle flex items-center ${
            isCollapsedDesktop ? 'justify-center' : 'justify-between'
          }`}
        >
          <div
            className={`flex items-center overflow-hidden transition-opacity duration-normal ease-standard ${
              isCollapsedDesktop ? 'w-0 opacity-0 pointer-events-none' : 'w-auto opacity-100 pl-2'
            }`}
          >
            <span className="text-sm font-semibold text-primary tracking-tight whitespace-nowrap">
              TicketMind
            </span>
            <span className="ml-2 text-xs text-secondary whitespace-nowrap">TBO</span>
          </div>

          {/* Desktop Collapse Button */}
          <button
            onClick={onToggleCollapse}
            title={isCollapsedDesktop ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
            aria-label={isCollapsedDesktop ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden md:flex w-8 h-8 rounded-btn items-center justify-center text-secondary hover:text-primary hover:bg-hover"
          >
            {isCollapsedDesktop ? (
              <PanelLeftOpen className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <PanelLeftClose className="w-4 h-4" strokeWidth={1.75} />
            )}
          </button>

          {/* Mobile Close Button */}
          <button
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="md:hidden w-8 h-8 rounded-btn flex items-center justify-center text-secondary hover:text-primary hover:bg-hover"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="p-2 space-y-1">
          {navItems.map((item) => {
            const isActive = activeNav === item.id;
            return (
              <div key={item.id} className="relative group">
                <button
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full h-10 flex items-center rounded-btn text-sm font-medium transition-colors duration-fast ease-standard ${
                    isCollapsedDesktop ? 'justify-center px-0' : 'justify-between px-3'
                  } ${
                    isActive
                      ? 'bg-hover-strong text-primary'
                      : 'text-secondary hover:text-primary hover:bg-hover'
                  }`}
                >
                  <span className="flex items-center min-w-0">
                    <span className={isActive ? 'text-primary' : 'text-secondary'}>{item.icon}</span>
                    <span
                      className={`whitespace-nowrap overflow-hidden transition-all duration-normal ease-standard ${
                        isCollapsedDesktop ? 'w-0 opacity-0 ml-0' : 'w-auto opacity-100 ml-3'
                      }`}
                    >
                      {item.label}
                    </span>
                  </span>

                  {!isCollapsedDesktop && item.badge !== undefined && (
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-elevated border border-subtle text-secondary font-medium">
                      {item.badge}
                    </span>
                  )}
                </button>

                {/* Tooltip when collapsed on desktop */}
                {isCollapsedDesktop && (
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-fast ease-standard absolute left-14 top-1/2 -translate-y-1/2 z-50 px-2.5 py-1 rounded-btn bg-elevated border border-subtle text-xs text-primary whitespace-nowrap">
                    {item.label}
                    {item.badge !== undefined ? ` (${item.badge})` : ''}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Access Scope Summary (Fades out smoothly when collapsed) */}
        <div
          className={`mx-2 mt-4 overflow-hidden transition-all duration-normal ease-standard ${
            isCollapsedDesktop ? 'opacity-0 max-h-0 pointer-events-none' : 'opacity-100 max-h-48'
          }`}
        >
          <div className="p-3 rounded-card bg-app border border-subtle space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-primary">Access Scope</span>
              {currentRole.id === 'requester' && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-elevated text-secondary border border-subtle">
                  Isolated
                </span>
              )}
            </div>
            <p className="text-xs text-secondary leading-relaxed">{currentRole.description}</p>
            {escalatedCount > 0 && currentRole.id !== 'requester' && (
              <div className="pt-2 border-t border-subtle flex items-center justify-between text-xs">
                <span className="text-secondary">EM Queue</span>
                <span className="text-primary font-medium">{escalatedCount} active</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Role Switcher */}
      <div className="p-2 border-t border-subtle relative">
        {roleMenuOpen && (
          <div
            className={`animate-modal absolute bottom-16 ${
              isCollapsedDesktop ? 'left-2 w-60' : 'left-2 right-2'
            } bg-elevated border border-subtle rounded-card p-1.5 z-50 space-y-0.5`}
          >
            <div className="px-2.5 py-1.5 text-[11px] font-medium text-secondary">
              Switch Role (MVP-7)
            </div>
            {ROLES.map((role) => {
              const selected = role.id === currentRole.id;
              return (
                <button
                  key={role.id}
                  onClick={() => {
                    onSelectRole(role.id);
                    setRoleMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-btn text-left text-xs ${
                    selected
                      ? 'bg-hover-strong text-primary'
                      : 'text-secondary hover:text-primary hover:bg-hover'
                  }`}
                >
                  <div className="w-6 h-6 rounded-full bg-btn border border-subtle flex items-center justify-center text-primary font-medium text-[11px] shrink-0">
                    {role.avatarInitial}
                  </div>
                  <div className="truncate">
                    <div className="font-medium text-primary truncate">{role.shortLabel}</div>
                    <div className="text-[11px] text-secondary truncate">{role.userName}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="relative group">
          <button
            onClick={() => setRoleMenuOpen((o) => !o)}
            className={`w-full h-10 flex items-center rounded-btn hover:bg-hover transition-colors ${
              isCollapsedDesktop ? 'justify-center px-0' : 'justify-between px-2.5'
            }`}
          >
            <div className="flex items-center min-w-0">
              <div className="w-7 h-7 rounded-full bg-btn border border-subtle flex items-center justify-center text-primary font-medium text-xs shrink-0">
                {currentRole.avatarInitial}
              </div>
              <div
                className={`text-left truncate whitespace-nowrap overflow-hidden transition-all duration-normal ease-standard ${
                  isCollapsedDesktop ? 'w-0 opacity-0 ml-0' : 'w-auto opacity-100 ml-2.5'
                }`}
              >
                <div className="text-xs font-medium text-primary truncate">{currentRole.shortLabel}</div>
                <div className="text-[11px] text-secondary truncate">{currentRole.userName}</div>
              </div>
            </div>
            {!isCollapsedDesktop && (
              <ChevronDown
                className={`w-4 h-4 text-secondary transition-transform duration-fast ${
                  roleMenuOpen ? 'rotate-180' : ''
                }`}
                strokeWidth={1.75}
              />
            )}
          </button>

          {isCollapsedDesktop && (
            <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-fast ease-standard absolute left-14 top-1/2 -translate-y-1/2 z-50 px-2.5 py-1 rounded-btn bg-elevated border border-subtle text-xs text-primary whitespace-nowrap">
              {currentRole.shortLabel} ({currentRole.userName})
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Retractable Sidebar (260px expanded / 64px collapsed) */}
      <aside
        className={`hidden md:block shrink-0 bg-surface border-r border-subtle transition-[width] duration-normal ease-standard ${
          collapsed ? 'w-[64px]' : 'w-[260px]'
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Mobile Overlay Drawer */}
      <div
        className={`md:hidden fixed inset-0 z-50 transition-opacity duration-normal ease-standard ${
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Backdrop */}
        <div
          onClick={onCloseMobile}
          className="absolute inset-0 bg-black/60"
        />
        {/* Slide-in Drawer */}
        <aside
          className={`relative w-[260px] h-full bg-surface border-r border-subtle transition-transform duration-normal ease-standard ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarContent(false)}
        </aside>
      </div>
    </>
  );
};
