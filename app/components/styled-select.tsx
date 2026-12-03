"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

export type StyledSelectOption = {
  value: string;
  label: string;
  badge?: string;
};

type StyledSelectProps = {
  id?: string;
  ariaLabel: string;
  value: string;
  options: readonly StyledSelectOption[];
  onChange: (value: string) => void;
  searchable?: boolean;
  searchPlaceholder?: string;
};

export default function StyledSelect({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  searchable = false,
  searchPlaceholder = "Search options",
}: StyledSelectProps) {
  const generatedId = useId();
  const listId = `styled-select-list-${generatedId}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const selectedOption = options.find((option) => option.value === value);
  const filteredOptions = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (!normalizedQuery) return options;
    return options.filter((option) =>
      `${option.badge ?? ""} ${option.label}`.toLocaleLowerCase().includes(normalizedQuery)
    );
  }, [options, query]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setIsOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen]);

  function openMenu() {
    const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
    setQuery("");
    setActiveIndex(selectedIndex);
    setIsOpen(true);
    requestAnimationFrame(() => {
      if (searchable) {
        searchRef.current?.focus();
      } else {
        optionRefs.current[selectedIndex]?.focus();
      }
    });
  }

  function closeMenu(restoreFocus = false) {
    setIsOpen(false);
    setQuery("");
    if (restoreFocus) triggerRef.current?.focus();
  }

  function focusOption(index: number) {
    if (filteredOptions.length === 0) return;
    const nextIndex = (index + filteredOptions.length) % filteredOptions.length;
    setActiveIndex(nextIndex);
    optionRefs.current[nextIndex]?.focus();
  }

  function handleOptionKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusOption(index + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusOption(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusOption(filteredOptions.length - 1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
    } else if (event.key === "Tab") {
      closeMenu();
    }
  }

  return (
    <div className={`styled-select${isOpen ? " is-open" : ""}`} ref={rootRef}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className="styled-select-trigger"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => (isOpen ? closeMenu() : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openMenu();
          }
        }}
      >
        <span className="styled-select-value">
          {selectedOption?.badge && <span className="styled-select-badge">{selectedOption.badge}</span>}
          <span>{selectedOption?.label ?? value}</span>
        </span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>

      {isOpen && (
        <div className="styled-select-menu" id={listId}>
          <div className="styled-select-heading">
            <strong>{`Choose ${ariaLabel.toLocaleLowerCase()}`}</strong>
            <span>{filteredOptions.length} {filteredOptions.length === 1 ? "option" : "options"}</span>
          </div>
          {searchable && (
            <label className="styled-select-search">
              <Search size={15} aria-hidden="true" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown" && filteredOptions.length > 0) {
                    event.preventDefault();
                    focusOption(0);
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    closeMenu(true);
                  }
                }}
              />
            </label>
          )}
          <div className="styled-select-options" role="listbox" aria-label={ariaLabel}>
            {filteredOptions.length > 0 ? filteredOptions.map((option, index) => {
              const isSelected = option.value === value;
              return (
                <button
                  key={option.value}
                  ref={(element) => { optionRefs.current[index] = element; }}
                  type="button"
                  className={`styled-select-option${isSelected ? " is-selected" : ""}`}
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={activeIndex === index ? 0 : -1}
                  onFocus={() => setActiveIndex(index)}
                  onKeyDown={(event) => handleOptionKeyDown(event, index)}
                  onClick={() => {
                    onChange(option.value);
                    closeMenu(true);
                  }}
                >
                  {option.badge && <span className="styled-select-badge">{option.badge}</span>}
                  <span className="styled-select-option-label">{option.label}</span>
                  {isSelected && <Check size={16} aria-hidden="true" />}
                </button>
              );
            }) : (
              <p className="styled-select-empty">No matching options.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
