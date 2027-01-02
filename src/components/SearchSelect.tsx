import { Check, ChevronDown, Search, X } from 'lucide-react';
import React, {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

export interface SearchSelectOption {
  value: string;
  label: string;
  keywords?: string;
  disabled?: boolean;
}

export interface SearchSelectChangeEvent {
  target: { value: string };
  currentTarget: { value: string };
}

export interface SearchSelectProps {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: SearchSelectChangeEvent) => void;
  onValueChange?: (value: string) => void;
  options?: ReadonlyArray<SearchSelectOption | string>;
  children?: React.ReactNode;
  className?: string;
  id?: string;
  name?: string;
  disabled?: boolean;
  title?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  'aria-label'?: string;
  'data-grid-row'?: number | string;
  'data-grid-col'?: number | string;
  onKeyDown?: React.KeyboardEventHandler<HTMLButtonElement>;
  /** Jika true, opsi aktif dikosongkan kembali ke "" sesudah memilih (untuk dropdown aksi massal). */
  resetAfterSelect?: boolean;
  /** Jika true, izinkan mengetik nilai bebas yang belum ada di daftar opsi. */
  allowCustom?: boolean;
}

function extractOptionsFromChildren(children: React.ReactNode): SearchSelectOption[] {
  const result: SearchSelectOption[] = [];
  function walk(node: React.ReactNode) {
    Children.forEach(node, (child) => {
      if (!isValidElement(child)) return;
      const props = child.props as Record<string, unknown>;
      if (child.type === 'option') {
        const label = Children.toArray(props.children as React.ReactNode)
          .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : ''))
          .join('')
          .trim();
        const rawVal = props.value;
        const val =
          rawVal === undefined || rawVal === null
            ? label
            : String(rawVal);
        result.push({
          value: val,
          label: label || val,
          disabled: Boolean(props.disabled),
        });
      } else if (child.type === 'optgroup' || child.type === React.Fragment) {
        walk(props.children as React.ReactNode);
      }
    });
  }
  walk(children);
  return result;
}

/**
 * Dropdown universal dengan kolom ketik pencarian bawaan.
 * Dirancang sebagai pengganti langsung <select> di seluruh aplikasi, menggunakan Portal
 * agar tidak pernah terpotong di dalam tabel / kartu dengan overflow-hidden.
 */
