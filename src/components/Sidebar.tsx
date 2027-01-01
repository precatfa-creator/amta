import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Globe,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AppView, Language, Profile } from '../types';
import { useWheelStep } from '../hooks/useWheelStep';
import { translations } from '../lib/i18n';
import { AmtaLogo } from './AmtaLogo';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

export interface SidebarNavItem {
  id: AppView;
  label: string;
  icon: LucideIcon;
}

interface SidebarProps {
  lang: Language;
  view: AppView;
  navGroups: SidebarNavItem[][];
  unreadCount: number;
  profile: Profile;
  isDark: boolean;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapsed: () => void;
  onCloseMobile: () => void;
  onNavigate: (view: AppView) => void;
  /** Moves to the next (1) or previous (-1) page in sidebar order. */
  onStep: (direction: 1 | -1) => void;
  onQuickAdd: () => void;
  onSearch: () => void;
  onOpenNotifications: () => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  /** Only with an account. Takes the place of the collapse button, since the border collapses it too. */
  onLogOut?: () => void;
}

const RAIL_WIDTH = 68;
const PANEL_WIDTH = 240;
/** Pointer travel below this counts as a click on the border, not a drag. */
const DRAG_THRESHOLD = 4;

/** A second click this soon after a border toggle is a double-click, not a request to undo it. */
const DOUBLE_CLICK_MS = 400;

const isCollapsedWidth = (width: number) => width < (RAIL_WIDTH + PANEL_WIDTH) / 2;

export const Sidebar: React.FC<SidebarProps> = (props) => {
  const { lang, collapsed, mobileOpen, onToggleCollapsed, onStep, onCloseMobile } = props;
  const isAr = lang === 'ar';
  const asideRef = useRef<HTMLElement>(null);
  useWheelStep(asideRef, onStep);
  const edgeToggledAt = useRef(0);
  const dragRef = useRef<{ startX: number; startWidth: number; width: number; moved: boolean } | null>(null);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const restingWidth = collapsed ? RAIL_WIDTH : PANEL_WIDTH;
  const showRail = dragWidth === null ? collapsed : isCollapsedWidth(dragWidth);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startWidth: restingWidth, width: restingWidth, moved: false };
  };

  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    // The release can be missed, e.g. outside the window. Without this the border sticks to the mouse.
    if (e.buttons === 0) return endDrag(e);
    // The sidebar sits on the right in Arabic, so dragging left widens it there.
    const travel = (e.clientX - drag.startX) * (isAr ? -1 : 1);
    if (!drag.moved && Math.abs(travel) < DRAG_THRESHOLD) return;
    drag.moved = true;
    drag.width = Math.min(PANEL_WIDTH, Math.max(RAIL_WIDTH, drag.startWidth + travel));
    setDragWidth(drag.width);
  };

  const cancelDrag = () => {
    dragRef.current = null;
    setDragWidth(null);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    cancelDrag();
    const secondClick = !drag.moved && e.timeStamp - edgeToggledAt.current < DOUBLE_CLICK_MS;
    if (secondClick) return;
    if (!drag.moved || isCollapsedWidth(drag.width) !== collapsed) {
      edgeToggledAt.current = e.timeStamp;
      onToggleCollapsed();
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    const onControl = (e.target as HTMLElement).closest('button, a, input, .fixed, [data-sidebar-edge]');
    const endsEdgeClick = e.timeStamp - edgeToggledAt.current < DOUBLE_CLICK_MS;
    if (!onControl && !endsEdgeClick) onToggleCollapsed();
  };

  const drawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    drawerRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previousFocus?.focus();
    };
    // onCloseMobile is recreated on every render; re-running would steal focus back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobileOpen]);

  return (
    <>
      <aside
        ref={asideRef}
        // Otherwise a double-click here selects the nearest word on the page.
        onMouseDown={(e) => e.detail > 1 && e.preventDefault()}
        onDoubleClick={handleDoubleClick}
        style={{ width: dragWidth ?? restingWidth }}
        className={`hidden select-none md:sticky md:top-0 md:z-20 md:flex md:h-screen md:shrink-0 md:flex-col md:border-e md:border-border-hair md:bg-surface ${
          dragWidth === null ? 'transition-[width] duration-200 ease-out' : ''
        }`}
      >
        {/* The full panel keeps its width and is clipped, so labels do not reflow mid-resize. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className={`flex min-h-0 flex-1 flex-col ${showRail ? '' : 'w-[239px]'}`}>
            {showRail ? <SidebarRail {...props} /> : <SidebarPanel {...props} />}
          </div>
        </div>
        {/* Mouse and touch shortcut only; keyboard users have Ctrl+B. */}
        <div
          data-sidebar-edge
          aria-hidden="true"
          title={isAr ? 'انقر أو اسحب لتغيير حجم القائمة' : 'Click or drag to resize the sidebar'}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onLostPointerCapture={endDrag}
          onPointerCancel={cancelDrag}
          className="group absolute inset-y-0 -end-2 w-2.5 cursor-ew-resize touch-none"
        >
          <span
            className={`absolute inset-y-0 start-0.5 w-0.5 transition-colors ${
              dragWidth === null ? 'group-hover:bg-sage/40' : 'bg-sage/60'
            }`}
          />
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="animate-amta-backdrop absolute inset-0 bg-black/35 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'ar' ? 'القائمة الجانبية' : 'Sidebar menu'}
            tabIndex={-1}
            className="animate-amta-backdrop absolute inset-y-0 start-0 flex w-[84vw] max-w-xs flex-col border-e border-border-hair bg-surface pb-[env(safe-area-inset-bottom)] shadow-xl focus:outline-none"
          >
            <SidebarPanel {...props} isDrawer />
          </div>
        </div>
      )}
    </>
  );
};

