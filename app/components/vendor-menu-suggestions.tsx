"use client";

import { getMenuSuggestions } from "@/lib/menu-suggestions";

export default function VendorMenuSuggestions({
  category,
  onApply
}: {
  category: string;
  onApply: (suggestion: { name: string; description: string }) => void;
}) {
  return (
    <aside className="vendor-menu-suggestions" aria-label="Menu item suggestions">
      <div>
        <span className="vendor-menu-sparkle" aria-hidden="true">✦</span>
        <span><strong>Need an idea?</strong><small>Quick {category.toLowerCase()} starters · tap to use</small></span>
      </div>
      <ul>
        {getMenuSuggestions(category).map((suggestion) => (
          <li key={suggestion.name}>
            <button type="button" onClick={() => onApply(suggestion)}>{suggestion.name}<span aria-hidden="true">↗</span></button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