export function SearchSelect({
  value,
  defaultValue,
  onChange,
  onValueChange,
  options: optionsProp,
  children,
  className = '',
  id,
  disabled = false,
  title,
  placeholder = 'Pilih...',
  searchPlaceholder = 'Ketik untuk mencari...',
  'aria-label': ariaLabel,
  'data-grid-row': dataGridRow,
  'data-grid-col': dataGridCol,
  onKeyDown,
  resetAfterSelect = false,
  allowCustom = false,
}: SearchSelectProps) {
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(
    defaultValue !== undefined ? String(defaultValue) : '',
  );
  const currentValue = isControlled ? String(value ?? '') : internalValue;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const options = useMemo<SearchSelectOption[]>(() => {
    if (optionsProp) {
      return optionsProp.map((o) =>
        typeof o === 'string' ? { value: o, label: o } : o,
      );
    }
    return extractOptionsFromChildren(children);
  }, [optionsProp, children]);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === currentValue),
    [options, currentValue],
  );

  const displayLabel = selectedOption
    ? selectedOption.label
    : currentValue
      ? currentValue
      : options[0]?.value === ''
        ? options[0].label
        : placeholder;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.keywords ? o.keywords.toLowerCase().includes(q) : false),
    );
  }, [options, query]);

  const exactMatch = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return options.some(
      (o) => o.label.toLowerCase() === q || o.value.toLowerCase() === q,
    );
  }, [options, query]);

  const computeMenuStyle = useCallback((): React.CSSProperties | null => {
    const el = triggerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const spaceBelow = viewportH - rect.bottom;
    const spaceAbove = rect.top;
    const desiredMaxH = 260;
    const openUp = spaceBelow < 210 && spaceAbove > spaceBelow;
    const minWidth = Math.max(rect.width, 190);
    const width = Math.min(minWidth, viewportW - 16);
    const left = Math.max(8, Math.min(rect.left, viewportW - width - 8));

    return {
      position: 'fixed',
      left,
      width,
      zIndex: 9999,
      maxHeight: Math.min(desiredMaxH + 54, Math.max(160, openUp ? spaceAbove - 10 : spaceBelow - 10)),
      ...(openUp
        ? { bottom: viewportH - rect.top + 4 }
        : { top: rect.bottom + 4 }),
    };
  }, []);

  const updatePosition = useCallback(() => {
    const next = computeMenuStyle();
    if (next) setMenuStyle(next);
  }, [computeMenuStyle]);

  const openMenuWithQuery = useCallback(
    (initialQuery = '') => {
      const next = computeMenuStyle();
      if (next) setMenuStyle(next);
      setQuery(initialQuery);
      setOpen(true);
    },
    [computeMenuStyle],
  );

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(() => {
      searchRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    function handleScroll(e: Event) {
      // Jangan hitung ulang posisi saat pengguna menggulir daftar opsi di dalam dropdown
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    }
    function handleResize() {
      updatePosition();
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const idx = filtered.findIndex((o) => o.value === currentValue);
    setHighlightIdx(idx >= 0 ? idx : 0);
  }, [open, query, filtered, currentValue]);

  useEffect(() => {
    if (!open) return;
    const listEl = listRef.current;
    if (!listEl) return;
    const activeEl = listEl.querySelector<HTMLElement>(
      `[data-opt-idx="${highlightIdx}"]`,
    );
    if (!activeEl) return;
    // Gulir hanya wadah daftar internal dropdown, jangan pernah menggulir halaman utama
    const top = activeEl.offsetTop;
    const bottom = top + activeEl.offsetHeight;
    if (top < listEl.scrollTop) {
      listEl.scrollTop = top;
    } else if (bottom > listEl.scrollTop + listEl.clientHeight) {
      listEl.scrollTop = bottom - listEl.clientHeight;
    }
  }, [open, highlightIdx]);

  function commitValue(nextVal: string) {
    if (!isControlled) {
      setInternalValue(resetAfterSelect ? '' : nextVal);
    }
    const synthetic = {
      target: { value: nextVal },
      currentTarget: { value: nextVal },
    };
    onChange?.(synthetic);
    onValueChange?.(nextVal);
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus({ preventScroll: true });
  }

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (onKeyDown && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        // Biarkan navigasi grid tabel bila tidak sedang membuka dropdown
        onKeyDown(e);
        if (e.defaultPrevented) return;
      }
      e.preventDefault();
      openMenuWithQuery('');
      return;
    }
    if (onKeyDown) {
      onKeyDown(e);
      if (e.defaultPrevented) return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      openMenuWithQuery('');
      return;
    }
    // Langsung ketik huruf saat fokus pada dropdown untuk membuka & memfilter!
    if (
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      openMenuWithQuery(e.key);
    }
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[highlightIdx];
      if (target && !target.disabled) {
        commitValue(target.value);
      } else if (allowCustom && query.trim()) {
        commitValue(query.trim());
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-grid-row={dataGridRow}
        data-grid-col={dataGridCol}
        onClick={() => {
          if (disabled) return;
          if (open) setOpen(false);
          else openMenuWithQuery('');
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`flex items-center justify-between gap-1.5 text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
          !className.includes('bg-') ? 'bg-white' : ''
        } ${className}`}
      >
        <span
          className={`truncate flex-1 min-w-0 ${
            !selectedOption && !currentValue && options[0]?.value === ''
              ? 'text-slate-500'
              : ''
          }`}
        >
          {displayLabel}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180 text-[#0f4c5c]' : ''
          }`}
        />
      </button>

      {open &&
        menuStyle &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            style={menuStyle}
            className="bg-white border border-slate-200 rounded-lg shadow-xl flex flex-col overflow-hidden"
          >
            <div className="p-1.5 border-b border-slate-100 bg-slate-50 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={searchPlaceholder}
                  className="w-full pl-7 pr-7 py-1.5 text-xs bg-white text-slate-900 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Hapus pencarian"
                    onClick={() => {
                      setQuery('');
                      searchRef.current?.focus();
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <ul
              ref={listRef}
              role="listbox"
              className="overflow-y-auto divide-y divide-slate-50 flex-1 min-h-0"
            >
              {filtered.map((opt, idx) => {
                const isSelected = opt.value === currentValue;
                const isHighlighted = idx === highlightIdx;
                return (
                  <li key={`${opt.value}__${idx}`}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      data-opt-idx={idx}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onClick={() => {
                        if (!opt.disabled) commitValue(opt.value);
                      }}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors disabled:opacity-40 ${
                        isSelected
                          ? 'bg-[#eef5f7] text-[#0f4c5c] font-semibold'
                          : isHighlighted
                            ? 'bg-slate-100 text-slate-900'
                            : 'text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#0f4c5c] shrink-0" />}
                    </button>
                  </li>
                );
              })}

              {allowCustom && query.trim() && !exactMatch && (
                <li>
                  <button
                    type="button"
                    onClick={() => commitValue(query.trim())}
                    className="w-full px-3 py-2 text-left text-xs bg-[#eef5f7]/70 text-[#0f4c5c] font-medium hover:bg-[#eef5f7]"
                  >
                    Gunakan “{query.trim()}”
                  </button>
                </li>
              )}

              {filtered.length === 0 && !(allowCustom && query.trim()) && (
                <li className="px-3 py-4 text-center text-xs text-slate-500">
                  Tidak ada opsi yang cocok.
                </li>
              )}
            </ul>
          </div>,
          document.body,
        )}
    </>
  );
}