/* Collapsed, icon-only version (desktop) */
const SidebarRail: React.FC<SidebarProps> = ({
  lang,
  view,
  navGroups,
  unreadCount,
  profile,
  isDark,
  onToggleCollapsed,
  onNavigate,
  onQuickAdd,
  onSearch,
  onOpenNotifications,
  onToggleLanguage,
  onToggleTheme,
  onLogOut,
}) => {
  const isAr = lang === 'ar';
  const t = translations[lang];

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-1 py-3">
      {onLogOut ? (
        <RailButton label={isAr ? 'تسجيل الخروج' : 'Log out'} icon={LogOut} onClick={onLogOut} />
      ) : (
        <RailButton
          label={isAr ? 'توسيع القائمة' : 'Expand sidebar'}
          icon={isAr ? PanelRightOpen : PanelLeftOpen}
          onClick={onToggleCollapsed}
          expanded={false}
        />
      )}
      <button
        type="button"
        onClick={onQuickAdd}
        title={t.actions.quickAdd}
        aria-label={t.actions.quickAdd}
        className="btn-primary my-1 flex h-10 w-10 shrink-0 items-center justify-center"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
      <RailButton label={t.actions.search} icon={Search} onClick={onSearch} />

      <nav
        aria-label={isAr ? 'التنقل الرئيسي' : 'Main navigation'}
        className="amta-scroll flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto"
      >
        {navGroups.map((group, i) => (
          <React.Fragment key={group[0].id}>
            {i > 0 && <hr className="my-1.5 w-7 shrink-0 border-border-hair" />}
            {group.map((item) => (
              <RailButton
                key={item.id}
                label={item.label}
                icon={item.icon}
                active={view === item.id}
                onClick={() => onNavigate(item.id)}
              />
            ))}
          </React.Fragment>
        ))}
      </nav>

      <div className="flex flex-col items-center gap-1 border-t border-border-hair pt-2">
        <button
          type="button"
          onClick={() => onNavigate('profile')}
          title={t.nav.profile}
          aria-label={t.nav.profile}
          aria-current={view === 'profile' ? 'page' : undefined}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
            view === 'profile' ? 'bg-sage-soft' : 'hover:bg-surface-subtle'
          }`}
        >
          <Avatar profile={profile} size={30} />
        </button>
        <RailButton
          label={t.notifications.title}
          icon={Bell}
          badge={unreadCount}
          onClick={onOpenNotifications}
        />
        <RailButton
          label={isAr ? 'Switch to English' : 'التبديل إلى العربية'}
          icon={Globe}
          onClick={onToggleLanguage}
        />
        <RailButton
          label={isDark ? t.settings.light : t.settings.dark}
          icon={isDark ? Sun : Moon}
          onClick={onToggleTheme}
        />
      </div>
    </div>
  );
};

const RailButton: React.FC<{
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  active?: boolean;
  badge?: number;
  expanded?: boolean;
}> = ({ label, icon: Icon, onClick, active = false, badge = 0, expanded }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={badge > 0 ? `${label} (${badge})` : label}
    aria-current={active ? 'page' : undefined}
    aria-expanded={expanded}
    className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
      active ? 'bg-sage-soft text-sage' : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
    }`}
  >
    <Icon className={`h-4 w-4 ${Icon === LogOut ? 'rtl:-scale-x-100' : ''}`} aria-hidden="true" />
    {badge > 0 && (
      <span className="absolute end-1 top-1 text-[9px] font-bold text-sage tabular-nums">{badge}</span>
    )}
  </button>
);

