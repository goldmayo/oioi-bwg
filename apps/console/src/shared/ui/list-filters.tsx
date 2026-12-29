"use client";

import { type ReactNode, useState } from "react";
import { ChevronDown, ChevronUp, Search } from "lucide-react";

import { useMediaQuery } from "../model/useMediaQuery";

import { Button } from "./button";
import { Input } from "./input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

interface ListFilter {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
}

export function ListFilters({
  search,
  onSearch,
  label,
  placeholder,
  filters = [],
  mobile,
}: {
  search: string;
  onSearch: (value: string) => void;
  label: string;
  placeholder: string;
  filters?: readonly ListFilter[];
  mobile?: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const desktop = useMediaQuery("(min-width: 768px)");
  const Icon = collapsed ? ChevronDown : ChevronUp;
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-2 md:gap-3">
      {(!desktop || !collapsed) && (
        <>
          <label className="grid min-w-0 flex-[1.7] gap-1.5 text-[13px] font-medium md:min-w-44">
            <span className="hidden md:block">검색</span>
            <span className="relative">
              <Search
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                aria-hidden
              />
              <Input
                className="border-border bg-control-surface h-11 pl-9 font-normal md:h-10"
                aria-label={label}
                placeholder={placeholder}
                value={search}
                onChange={(e) => onSearch(e.target.value)}
              />
            </span>
          </label>
          {desktop &&
            filters.map((filter) => (
              <div
                className="grid min-w-32 flex-1 gap-1.5 text-[13px] font-medium"
                key={filter.label}
              >
                <span>{filter.label}</span>
                <Select value={filter.value} onValueChange={filter.onChange}>
                  <SelectTrigger
                    aria-label={filter.label}
                    className="border-border bg-control-surface w-full font-normal data-[size=default]:h-10"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {filter.options.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
        </>
      )}
      {filters.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          className="text-muted-foreground ml-auto hidden h-10 px-2 md:inline-flex"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          <Icon aria-hidden />
          {collapsed ? "필터 펼치기" : "접기"}
        </Button>
      )}
      {mobile}
    </div>
  );
}
