import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { CustomTaxonomyOptions, Language, ScheduleItem } from '../types';
import { translations } from '../lib/i18n';
import { LIST_CONFIG, buildFacetRows, getFacetDot, isNameTaken } from '../lib/facets';
import type { FacetRow, ListView } from '../lib/facets';
import { buildPath } from '../lib/routes';
import { getOverdueItems } from '../lib/schedule';

import { ShowMore, usePaged } from './ShowMore';
type SortColumn = 'label' | 'open' | 'overdue' | 'total';
interface SortState {
  column: SortColumn;
  descending: boolean;
}

interface FacetListViewProps {
  listView: ListView;
  lang: Language;
  timezone: string;
  items: ScheduleItem[];
  customOptions: CustomTaxonomyOptions;
  onOpen: (value: string) => void;
  onAdd: (value: string) => void;
  onRename: (from: string, to: string) => void;
  onRemove: (value: string) => void;
  onNotify: (message: string) => void;
}

export const FacetListView: React.FC<FacetListViewProps> = ({
  listView,
  lang,
  timezone,
  items,
  customOptions,
  onOpen,
  onAdd,
  onRename,
  onRemove,
  onNotify,
}) => {
  const isAr = lang === 'ar';
  const t = translations[lang];
  const { facet, customField } = LIST_CONFIG[listView];
  const isPeople = customField === null;

  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  // Built-in lists keep their natural order until a column is picked.
  const [sort, setSort] = useState<SortState | null>(
    isPeople ? { column: 'open', descending: true } : null
  );

  const rows = useMemo(() => {
    const overdueIds = new Set(getOverdueItems(items, timezone).map((i) => i.id));
    return buildFacetRows(listView, items, customOptions, overdueIds, lang);
  }, [listView, items, customOptions, timezone, lang]);

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matching = q ? rows.filter((r) => r.label.toLowerCase().includes(q)) : rows;
    if (!sort) return matching;
    const direction = sort.descending ? -1 : 1;
    return [...matching].sort((a, b) => {
      const byName = a.label.localeCompare(b.label, lang);
      if (sort.column === 'label') return byName * direction;
      return (a[sort.column] - b[sort.column]) * direction || byName;
    });
  }, [rows, query, sort, lang]);

  const paged = usePaged(visibleRows, JSON.stringify([listView, query, sort]));

  const toggleSort = (column: SortColumn) =>
    setSort((prev) =>
      prev?.column === column
        ? { column, descending: !prev.descending }
        : { column, descending: column !== 'label' }
    );

  const validate = (name: string, renamingFrom?: string): string | null =>
    isNameTaken(facet, rows.map((r) => r.value), name, renamingFrom)
      ? isAr
        ? 'هذا الاسم موجود بالفعل.'
        : 'This name already exists.'
      : null;

  const requestRemove = (row: FacetRow) => {
    if (row.total > 0) {
      onNotify(
        isAr
          ? `"${row.label}" مستخدم في ${row.total} من العناصر. غيّرها أولاً أو أعد تسميته.`
          : `"${row.label}" is used by ${row.total} item${row.total === 1 ? '' : 's'}. Change those first, or rename it.`
      );
      return;
    }
    onRemove(row.value);
  };

  const columns: Array<{ key: SortColumn; label: string; className: string }> = [
    { key: 'label', label: isAr ? 'الاسم' : 'Name', className: 'text-start' },
    { key: 'open', label: isAr ? 'مفتوحة' : 'Open', className: 'w-16 text-end sm:w-28' },
    { key: 'overdue', label: isAr ? 'متأخرة' : 'Overdue', className: 'w-20 text-end sm:w-28' },
    {
      key: 'total',
      label: isAr ? 'الإجمالي' : 'Total',
      className: 'hidden w-28 text-end sm:table-cell',
    },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{t.nav[listView]}</h1>
        {!isPeople && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="btn-primary flex items-center gap-1.5 px-4 py-2 text-sm font-medium whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{isAr ? 'إضافة' : 'Add'}</span>
          </button>
        )}
      </div>

      <label className="flex max-w-xs items-center gap-2 rounded-xl border border-border-hair bg-surface px-3 py-2 focus-within:border-sage">
        <Search className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.actions.search}
          aria-label={`${t.actions.search}: ${t.nav[listView]}`}
          className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
        />
      </label>

      <div className="overflow-hidden rounded-2xl border border-border-hair bg-surface">
        {adding && (
          <div className="border-b border-border-hair px-4 py-3 sm:px-5">
            <NameForm
              lang={lang}
              initial=""
              label={isAr ? 'الاسم الجديد' : 'New name'}
              validate={(name) => validate(name)}
              onSubmit={(name) => {
                onAdd(name);
                setQuery('');
                setAdding(false);
              }}
              onCancel={() => setAdding(false)}
            />
          </div>
        )}

        {visibleRows.length === 0 ? (
          <p className="px-6 py-14 text-center text-sm text-ink-muted">
            {query.trim()
              ? isAr
                ? 'لا توجد نتائج مطابقة.'
                : 'No matches.'
              : isAr
                ? 'يظهر الأشخاص هنا عند إضافتهم إلى موعد أو مهمة.'
                : 'People appear here once you add them to an item.'}
          </p>
        ) : (
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className="border-b border-border-hair text-xs text-ink-muted">
                {columns.map((col) => {
                  const active = sort?.column === col.key;
                  const SortIcon = sort?.descending ? ArrowDown : ArrowUp;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}
                      className={`px-3 py-2.5 font-medium first:ps-4 sm:first:ps-5 ${col.className}`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={`inline-flex items-center gap-1 transition-colors hover:text-ink ${active ? 'text-ink' : ''}`}
                      >
                        {col.label}
                        {active && <SortIcon className="h-3 w-3" aria-hidden="true" />}
                      </button>
                    </th>
                  );
                })}
                <th scope="col" className="w-20 sm:w-24">
                  <span className="sr-only">{isAr ? 'إجراءات' : 'Actions'}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hair">
              {paged.visible.map((row) => {
                const dot = getFacetDot(facet, row.value);
                if (renaming === row.value) {
                  return (
                    <tr key={row.value}>
                      <td colSpan={columns.length + 1} className="px-4 py-2.5 sm:px-5">
                        <NameForm
                          lang={lang}
                          initial={row.label}
                          label={isAr ? `إعادة تسمية "${row.label}"` : `Rename "${row.label}"`}
                          validate={(name) => validate(name, row.value)}
                          onSubmit={(name) => {
                            if (name !== row.value) onRename(row.value, name);
                            setRenaming(null);
                          }}
                          onCancel={() => setRenaming(null)}
                        />
                      </td>
                    </tr>
                  );
                }
                return (
                  <tr
                    key={row.value}
                    onClick={() => onOpen(row.value)}
                    className="cursor-pointer transition-colors hover:bg-surface-subtle/50"
                  >
                    <td className="py-3 ps-4 pe-3 sm:ps-5">
                      <a
                        href={buildPath(listView, row.value)}
                        onClick={(e) => {
                          e.stopPropagation();
                          // Let the browser handle "open in new tab" clicks.
                          if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                          e.preventDefault();
                          onOpen(row.value);
                        }}
                        className="flex items-center gap-2.5 font-medium text-ink"
                      >
                        {dot && (
                          <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
                        )}
                        <span className="truncate">{row.label}</span>
                      </a>
                    </td>
                    <CountCell value={row.open} />
                    <CountCell value={row.overdue} color="font-medium text-coral" />
                    <CountCell value={row.total} className="hidden sm:table-cell" />
                    <td className="pe-2 sm:pe-3">
                      {!row.isBuiltin && (
                        <div className="flex justify-end gap-0.5">
                          <RowAction
                            label={isAr ? `إعادة تسمية "${row.label}"` : `Rename "${row.label}"`}
                            onClick={() => setRenaming(row.value)}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </RowAction>
                          {!isPeople && (
                            <RowAction
                              label={isAr ? `حذف "${row.label}"` : `Delete "${row.label}"`}
                              onClick={() => requestRemove(row)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </RowAction>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <ShowMore auto lang={lang} remaining={paged.remaining} onShowMore={paged.showMore} />
    </div>
  );
};

const CountCell: React.FC<{ value: number; color?: string; className?: string }> = ({
  value,
  color = 'text-ink',
  className = '',
}) => (
  <td className={`px-3 py-3 text-end tabular-nums ${value === 0 ? 'text-ink-faint' : color} ${className}`}>
    {value}
  </td>
);

const RowAction: React.FC<{ label: string; onClick: () => void; children: React.ReactNode }> = ({
  label,
  onClick,
  children,
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    className="flex h-8 w-8 items-center justify-center rounded-full text-ink-faint transition-colors hover:bg-surface-subtle hover:text-ink"
  >
    {children}
  </button>
);

const NameForm: React.FC<{
  lang: Language;
  initial: string;
  label: string;
  validate: (name: string) => string | null;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}> = ({ lang, initial, label, validate, onSubmit, onCancel }) => {
  const t = translations[lang];
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const clean = name.trim();
        if (!clean) return;
        const problem = validate(clean);
        if (problem) setError(problem);
        else onSubmit(clean);
      }}
    >
      <div className="flex items-center gap-2">
        <input
          autoFocus
          value={name}
          maxLength={48}
          aria-label={label}
          aria-invalid={error !== null}
          placeholder={label}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onCancel();
          }}
          className="min-w-0 max-w-sm flex-1 rounded-lg border border-border-hair bg-canvas px-3 py-1.5 text-sm text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none"
        />
        <button
          type="submit"
          aria-label={t.actions.save}
          disabled={!name.trim()}
          className="btn-primary flex h-8 w-8 items-center justify-center"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t.actions.cancel}
          onClick={onCancel}
          className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-coral">
          {error}
        </p>
      )}
    </form>
  );
};
