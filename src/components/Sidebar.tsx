import React, { useEffect, useRef } from 'react';
import {
  Bell,
  Globe,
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
import type { AppView, Language } from '../types';
import { translations } from '../lib/i18n';
import { AmtaLogo } from './AmtaLogo';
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
  isDark: boolean;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapsed: () => void;
  onCloseMobile: () => void;
  onNavigate: (view: AppView) => void;
  onQuickAdd: () => void;
  onSearch: () => void;
  onOpenNotifications: () => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
}

export const Sidebar: React.FC<SidebarProps> = (props) => {
  const { lang, collapsed, mobileOpen, onCloseMobile } = props;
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
        className={`hidden transition-[width] duration-200 ease-out md:sticky md:top-0 md:flex md:h-screen md:shrink-0 md:flex-col md:border-e md:border-border-hair md:bg-surface ${
          collapsed ? 'md:w-[68px]' : 'md:w-60'
        }`}
      >
        {collapsed ? <SidebarRail {...props} /> : <SidebarPanel {...props} />}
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
  isDark,
  onToggleCollapsed,
  onNavigate,
  onQuickAdd,
  onSearch,
  onOpenNotifications,
  onToggleLanguage,
  onToggleTheme,
}) => {
  const isAr = lang === 'ar';
  const t = translations[lang];

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-1 py-3">
      <RailButton
        label={isAr ? 'توسيع القائمة' : 'Expand sidebar'}
        icon={isAr ? PanelRightOpen : PanelLeftOpen}
        onClick={onToggleCollapsed}
        expanded={false}
      />
      <button
        type="button"
        onClick={onQuickAdd}
        title={t.actions.quickAdd}
        aria-label={t.actions.quickAdd}
        className="my-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sage text-white transition-opacity hover:opacity-90 dark:text-[#0D151B]"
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
    <Icon className="h-4 w-4" aria-hidden="true" />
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
}) => {
  const isAr = lang === 'ar';
  const t = translations[lang];
  const CollapseIcon = isAr ? PanelRightClose : PanelLeftClose;

  // In the drawer every destination also closes it, otherwise the result stays hidden behind it.
  const go = (action: () => void) => () => {
    action();
    if (isDrawer) onCloseMobile();
  };

  return (
    <>
      <div className="flex h-16 shrink-0 items-center gap-2.5 ps-5 pe-3">
        <AmtaLogo size={28} />
        <span className="flex-1 text-lg font-semibold tracking-tight text-ink whitespace-nowrap">
          {t.brand}
        </span>
        <button
          type="button"
          onClick={isDrawer ? onCloseMobile : onToggleCollapsed}
          aria-label={isDrawer ? t.actions.close : isAr ? 'طي القائمة' : 'Collapse sidebar'}
          title={isDrawer ? t.actions.close : isAr ? 'طي القائمة (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
          aria-expanded={isDrawer ? undefined : true}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
        >
          {isDrawer ? <X className="h-4 w-4" /> : <CollapseIcon className="h-4 w-4" />}
        </button>
      </div>

      <div className="shrink-0 space-y-2 px-4 pt-1 pb-3">
        <button
          type="button"
          onClick={go(onQuickAdd)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-sage px-3.5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 dark:text-[#0D151B] whitespace-nowrap"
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
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={go(onOpenNotifications)}
            aria-label={t.notifications.title}
            className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {unreadCount > 0 && <span className="tabular-nums text-sage">{unreadCount}</span>}
          </button>
          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label={isAr ? 'Switch to English' : 'Switch to Arabic'}
            className="flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'EN' : 'AR'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? t.settings.light : t.settings.dark}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </>
  );
};