/* Full-width version, shared by the expanded desktop sidebar and the mobile drawer */
const SidebarPanel: React.FC<SidebarProps & { isDrawer?: boolean }> = ({
  lang,
  view,
  navGroups,
  unreadCount,
  profile,
  isDark,
  isDrawer = false,
  onToggleCollapsed,
  onCloseMobile,
  onNavigate,
  onQuickAdd,
  onSearch,
  onOpenNotifications,
  onToggleLanguage,
  onToggleTheme,
  onLogOut,
}) => {
  const isAr = lang === 'ar';
  const t = translations[lang];
  const collapseLabel = isAr ? 'طي القائمة' : 'Collapse sidebar';
  const corner = isDrawer
    ? { label: t.actions.close, icon: X, onClick: onCloseMobile }
    : onLogOut
      ? { label: isAr ? 'تسجيل الخروج' : 'Log out', icon: LogOut, onClick: onLogOut }
      : {
          label: collapseLabel,
          hint: `${collapseLabel} (Ctrl+B)`,
          icon: isAr ? PanelRightClose : PanelLeftClose,
          onClick: onToggleCollapsed,
          expanded: true,
        };

  // In the drawer every destination also closes it, otherwise the result stays hidden behind it.
  const go = (action: () => void) => () => {
    action();
    if (isDrawer) onCloseMobile();
  };

  return (
    <>
      <div className="flex h-16 shrink-0 items-center gap-2.5 ps-5 pe-3">
        <AmtaLogo lang={lang} size={32} />
        <span className="font-title flex-1 text-lg font-semibold tracking-tight text-ink whitespace-nowrap">
          {t.brand}
        </span>
        <button
          type="button"
          onClick={corner.onClick}
          aria-label={corner.label}
          title={corner.hint ?? corner.label}
          aria-expanded={corner.expanded}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
        >
          <corner.icon className={`h-4 w-4 ${corner.icon === LogOut ? 'rtl:-scale-x-100' : ''}`} aria-hidden="true" />
        </button>
      </div>

      <div className="shrink-0 space-y-2 px-4 pt-1 pb-3">
        <button
          type="button"
          onClick={go(onQuickAdd)}
          className="btn-primary flex w-full items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t.actions.quickAdd}</span>
        </button>
        <button
          type="button"
          onClick={go(onSearch)}
          className="flex w-full items-center justify-between rounded-xl border border-border-hair bg-canvas px-3 py-2 text-xs text-ink-muted transition-colors hover:text-ink"
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.actions.search}</span>
          </span>
          <kbd dir="ltr" className="font-mono text-[10px] text-ink-faint">
            Ctrl K
          </kbd>
        </button>
      </div>

      <nav
        aria-label={isAr ? 'التنقل الرئيسي' : 'Main navigation'}
        className="amta-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-3"
      >
        {navGroups.map((group, i) => (
          <div
            key={group[0].id}
            className={`space-y-0.5 ${i > 0 ? 'mt-2.5 border-t border-border-hair pt-2.5' : ''}`}
          >
            {group.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={go(() => onNavigate(item.id))}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-sage-soft text-sage'
                      : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-2.5 border-t border-border-hair p-3">
        <PWAInstallButton lang={lang} />
        <button
          type="button"
          onClick={go(() => onNavigate('profile'))}
          aria-current={view === 'profile' ? 'page' : undefined}
          className={`flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-start transition-colors ${
            view === 'profile' ? 'bg-sage-soft' : 'hover:bg-surface-subtle'
          }`}
        >
          <Avatar profile={profile} size={32} />
          <span className="min-w-0 flex-1">
            <span dir="auto" className="block truncate text-start text-sm font-medium text-ink">
              {profile.name || t.nav.profile}
            </span>
            {profile.email && (
              <span dir="ltr" className="block truncate text-start text-[11px] text-ink-faint rtl:text-right">
                {profile.email}
              </span>
            )}
          </span>
        </button>
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={go(onOpenNotifications)}
            aria-label={t.notifications.title}
            className="flex items-center gap-1.5 rounded-full px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {unreadCount > 0 && <span className="tabular-nums text-sage">{unreadCount}</span>}
          </button>
          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label={isAr ? 'Switch to English' : 'Switch to Arabic'}
            className="flex items-center gap-1 rounded-full px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'EN' : 'AR'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? t.settings.light : t.settings.dark}
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </>
  );
};
