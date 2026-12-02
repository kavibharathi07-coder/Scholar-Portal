import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { logoutUser } from "../services/authService";
import { mentorApi } from "../services/mentorApi";

// =============================================================================
// Date & ISO Week Utilities (Timezone-safe local calendar arithmetic)
// =============================================================================

function parseIsoDate(dateStr) {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function formatIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysToIsoDate(dateStr, deltaDays) {
  const d = parseIsoDate(dateStr);
  if (!d) return dateStr;
  d.setDate(d.getDate() + deltaDays);
  return formatIsoDate(d);
}

function getMondayOfDate(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Sun ... 6 = Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function formatShortDate(dateStr) {
  const d = parseIsoDate(dateStr);
  if (!d) return dateStr || "—";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDayMonth(dateStr) {
  const d = parseIsoDate(dateStr);
  if (!d) return dateStr || "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatDateTime(isoTs) {
  if (!isoTs) return "—";
  const d = new Date(isoTs);
  if (Number.isNaN(d.getTime())) return isoTs;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getIsoWeekInfo(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayNum = d.getDay() || 7;
  d.setDate(d.getDate() + 4 - dayNum);
  const isoYear = d.getFullYear();
  const yearStart = new Date(isoYear, 0, 1);
  const isoWeek = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return { year: isoYear, week: isoWeek };
}

function getMondayOfIsoWeek(year, week) {
  const jan4 = new Date(year, 0, 4);
  const jan4Monday = getMondayOfDate(jan4);
  jan4Monday.setDate(jan4Monday.getDate() + (week - 1) * 7);
  return jan4Monday;
}

function getIsoWeeksInYear(year) {
  return getIsoWeekInfo(new Date(year, 11, 28)).week;
}

function stepIsoWeek(year, week, deltaWeeks) {
  const monday = getMondayOfIsoWeek(year, week);
  monday.setDate(monday.getDate() + deltaWeeks * 7);
  return getIsoWeekInfo(monday);
}

// =============================================================================
// Minimal Monochrome SVG Icons (Zero external dependency)
// =============================================================================

const Icon = {
  Logo: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M8 12h8M8 8h5M8 16h6" strokeLinecap="round" />
    </svg>
  ),
  Calendar: ({ size = 16 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  ),
  Bell: ({ size = 17 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  ),
  Search: ({ size = 15 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  ),
  Refresh: ({ size = 15 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </svg>
  ),
  ChevronLeft: ({ size = 16 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  ),
  ChevronRight: ({ size = 16 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  ),
  FileText: ({ size = 15 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  ),
  Download: ({ size = 15 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  ),
  Check: ({ size = 14 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
  X: ({ size = 16 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  ),
  UserPlus: ({ size = 15 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="8.5" cy="7" r="4" />
      <line x1="20" y1="8" x2="20" y2="14" />
      <line x1="23" y1="11" x2="17" y2="11" />
    </svg>
  ),
  Transfer: ({ size = 14 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="17 1 21 5 17 9" />
      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
      <polyline points="7 23 3 19 7 15" />
      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    </svg>
  ),
  Trash: ({ size = 14 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  ),
  Eye: ({ size = 14 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  Clock: ({ size = 14 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  ),
  ExternalLink: ({ size = 14 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </svg>
  ),
};

// =============================================================================
// Status Badge Helpers
// =============================================================================

function StatusBadge({ status }) {
  const normalized = (status || "").toUpperCase();

  if (normalized === "APPROVED") {
    return (
      <span className="mp-badge mp-badge-approved">
        <Icon.Check size={11} />
        APPROVED
      </span>
    );
  }

  if (normalized === "SUBMITTED") {
    return (
      <span className="mp-badge mp-badge-submitted">
        <span className="mp-dot" />
        AWAITING REVIEW
      </span>
    );
  }

  if (normalized === "REVISION_REQUIRED") {
    return (
      <span className="mp-badge mp-badge-revision">
        REVISION REQUIRED
      </span>
    );
  }

  if (normalized === "MISSED" || normalized === "MISSING") {
    return <span className="mp-badge mp-badge-missed">MISSED</span>;
  }

  return <span className="mp-badge mp-badge-muted">{status || "UNKNOWN"}</span>;
}

// =============================================================================
// Scoped Black & White Architectural CSS
// =============================================================================

const SCOPED_STYLES = `
  .mp-root {
    --mp-bg: #f6f6f6;
    --mp-surface: #ffffff;
    --mp-surface-alt: #fafafa;
    --mp-ink: #0a0a0a;
    --mp-ink-2: #404040;
    --mp-ink-3: #737373;
    --mp-border: #e5e5e5;
    --mp-border-strong: #d4d4d4;
    --mp-radius: 10px;
    --mp-radius-sm: 6px;
    --mp-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
    --mp-shadow-lg: 0 20px 50px rgba(0, 0, 0, 0.16);
    min-height: 100vh;
    background: var(--mp-bg);
    color: var(--mp-ink);
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
    box-sizing: border-box;
  }
  .mp-root *, .mp-root *::before, .mp-root *::after {
    box-sizing: border-box;
  }
  .mp-tabular {
    font-variant-numeric: tabular-nums;
  }

  /* Topbar */
  .mp-topbar {
    position: sticky;
    top: 0;
    z-index: 30;
    background: rgba(255, 255, 255, 0.92);
    backdrop-filter: blur(10px);
    border-bottom: 1px solid var(--mp-border);
  }
  .mp-topbar-inner {
    max-width: 1320px;
    margin: 0 auto;
    padding: 0 24px;
    height: 64px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .mp-brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .mp-brand-mark {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    background: var(--mp-ink);
    color: #fff;
    display: grid;
    place-items: center;
  }
  .mp-brand-title {
    font-size: 14px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .mp-brand-sub {
    font-size: 11px;
    color: var(--mp-ink-3);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .mp-nav-tabs {
    display: flex;
    align-items: center;
    gap: 4px;
    background: var(--mp-bg);
    padding: 4px;
    border-radius: 8px;
    border: 1px solid var(--mp-border);
  }
  .mp-nav-tab {
    border: none;
    background: transparent;
    color: var(--mp-ink-3);
    font-size: 13px;
    font-weight: 500;
    padding: 6px 14px;
    border-radius: 6px;
    cursor: pointer;
    transition: all 140ms ease;
  }
  .mp-nav-tab:hover {
    color: var(--mp-ink);
  }
  .mp-nav-tab.is-active {
    background: var(--mp-surface);
    color: var(--mp-ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  }

  .mp-topbar-right {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .mp-mentor-chip {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 4px 10px 4px 5px;
    border-radius: 999px;
    border: 1px solid var(--mp-border);
    background: var(--mp-surface);
  }
  .mp-avatar {
    width: 26px;
    height: 26px;
    border-radius: 999px;
    background: var(--mp-ink);
    color: #fff;
    font-size: 11px;
    font-weight: 600;
    display: grid;
    place-items: center;
  }
  .mp-mentor-name {
    font-size: 12px;
    font-weight: 600;
    line-height: 1.1;
  }
  .mp-mentor-email {
    font-size: 11px;
    color: var(--mp-ink-3);
    line-height: 1.1;
  }

  /* Buttons & Inputs */
  .mp-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border-radius: var(--mp-radius-sm);
    font-size: 13px;
    font-weight: 500;
    padding: 8px 13px;
    cursor: pointer;
    transition: all 140ms ease;
    border: 1px solid transparent;
    background: transparent;
    color: var(--mp-ink);
    white-space: nowrap;
  }
  .mp-btn:disabled {
    opacity: 0.42;
    cursor: not-allowed;
  }
  .mp-btn-primary {
    background: var(--mp-ink);
    color: #fff;
    border-color: var(--mp-ink);
  }
  .mp-btn-primary:hover:not(:disabled) {
    background: #262626;
  }
  .mp-btn-secondary {
    background: var(--mp-surface);
    color: var(--mp-ink);
    border-color: var(--mp-border-strong);
  }
  .mp-btn-secondary:hover:not(:disabled) {
    background: var(--mp-surface-alt);
    border-color: var(--mp-ink);
  }
  .mp-btn-ghost {
    color: var(--mp-ink-2);
    border-color: transparent;
  }
  .mp-btn-ghost:hover:not(:disabled) {
    background: #efefef;
    color: var(--mp-ink);
  }
  .mp-btn-sm {
    padding: 5px 10px;
    font-size: 12px;
  }
  .mp-icon-btn {
    position: relative;
    width: 36px;
    height: 36px;
    border-radius: 8px;
    border: 1px solid var(--mp-border);
    background: var(--mp-surface);
    color: var(--mp-ink);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: all 140ms ease;
  }
  .mp-icon-btn:hover {
    border-color: var(--mp-ink);
    background: var(--mp-surface-alt);
  }
  .mp-notif-count {
    position: absolute;
    top: -5px;
    right: -5px;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--mp-ink);
    color: #fff;
    font-size: 10px;
    font-weight: 700;
    display: grid;
    place-items: center;
    border: 2px solid #fff;
  }

  .mp-input, .mp-select, .mp-textarea {
    width: 100%;
    border: 1px solid var(--mp-border-strong);
    border-radius: var(--mp-radius-sm);
    background: var(--mp-surface);
    color: var(--mp-ink);
    font-family: inherit;
    font-size: 13px;
    padding: 8px 11px;
    outline: none;
    transition: border-color 140ms ease;
  }
  .mp-input:focus, .mp-select:focus, .mp-textarea:focus {
    border-color: var(--mp-ink);
    box-shadow: 0 0 0 2px rgba(10, 10, 10, 0.08);
  }
  .mp-search-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }
  .mp-search-icon {
    position: absolute;
    left: 11px;
    color: var(--mp-ink-3);
    pointer-events: none;
    display: flex;
  }
  .mp-search-wrap .mp-input {
    padding-left: 33px;
  }

  /* Main Container */
  .mp-main {
    max-width: 1320px;
    margin: 0 auto;
    padding: 28px 24px 64px;
  }

  /* Banners & Alerts */
  .mp-alert {
    border: 1px solid var(--mp-ink);
    background: var(--mp-surface);
    border-radius: var(--mp-radius);
    padding: 16px 20px;
    margin-bottom: 20px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .mp-alert-title {
    font-size: 14px;
    font-weight: 600;
    margin-bottom: 2px;
  }
  .mp-alert-desc {
    font-size: 13px;
    color: var(--mp-ink-2);
  }

  /* Section Headers & KPIs */
  .mp-header-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 20px;
  }
  .mp-page-title {
    font-size: 24px;
    font-weight: 700;
    letter-spacing: -0.03em;
    margin: 0 0 4px;
  }
  .mp-page-sub {
    font-size: 13px;
    color: var(--mp-ink-3);
    margin: 0;
  }
  .mp-week-controls {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .mp-week-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 7px 12px;
    border-radius: var(--mp-radius-sm);
    background: var(--mp-surface);
    border: 1px solid var(--mp-border);
    font-size: 13px;
    font-weight: 600;
  }

  .mp-kpi-strip {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 20px;
  }
  .mp-kpi-card {
    background: var(--mp-surface);
    border: 1px solid var(--mp-border);
    border-radius: var(--mp-radius);
    padding: 16px 18px;
    box-shadow: var(--mp-shadow);
  }
  .mp-kpi-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--mp-ink-3);
    margin-bottom: 6px;
  }
  .mp-kpi-value {
    font-size: 26px;
    font-weight: 700;
    letter-spacing: -0.03em;
    line-height: 1.1;
  }
  .mp-kpi-meta {
    font-size: 12px;
    color: var(--mp-ink-3);
    margin-top: 4px;
  }

  /* Weekday Cards Grid */
  .mp-weekdays-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 12px;
    margin-bottom: 24px;
  }
  .mp-day-card {
    text-align: left;
    background: var(--mp-surface);
    border: 1px solid var(--mp-border);
    border-radius: var(--mp-radius);
    padding: 16px;
    cursor: pointer;
    transition: all 150ms ease;
    box-shadow: var(--mp-shadow);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .mp-day-card:hover {
    border-color: var(--mp-ink);
    transform: translateY(-1px);
  }
  .mp-day-card.is-selected {
    background: var(--mp-ink);
    color: #fff;
    border-color: var(--mp-ink);
  }
  .mp-day-card-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
  }
  .mp-day-name {
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .mp-day-date {
    font-size: 12px;
    color: var(--mp-ink-3);
    margin-top: 2px;
  }
  .mp-day-card.is-selected .mp-day-date {
    color: #a3a3a3;
  }
  .mp-day-pct {
    font-size: 12px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--mp-bg);
    color: var(--mp-ink);
  }
  .mp-day-card.is-selected .mp-day-pct {
    background: #262626;
    color: #fff;
  }
  .mp-progress-track {
    width: 100%;
    height: 5px;
    border-radius: 999px;
    background: #ececec;
    overflow: hidden;
  }
  .mp-day-card.is-selected .mp-progress-track {
    background: #2e2e2e;
  }
  .mp-progress-fill {
    height: 100%;
    background: var(--mp-ink);
    border-radius: 999px;
    transition: width 240ms ease;
  }
  .mp-day-card.is-selected .mp-progress-fill {
    background: #fff;
  }
  .mp-day-counts {
    display: flex;
    gap: 8px;
  }
  .mp-day-stat-btn {
    flex: 1;
    border: 1px solid var(--mp-border);
    background: var(--mp-surface-alt);
    color: var(--mp-ink);
    border-radius: 6px;
    padding: 6px 8px;
    font-size: 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    cursor: pointer;
    transition: all 120ms ease;
  }
  .mp-day-stat-btn:hover {
    border-color: var(--mp-ink);
  }
  .mp-day-card.is-selected .mp-day-stat-btn {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.18);
    color: #fff;
  }
  .mp-day-card.is-selected .mp-day-stat-btn.is-active-filter {
    background: #fff;
    color: var(--mp-ink);
    border-color: #fff;
  }

  /* Panels & Tables */
  .mp-panel {
    background: var(--mp-surface);
    border: 1px solid var(--mp-border);
    border-radius: var(--mp-radius);
    box-shadow: var(--mp-shadow);
    overflow: hidden;
  }
  .mp-panel-header {
    padding: 16px 20px;
    border-bottom: 1px solid var(--mp-border);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .mp-panel-title {
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .mp-panel-sub {
    font-size: 12px;
    color: var(--mp-ink-3);
    margin-top: 2px;
  }
  .mp-segmented {
    display: inline-flex;
    background: var(--mp-bg);
    padding: 3px;
    border-radius: 7px;
    border: 1px solid var(--mp-border);
  }
  .mp-seg-btn {
    border: none;
    background: transparent;
    color: var(--mp-ink-3);
    font-size: 12px;
    font-weight: 500;
    padding: 6px 12px;
    border-radius: 5px;
    cursor: pointer;
  }
  .mp-seg-btn.is-active {
    background: var(--mp-ink);
    color: #fff;
    font-weight: 600;
  }

  .mp-table-wrap {
    width: 100%;
    overflow-x: auto;
  }
  .mp-table {
    width: 100%;
    border-collapse: collapse;
    text-align: left;
  }
  .mp-table th {
    padding: 11px 18px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--mp-ink-3);
    background: var(--mp-surface-alt);
    border-bottom: 1px solid var(--mp-border);
    white-space: nowrap;
  }
  .mp-table td {
    padding: 14px 18px;
    font-size: 13px;
    border-bottom: 1px solid var(--mp-border);
    vertical-align: middle;
  }
  .mp-table tr:last-child td {
    border-bottom: none;
  }
  .mp-table tbody tr:hover {
    background: #fafafa;
  }
  .mp-cell-title {
    font-weight: 600;
    color: var(--mp-ink);
  }
  .mp-cell-sub {
    font-size: 12px;
    color: var(--mp-ink-3);
    margin-top: 2px;
  }
  .mp-link-btn {
    background: none;
    border: none;
    padding: 0;
    font: inherit;
    font-weight: 600;
    color: var(--mp-ink);
    cursor: pointer;
    text-align: left;
  }
  .mp-link-btn:hover {
    text-decoration: underline;
  }
  .mp-actions-row {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
  }

  /* Badges */
  .mp-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.03em;
    white-space: nowrap;
  }
  .mp-badge-approved {
    background: var(--mp-ink);
    color: #fff;
  }
  .mp-badge-submitted {
    background: #fff;
    color: var(--mp-ink);
    border: 1.5px solid var(--mp-ink);
  }
  .mp-badge-revision {
    background: #f5f5f5;
    color: var(--mp-ink);
    border: 1px dashed #737373;
  }
  .mp-badge-missed, .mp-badge-muted {
    background: #f4f4f5;
    color: #71717a;
    border: 1px solid #e4e4e7;
  }
  .mp-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--mp-ink);
  }

  /* Empty & Loading states */
  .mp-empty {
    padding: 48px 24px;
    text-align: center;
    color: var(--mp-ink-3);
  }
  .mp-empty-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--mp-ink);
    margin-bottom: 4px;
  }
  .mp-empty-desc {
    font-size: 13px;
    max-width: 420px;
    margin: 0 auto;
  }
  .mp-skeleton {
    height: 16px;
    border-radius: 4px;
    background: linear-gradient(90deg, #efefef 25%, #e4e4e4 50%, #efefef 75%);
    background-size: 200% 100%;
    animation: mp-shimmer 1.3s infinite linear;
  }
  @keyframes mp-shimmer {
    0% { background-position: 200% 0; }
    100% { background-position: -200% 0; }
  }

  /* Notifications Popover */
  .mp-notif-wrapper {
    position: relative;
  }
  .mp-popover {
    position: absolute;
    right: 0;
    top: calc(100% + 8px);
    width: 370px;
    max-width: calc(100vw - 32px);
    background: var(--mp-surface);
    border: 1px solid var(--mp-border-strong);
    border-radius: var(--mp-radius);
    box-shadow: var(--mp-shadow-lg);
    z-index: 60;
    overflow: hidden;
  }
  .mp-popover-head {
    padding: 12px 14px;
    border-bottom: 1px solid var(--mp-border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .mp-popover-list {
    max-height: 360px;
    overflow-y: auto;
  }
  .mp-notif-item {
    padding: 12px 14px;
    border-bottom: 1px solid var(--mp-border);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .mp-notif-item:last-child {
    border-bottom: none;
  }
  .mp-notif-item.is-unread {
    background: #fafafa;
    border-left: 3px solid var(--mp-ink);
  }

  /* Drawers & Modals */
  .mp-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(10, 10, 10, 0.45);
    backdrop-filter: blur(2px);
    z-index: 80;
    display: flex;
    justify-content: flex-end;
  }
  .mp-backdrop-center {
    position: fixed;
    inset: 0;
    background: rgba(10, 10, 10, 0.52);
    backdrop-filter: blur(2px);
    z-index: 90;
    display: grid;
    place-items: center;
    padding: 20px;
  }
  .mp-drawer {
    width: 560px;
    max-width: 100vw;
    height: 100vh;
    background: var(--mp-surface);
    border-left: 1px solid var(--mp-border);
    display: flex;
    flex-direction: column;
    box-shadow: var(--mp-shadow-lg);
  }
  .mp-drawer-wide {
    width: 720px;
  }
  .mp-drawer-head {
    padding: 18px 22px;
    border-bottom: 1px solid var(--mp-border);
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .mp-drawer-body {
    flex: 1;
    overflow-y: auto;
    padding: 20px 22px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .mp-drawer-foot {
    padding: 14px 22px;
    border-top: 1px solid var(--mp-border);
    background: var(--mp-surface-alt);
    display: flex;
    justify-content: flex-end;
    gap: 10px;
  }

  .mp-modal {
    width: 460px;
    max-width: 100%;
    background: var(--mp-surface);
    border: 1px solid var(--mp-border-strong);
    border-radius: var(--mp-radius);
    box-shadow: var(--mp-shadow-lg);
    overflow: hidden;
  }
  .mp-modal-pdf {
    width: 920px;
    max-width: 96vw;
    height: 88vh;
    display: flex;
    flex-direction: column;
  }
  .mp-modal-head {
    padding: 16px 20px;
    border-bottom: 1px solid var(--mp-border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .mp-modal-body {
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .mp-modal-foot {
    padding: 14px 20px;
    border-top: 1px solid var(--mp-border);
    background: var(--mp-surface-alt);
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .mp-box {
    border: 1px solid var(--mp-border);
    border-radius: 8px;
    padding: 14px 16px;
    background: var(--mp-surface-alt);
  }
  .mp-field-label {
    display: block;
    font-size: 12px;
    font-weight: 600;
    margin-bottom: 6px;
    color: var(--mp-ink);
  }
  .mp-decision-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .mp-decision-card {
    border: 1.5px solid var(--mp-border-strong);
    background: var(--mp-surface);
    border-radius: 8px;
    padding: 12px 14px;
    text-align: left;
    cursor: pointer;
    transition: all 140ms ease;
  }
  .mp-decision-card.is-selected {
    border-color: var(--mp-ink);
    background: var(--mp-ink);
    color: #fff;
  }
  .mp-error-text {
    font-size: 12px;
    color: #0a0a0a;
    background: #f4f4f5;
    border-left: 3px solid #0a0a0a;
    padding: 8px 10px;
    border-radius: 4px;
  }

  /* Timeline */
  .mp-timeline {
    display: flex;
    flex-direction: column;
    gap: 12px;
    border-left: 2px solid var(--mp-border);
    margin-left: 8px;
    padding-left: 18px;
  }
  .mp-timeline-item {
    position: relative;
    background: var(--mp-surface);
    border: 1px solid var(--mp-border);
    border-radius: 8px;
    padding: 12px 14px;
  }
  .mp-timeline-item::before {
    content: "";
    position: absolute;
    left: -24px;
    top: 16px;
    width: 10px;
    height: 10px;
    border-radius: 999px;
    background: var(--mp-surface);
    border: 2px solid var(--mp-ink);
  }
  .mp-timeline-item.is-active::before {
    background: var(--mp-ink);
  }

  /* Toast */
  .mp-toast-stack {
    position: fixed;
    bottom: 20px;
    right: 20px;
    z-index: 120;
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 360px;
  }
  .mp-toast {
    background: var(--mp-ink);
    color: #fff;
    padding: 11px 14px;
    border-radius: 8px;
    font-size: 13px;
    box-shadow: var(--mp-shadow-lg);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .mp-toast.is-error {
    background: #fff;
    color: var(--mp-ink);
    border: 1.5px solid var(--mp-ink);
  }

  .mp-pagination {
    padding: 12px 18px;
    border-top: 1px solid var(--mp-border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    color: var(--mp-ink-3);
  }

  @media (max-width: 900px) {
    .mp-kpi-strip {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .mp-mentor-chip {
      display: none;
    }
  }
  @media (max-width: 600px) {
    .mp-topbar-inner {
      padding: 0 14px;
    }
    .mp-main {
      padding: 18px 14px 48px;
    }
    .mp-kpi-strip {
      grid-template-columns: 1fr;
    }
    .mp-decision-grid {
      grid-template-columns: 1fr;
    }
  }
`;

// =============================================================================
// Main Component
// =============================================================================

export function MentorDashboard() {
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  // Navigation & Global State
  const [activeTab, setActiveTab] = useState("overview"); // overview | students | history | profile
  const currentIsoWeek = useMemo(() => getIsoWeekInfo(new Date()), []);
  const [historyWeek, setHistoryWeek] = useState(currentIsoWeek);
  const historyWeekInvalid = historyWeek.year > currentIsoWeek.year || (historyWeek.year === currentIsoWeek.year && historyWeek.week > currentIsoWeek.week) || historyWeek.week > getIsoWeeksInYear(historyWeek.year);
  const [historySearch, setHistorySearch] = useState("");
  const [authError, setAuthError] = useState(null);
  const [toasts, setToasts] = useState([]);

  // Current week Monday (computed locally so future weeks are prevented)
  const currentMondayStr = useMemo(() => formatIsoDate(getMondayOfDate(new Date())), []);
  const [weekStart, setWeekStart] = useState(""); // empty = API default current week

  // Dashboard Weekday Summary State
  const [dashboard, setDashboard] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState(null);

  // Selected Day & Day Students State
  const [selectedDate, setSelectedDate] = useState("");
  const [dayStatusFilter, setDayStatusFilter] = useState("submitted"); // "submitted" | "missing"
  const [dayStudentsPayload, setDayStudentsPayload] = useState(null);
  const [dayStudentsLoading, setDayStudentsLoading] = useState(false);
  const [dayStudentsError, setDayStudentsError] = useState(null);
  const [daySearch, setDaySearch] = useState("");

  // Roster State
  const [rosterStudents, setRosterStudents] = useState([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState(null);
  const [rosterSearchInput, setRosterSearchInput] = useState("");
  const [rosterSearchQuery, setRosterSearchQuery] = useState("");
  const [rosterPage, setRosterPage] = useState(1);
  const [rosterLimit, setRosterLimit] = useState(20);

  // Notifications State
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifUnreadOnly, setNotifUnreadOnly] = useState(false);
  const notifContainerRef = useRef(null);

  // Modals & Drawers State
  const [reviewContext, setReviewContext] = useState(null); // { student, submission }
  const [feedbackOptions, setFeedbackOptions] = useState([]);
  const [inspectorStudent, setInspectorStudent] = useState(null); // { student_id, name, email }
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [reassignTarget, setReassignTarget] = useState(null); // student object
  const [removeTarget, setRemoveTarget] = useState(null); // student object
  const [proofViewer, setProofViewer] = useState(null); // { title, submissionId, proofUrl, attemptNumber, filename }

  // Request sequence guards to avoid stale async overwrites
  const dashboardReqRef = useRef(0);
  const dayReqRef = useRef(0);
  const rosterReqRef = useRef(0);

  // Toast helper
  const pushToast = useCallback((message, isError = false) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, isError }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const handleSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await logoutUser();
    } catch {
      // Continue to the login page if the session already expired.
    } finally {
      navigate("/", { replace: true });
    }
  }, [navigate]);

  const handleApiAuthCheck = useCallback((err) => {
    if (err?.status === 401 || err?.status === 403) {
      setAuthError(
        err.status === 401
          ? "You are not signed in. Please log in through the authentication flow first."
          : err.message || "Access restricted to mentor accounts."
      );
      return true;
    }
    return false;
  }, []);

  // ---------------------------------------------------------------------------
  // Load Dashboard (GET /mentor/dashboard)
  // ---------------------------------------------------------------------------
  const loadDashboard = useCallback(
    async (targetWeekStart = weekStart, preserveDate = true) => {
      const reqId = ++dashboardReqRef.current;
      setDashboardLoading(true);
      setDashboardError(null);

      try {
        const res = await mentorApi.getDashboard(targetWeekStart || undefined);
        if (reqId !== dashboardReqRef.current) return;

        setAuthError(null);
        const data = res?.data || null;
        setDashboard(data);

        const days = data?.days || [];
        if (days.length > 0) {
          setSelectedDate((prev) => {
            if (preserveDate && prev && days.some((d) => d.date === prev)) {
              return prev;
            }
            const asOfMatch = days.find((d) => d.date === data.as_of_date);
            return asOfMatch ? asOfMatch.date : days[days.length - 1].date;
          });
        } else {
          setSelectedDate("");
          setDayStudentsPayload(null);
        }
      } catch (err) {
        if (reqId !== dashboardReqRef.current) return;
        if (!handleApiAuthCheck(err)) {
          setDashboardError(err.message || "Failed to load mentor dashboard.");
        }
      } finally {
        if (reqId === dashboardReqRef.current) {
          setDashboardLoading(false);
        }
      }
    },
    [weekStart, handleApiAuthCheck]
  );

  useEffect(() => {
    loadDashboard(weekStart, true);
  }, [weekStart, loadDashboard]);

  // ---------------------------------------------------------------------------
  // Load Selected Day Students (GET /mentor/days/{date}/students)
  // ---------------------------------------------------------------------------
  const loadDayStudents = useCallback(
    async (date = selectedDate, status = dayStatusFilter) => {
      if (!date) return;
      const reqId = ++dayReqRef.current;
      setDayStudentsLoading(true);
      setDayStudentsError(null);

      try {
        const res = await mentorApi.getDayStudents(date, status);
        if (reqId !== dayReqRef.current) return;
        setDayStudentsPayload(res);
      } catch (err) {
        if (reqId !== dayReqRef.current) return;
        if (!handleApiAuthCheck(err)) {
          setDayStudentsError(err.message || "Failed to load day submissions.");
        }
      } finally {
        if (reqId === dayReqRef.current) {
          setDayStudentsLoading(false);
        }
      }
    },
    [selectedDate, dayStatusFilter, handleApiAuthCheck]
  );

  useEffect(() => {
    if (selectedDate) {
      loadDayStudents(selectedDate, dayStatusFilter);
    }
  }, [selectedDate, dayStatusFilter, loadDayStudents]);

  // ---------------------------------------------------------------------------
  // Load Roster Students (GET /mentor/students)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const timer = setTimeout(() => {
      setRosterSearchQuery(rosterSearchInput);
      setRosterPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [rosterSearchInput]);

  const loadRoster = useCallback(async () => {
    const reqId = ++rosterReqRef.current;
    setRosterLoading(true);
    setRosterError(null);

    try {
      const res = await mentorApi.listStudents({
        search: rosterSearchQuery,
        page: rosterPage,
        limit: rosterLimit,
      });
      if (reqId !== rosterReqRef.current) return;
      setRosterStudents(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      if (reqId !== rosterReqRef.current) return;
      if (!handleApiAuthCheck(err)) {
        setRosterError(err.message || "Failed to load assigned students.");
      }
    } finally {
      if (reqId === rosterReqRef.current) {
        setRosterLoading(false);
      }
    }
  }, [rosterSearchQuery, rosterPage, rosterLimit, handleApiAuthCheck]);

  useEffect(() => {
    if (activeTab === "students" || activeTab === "history") {
      loadRoster();
    }
  }, [activeTab, loadRoster]);

  // ---------------------------------------------------------------------------
  // Notifications (GET /notifications & PATCH /notifications/{id}/read)
  // ---------------------------------------------------------------------------
  const loadNotifications = useCallback(
    async (unreadOnly = notifUnreadOnly) => {
      setNotifLoading(true);
      try {
        const res = await mentorApi.listNotifications({ unreadOnly, limit: 20 });
        setNotifications(Array.isArray(res?.data) ? res.data : []);
      } catch (err) {
        if (!handleApiAuthCheck(err)) {
          pushToast(err.message || "Could not load notifications.", true);
        }
      } finally {
        setNotifLoading(false);
      }
    },
    [notifUnreadOnly, handleApiAuthCheck, pushToast]
  );

  useEffect(() => {
    loadNotifications(false);
  }, [loadNotifications]);

  // Close notification popover on outside click
  useEffect(() => {
    if (!notifOpen) return;
    const onDocClick = (e) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [notifOpen]);

  const handleMarkNotificationRead = async (notificationId) => {
    try {
      const res = await mentorApi.markNotificationRead(notificationId);
      setNotifications((prev) =>
        prev
          .map((n) =>
            n.id === notificationId
              ? { ...n, read_at: res?.read_at || new Date().toISOString() }
              : n
          )
          .filter((n) => (notifUnreadOnly ? !n.read_at : true))
      );
    } catch (err) {
      pushToast(err.message || "Failed to mark notification as read.", true);
    }
  };

  // Load feedback options once when review drawer opens
  useEffect(() => {
    if (reviewContext && feedbackOptions.length === 0) {
      mentorApi
        .getReviewFeedbackOptions()
        .then((res) => {
          if (Array.isArray(res?.data)) setFeedbackOptions(res.data);
        })
        .catch(() => {});
    }
  }, [reviewContext, feedbackOptions.length]);

  // Escape key closes topmost overlay
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (proofViewer) return setProofViewer(null);
      if (removeTarget) return setRemoveTarget(null);
      if (reassignTarget) return setReassignTarget(null);
      if (addStudentOpen) return setAddStudentOpen(false);
      if (reviewContext) return setReviewContext(null);
      if (inspectorStudent) return setInspectorStudent(null);
      if (notifOpen) return setNotifOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    proofViewer,
    removeTarget,
    reassignTarget,
    addStudentOpen,
    reviewContext,
    inspectorStudent,
    notifOpen,
  ]);

  // ---------------------------------------------------------------------------
  // Derived Values
  // ---------------------------------------------------------------------------
  const activeWeekStart = dashboard?.week_start || weekStart || currentMondayStr;
  const isCurrentWeek = activeWeekStart >= currentMondayStr;
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read_at).length,
    [notifications]
  );

  const weekSummaryMetrics = useMemo(() => {
    const days = dashboard?.days || [];
    const totalSub = days.reduce((acc, d) => acc + (d.submitted_count || 0), 0);
    const totalMiss = days.reduce((acc, d) => acc + (d.missing_count || 0), 0);
    const possible = totalSub + totalMiss;
    const rate = possible > 0 ? Math.round((totalSub / possible) * 100) : 0;
    return { totalSub, totalMiss, rate, dayCount: days.length };
  }, [dashboard]);

  const filteredDayStudents = useMemo(() => {
    const list = dayStudentsPayload?.data || [];
    const q = daySearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((item) => {
      const hay = [
        item.name,
        item.email,
        item.department,
        item.submission?.title,
        item.submission?.status,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [dayStudentsPayload, daySearch]);

  const selectedDayMeta = useMemo(
    () => (dashboard?.days || []).find((d) => d.date === selectedDate) || null,
    [dashboard, selectedDate]
  );

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------
  const handleShiftWeek = (deltaWeeks) => {
    const nextMonday = addDaysToIsoDate(activeWeekStart, deltaWeeks * 7);
    if (nextMonday > currentMondayStr) return;
    setSelectedDate("");
    setWeekStart(nextMonday === currentMondayStr ? "" : nextMonday);
  };

  const handleOpenProofModal = ({ title, submissionId, proofUrl, attemptNumber, filename }) => {
    setProofViewer({
      title: title || "Submission Proof",
      submissionId,
      proofUrl,
      attemptNumber: attemptNumber ?? null,
      filename: filename || `submission-${submissionId || "proof"}.pdf`,
    });
  };

  const handleQuickDownloadProof = async ({ submissionId, proofUrl, attemptNumber, filename }) => {
    try {
      const { objectUrl } = await mentorApi.fetchProofBlob({
        proofUrl,
        submissionId,
        attemptNumber,
      });
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename || `submission-${submissionId || "proof"}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      pushToast(err.message || "Could not download proof.", true);
    }
  };

  const handleReviewSuccess = async () => {
    setReviewContext(null);
    pushToast("Submission review saved.");
    await Promise.all([
      loadDashboard(weekStart, true),
      selectedDate ? loadDayStudents(selectedDate, dayStatusFilter) : Promise.resolve(),
    ]);
  };

  const mentorInitials = useMemo(() => {
    const name = dashboard?.mentor?.name || "Mentor";
    return name
      .split(" ")
      .map((p) => p[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  }, [dashboard]);

  // ===========================================================================
  // Render
  // ===========================================================================
  return (
    <div className="mp-root">
      <style>{SCOPED_STYLES}</style>

      {/* Top Navigation */}
      <header className="mp-topbar">
        <div className="mp-topbar-inner">
          <div className="mp-brand">
            <div className="mp-brand-mark">
              <Icon.Logo />
            </div>
            <div>
              <div className="mp-brand-title">Mentor Portal</div>
              <div className="mp-brand-sub">Work &amp; Review Console</div>
            </div>
          </div>

          <nav className="mp-nav-tabs" aria-label="Primary navigation">
            <button
              type="button"
              className={`mp-nav-tab ${activeTab === "overview" ? "is-active" : ""}`}
              onClick={() => setActiveTab("overview")}
            >
              Daily Overview
            </button>
            <button
              type="button"
              className={`mp-nav-tab ${activeTab === "students" ? "is-active" : ""}`}
              onClick={() => setActiveTab("students")}
            >
              Students Roster
            </button>
            <button type="button" className={"mp-nav-tab " + (activeTab === "history" ? "is-active" : "")} onClick={() => setActiveTab("history")}>Work History</button>
            <button type="button" className={"mp-nav-tab " + (activeTab === "profile" ? "is-active" : "")} onClick={() => setActiveTab("profile")}>Profile</button>
          </nav>

          <div className="mp-topbar-right">
            <button type="button" className="mp-btn mp-btn-secondary mp-btn-sm" onClick={handleSignOut} disabled={signingOut}>{signingOut ? "Signing Out..." : "Sign Out"}</button>
            <button
              type="button"
              className="mp-icon-btn"
              title="Refresh data"
              onClick={() => {
                if (activeTab === "overview") {
                  loadDashboard(weekStart, true);
                  if (selectedDate) loadDayStudents(selectedDate, dayStatusFilter);
                } else {
                  loadRoster();
                }
                loadNotifications(notifUnreadOnly);
              }}
            >
              <Icon.Refresh />
            </button>

            {/* Notifications Popover */}
            <div className="mp-notif-wrapper" ref={notifContainerRef}>
              <button
                type="button"
                className="mp-icon-btn"
                title="Notifications"
                aria-expanded={notifOpen}
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) loadNotifications(notifUnreadOnly);
                }}
              >
                <Icon.Bell />
                {unreadCount > 0 && (
                  <span className="mp-notif-count mp-tabular">{unreadCount}</span>
                )}
              </button>

              {notifOpen && (
                <div className="mp-popover" role="dialog" aria-label="Notifications">
                  <div className="mp-popover-head">
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>Notifications</div>
                      <div style={{ fontSize: 11, color: "var(--mp-ink-3)" }}>
                        {unreadCount} unread
                      </div>
                    </div>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={notifUnreadOnly}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setNotifUnreadOnly(checked);
                          loadNotifications(checked);
                        }}
                      />
                      Unread only
                    </label>
                  </div>

                  <div className="mp-popover-list">
                    {notifLoading ? (
                      <div style={{ padding: 20, fontSize: 13, color: "var(--mp-ink-3)" }}>
                        Loading notifications...
                      </div>
                    ) : notifications.length === 0 ? (
                      <div style={{ padding: 28, textAlign: "center", fontSize: 13, color: "var(--mp-ink-3)" }}>
                        No notifications found.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`mp-notif-item ${!n.read_at ? "is-unread" : ""}`}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                letterSpacing: "0.05em",
                                textTransform: "uppercase",
                                color: "var(--mp-ink-3)",
                              }}
                            >
                              {n.event_type}
                            </span>
                            <span style={{ fontSize: 11, color: "var(--mp-ink-3)" }}>
                              {formatDateTime(n.created_at)}
                            </span>
                          </div>
                          <div style={{ fontSize: 13, lineHeight: 1.4 }}>{n.message}</div>
                          {!n.read_at && (
                            <div>
                              <button
                                type="button"
                                className="mp-btn mp-btn-secondary mp-btn-sm"
                                onClick={() => handleMarkNotificationRead(n.id)}
                              >
                                <Icon.Check size={12} /> Mark read
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {dashboard?.mentor && (
              <div className="mp-mentor-chip">
                <div className="mp-avatar">{mentorInitials}</div>
                <div>
                  <div className="mp-mentor-name">{dashboard.mentor.name}</div>
                  <div className="mp-mentor-email">{dashboard.mentor.email}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mp-main">
        {authError && (
          <div className="mp-alert" role="alert">
            <div>
              <div className="mp-alert-title">Authentication Required</div>
              <div className="mp-alert-desc">{authError}</div>
            </div>
            <button
              type="button"
              className="mp-btn mp-btn-primary mp-btn-sm"
              onClick={() => loadDashboard(weekStart, true)}
            >
              Retry Connection
            </button>
          </div>
        )}

        {activeTab === "overview" ? (
          <>
            {/* Week Header & Controls */}
            <div className="mp-header-row">
              <div>
                <h1 className="mp-page-title">Weekday Submissions</h1>
                <p className="mp-page-sub">
                  Track daily submissions, inspect PDF proofs, and review student progress.
                </p>
              </div>

              <div className="mp-week-controls">
                <button
                  type="button"
                  className="mp-btn mp-btn-secondary mp-btn-sm"
                  onClick={() => handleShiftWeek(-1)}
                  disabled={dashboardLoading}
                >
                  <Icon.ChevronLeft /> Prev Week
                </button>

                <div className="mp-week-pill mp-tabular">
                  <Icon.Calendar size={14} />
                  {dashboard
                    ? `${formatDayMonth(dashboard.week_start)} – ${formatShortDate(dashboard.week_end)}`
                    : "Loading week..."}
                </div>

                <button
                  type="button"
                  className="mp-btn mp-btn-secondary mp-btn-sm"
                  onClick={() => handleShiftWeek(1)}
                  disabled={dashboardLoading || isCurrentWeek}
                >
                  Next Week <Icon.ChevronRight />
                </button>

                {!isCurrentWeek && (
                  <button
                    type="button"
                    className="mp-btn mp-btn-primary mp-btn-sm"
                    onClick={() => {
                      setSelectedDate("");
                      setWeekStart("");
                    }}
                  >
                    This Week
                  </button>
                )}
              </div>
            </div>

            {/* KPI Strip */}
            <div className="mp-kpi-strip">
              <div className="mp-kpi-card">
                <div className="mp-kpi-label">Assigned Students</div>
                <div className="mp-kpi-value mp-tabular">
                  {dashboardLoading ? "—" : dashboard?.total_students ?? 0}
                </div>
                <div className="mp-kpi-meta">Active roster count</div>
              </div>

              <div className="mp-kpi-card">
                <div className="mp-kpi-label">Week Submissions</div>
                <div className="mp-kpi-value mp-tabular">
                  {dashboardLoading ? "—" : weekSummaryMetrics.totalSub}
                </div>
                <div className="mp-kpi-meta">
                  Across {weekSummaryMetrics.dayCount} elapsed weekday(s)
                </div>
              </div>

              <div className="mp-kpi-card">
                <div className="mp-kpi-label">Missing Entries</div>
                <div className="mp-kpi-value mp-tabular">
                  {dashboardLoading ? "—" : weekSummaryMetrics.totalMiss}
                </div>
                <div className="mp-kpi-meta">Pending student check-ins</div>
              </div>

              <div className="mp-kpi-card">
                <div className="mp-kpi-label">Weekly Compliance</div>
                <div className="mp-kpi-value mp-tabular">
                  {dashboardLoading ? "—" : `${weekSummaryMetrics.rate}%`}
                </div>
                <div className="mp-kpi-meta">
                  As of {dashboard?.as_of_date ? formatShortDate(dashboard.as_of_date) : "—"}
                </div>
              </div>
            </div>

            {/* Dashboard Error */}
            {dashboardError && (
              <div className="mp-alert">
                <div>
                  <div className="mp-alert-title">Could not load weekday summary</div>
                  <div className="mp-alert-desc">{dashboardError}</div>
                </div>
                <button
                  type="button"
                  className="mp-btn mp-btn-secondary mp-btn-sm"
                  onClick={() => loadDashboard(weekStart, true)}
                >
                  Retry
                </button>
              </div>
            )}

            {/* Weekday Summary Cards */}
            {dashboardLoading ? (
              <div className="mp-weekdays-grid">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="mp-day-card" style={{ cursor: "default" }}>
                    <div className="mp-skeleton" style={{ width: "55%" }} />
                    <div className="mp-skeleton" style={{ width: "100%", height: 6 }} />
                    <div className="mp-skeleton" style={{ width: "80%", height: 28 }} />
                  </div>
                ))}
              </div>
            ) : (dashboard?.days || []).length === 0 ? (
              <div className="mp-panel" style={{ marginBottom: 24 }}>
                <div className="mp-empty">
                  <div className="mp-empty-title">No weekdays available for this range</div>
                  <div className="mp-empty-desc">
                    Try switching to an earlier week using the navigation controls above.
                  </div>
                </div>
              </div>
            ) : (
              <div className="mp-weekdays-grid">
                {dashboard.days.map((day) => {
                  const isSelected = day.date === selectedDate;
                  const pct =
                    day.total_students > 0
                      ? Math.round((day.submitted_count / day.total_students) * 100)
                      : 0;

                  return (
                    <div
                      key={day.date}
                      role="button"
                      tabIndex={0}
                      className={`mp-day-card ${isSelected ? "is-selected" : ""}`}
                      onClick={() => setSelectedDate(day.date)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedDate(day.date);
                        }
                      }}
                    >
                      <div className="mp-day-card-top">
                        <div>
                          <div className="mp-day-name">{day.day_of_week}</div>
                          <div className="mp-day-date mp-tabular">{formatShortDate(day.date)}</div>
                        </div>
                        <span className="mp-day-pct mp-tabular">{pct}%</span>
                      </div>

                      <div className="mp-progress-track">
                        <div className="mp-progress-fill" style={{ width: `${pct}%` }} />
                      </div>

                      <div className="mp-day-counts">
                        <button
                          type="button"
                          className={`mp-day-stat-btn ${
                            isSelected && dayStatusFilter === "submitted" ? "is-active-filter" : ""
                          }`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(day.date);
                            setDayStatusFilter("submitted");
                          }}
                        >
                          <span>Submitted</span>
                          <strong className="mp-tabular">{day.submitted_count}</strong>
                        </button>
                        <button
                          type="button"
                          className={`mp-day-stat-btn ${
                            isSelected && dayStatusFilter === "missing" ? "is-active-filter" : ""
                          }`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(day.date);
                            setDayStatusFilter("missing");
                          }}
                        >
                          <span>Missing</span>
                          <strong className="mp-tabular">{day.missing_count}</strong>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Selected Day Students Panel */}
            {selectedDate && (
              <section className="mp-panel">
                <div className="mp-panel-header">
                  <div>
                    <div className="mp-panel-title">
                      {selectedDayMeta
                        ? `${selectedDayMeta.day_of_week}, ${formatShortDate(selectedDate)}`
                        : formatShortDate(selectedDate)}
                    </div>
                    <div className="mp-panel-sub">
                      Showing {dayStatusFilter} students (
                      {dayStudentsPayload?.submitted_count ?? selectedDayMeta?.submitted_count ?? 0}{" "}
                      submitted /{" "}
                      {dayStudentsPayload?.missing_count ?? selectedDayMeta?.missing_count ?? 0}{" "}
                      missing)
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <div className="mp-search-wrap" style={{ width: 220 }}>
                      <span className="mp-search-icon">
                        <Icon.Search />
                      </span>
                      <input
                        type="text"
                        className="mp-input"
                        placeholder="Filter by student or title..."
                        value={daySearch}
                        onChange={(e) => setDaySearch(e.target.value)}
                      />
                    </div>

                    <div className="mp-segmented" role="tablist">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={dayStatusFilter === "submitted"}
                        className={`mp-seg-btn ${
                          dayStatusFilter === "submitted" ? "is-active" : ""
                        }`}
                        onClick={() => setDayStatusFilter("submitted")}
                      >
                        Submitted (
                        {dayStudentsPayload?.submitted_count ??
                          selectedDayMeta?.submitted_count ??
                          0}
                        )
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={dayStatusFilter === "missing"}
                        className={`mp-seg-btn ${
                          dayStatusFilter === "missing" ? "is-active" : ""
                        }`}
                        onClick={() => setDayStatusFilter("missing")}
                      >
                        Missing (
                        {dayStudentsPayload?.missing_count ??
                          selectedDayMeta?.missing_count ??
                          0}
                        )
                      </button>
                    </div>
                  </div>
                </div>

                {dayStudentsError ? (
                  <div className="mp-empty">
                    <div className="mp-empty-title">Failed to load day entries</div>
                    <div className="mp-empty-desc" style={{ marginBottom: 14 }}>
                      {dayStudentsError}
                    </div>
                    <button
                      type="button"
                      className="mp-btn mp-btn-secondary mp-btn-sm"
                      onClick={() => loadDayStudents(selectedDate, dayStatusFilter)}
                    >
                      Retry
                    </button>
                  </div>
                ) : dayStudentsLoading ? (
                  <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 12 }}>
                    {[1, 2, 3].map((row) => (
                      <div key={row} className="mp-skeleton" style={{ height: 42 }} />
                    ))}
                  </div>
                ) : filteredDayStudents.length === 0 ? (
                  <div className="mp-empty">
                    <div className="mp-empty-title">
                      No {dayStatusFilter} students
                      {daySearch ? " matching your filter" : ""}
                    </div>
                    <div className="mp-empty-desc">
                      {dayStatusFilter === "missing"
                        ? "All assigned students have submitted work for this date."
                        : "No submissions recorded for this date yet."}
                    </div>
                  </div>
                ) : (
                  <div className="mp-table-wrap">
                    <table className="mp-table">
                      <thead>
                        <tr>
                          <th>Student</th>
                          <th>Department</th>
                          {dayStatusFilter === "submitted" ? (
                            <>
                              <th>Work Summary</th>
                              <th>Status</th>
                              <th>Submitted</th>
                              <th style={{ textAlign: "right" }}>Actions</th>
                            </>
                          ) : (
                            <>
                              <th>Status</th>
                              <th style={{ textAlign: "right" }}>Actions</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredDayStudents.map((item) => {
                          const sub = item.submission;
                          return (
                            <tr key={item.student_id}>
                              <td>
                                <button
                                  type="button"
                                  className="mp-link-btn"
                                  onClick={() => setInspectorStudent(item)}
                                >
                                  {item.name}
                                </button>
                                <div className="mp-cell-sub">{item.email}</div>
                              </td>

                              <td>{item.department || "—"}</td>

                              {dayStatusFilter === "submitted" && sub ? (
                                <>
                                  <td style={{ maxWidth: 340 }}>
                                    <div className="mp-cell-title">
                                      {sub.title}
                                      {sub.attempt_number > 1 && (
                                        <span
                                          style={{
                                            marginLeft: 8,
                                            fontSize: 11,
                                            fontWeight: 500,
                                            color: "var(--mp-ink-3)",
                                          }}
                                        >
                                          Attempt #{sub.attempt_number}
                                        </span>
                                      )}
                                    </div>
                                    <div
                                      className="mp-cell-sub"
                                      style={{
                                        display: "-webkit-box",
                                        WebkitLineClamp: 2,
                                        WebkitBoxOrient: "vertical",
                                        overflow: "hidden",
                                      }}
                                    >
                                      {sub.description}
                                    </div>
                                    {sub.review_feedback && (
                                      <div
                                        style={{
                                          marginTop: 6,
                                          fontSize: 11,
                                          color: "var(--mp-ink-2)",
                                          background: "#f4f4f5",
                                          padding: "4px 8px",
                                          borderRadius: 4,
                                        }}
                                      >
                                        <strong>Feedback:</strong> {sub.review_feedback}
                                        {sub.resubmit_until && (
                                          <span>
                                            {" "}
                                            · Resubmit until {formatDateTime(sub.resubmit_until)}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td>
                                    <StatusBadge status={sub.status} />
                                  </td>
                                  <td className="mp-tabular" style={{ fontSize: 12 }}>
                                    {formatDateTime(sub.submitted_at)}
                                  </td>
                                  <td>
                                    <div className="mp-actions-row">
                                      <button
                                        type="button"
                                        className="mp-btn mp-btn-secondary mp-btn-sm"
                                        title="View PDF Proof"
                                        onClick={() =>
                                          handleOpenProofModal({
                                            title: `${item.name} — ${sub.title}`,
                                            submissionId: sub.submission_id,
                                            proofUrl: sub.proof_url,
                                            attemptNumber: sub.attempt_number,
                                            filename: sub.proof_filename,
                                          })
                                        }
                                      >
                                        <Icon.FileText size={13} /> Proof
                                      </button>
                                      <button
                                        type="button"
                                        className="mp-btn mp-btn-primary mp-btn-sm"
                                        onClick={() =>
                                          setReviewContext({ student: item, submission: sub })
                                        }
                                      >
                                        Review
                                      </button>
                                    </div>
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td>
                                    <span className="mp-badge mp-badge-missed">Not submitted</span>
                                  </td>
                                  <td>
                                    <div className="mp-actions-row">
                                      <button
                                        type="button"
                                        className="mp-btn mp-btn-secondary mp-btn-sm"
                                        onClick={() => setInspectorStudent(item)}
                                      >
                                        <Icon.Eye /> Inspect Student
                                      </button>
                                    </div>
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </>
        ) : activeTab === "history" ? (
          <section>
            <div className="mp-header-row"><div><h1 className="mp-page-title">Student Work History</h1><p className="mp-page-sub">Choose an ISO week and student to review assigned, completed, and missed days.</p></div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <label htmlFor="mp-history-year">Year</label><input id="mp-history-year" className="mp-input mp-tabular" style={{ width: 94 }} type="number" min="2000" max={currentIsoWeek.year} value={historyWeek.year} onChange={(e) => setHistoryWeek((w) => ({ ...w, year: Number(e.target.value) || currentIsoWeek.year, week: Math.min(w.week, getIsoWeeksInYear(Number(e.target.value) || currentIsoWeek.year)) }))} />
                <label htmlFor="mp-history-week">Week</label><input id="mp-history-week" className="mp-input mp-tabular" style={{ width: 76 }} type="number" min="1" max={getIsoWeeksInYear(historyWeek.year)} value={historyWeek.week} onChange={(e) => setHistoryWeek((w) => ({ ...w, week: Math.max(1, Math.min(getIsoWeeksInYear(w.year), Number(e.target.value) || 1)) }))} />
                <div className="mp-search-wrap" style={{ width: 250 }}><span className="mp-search-icon"><Icon.Search /></span><input className="mp-input" type="search" placeholder="Search students..." value={historySearch} onChange={(e) => { setHistorySearch(e.target.value); setRosterSearchInput(e.target.value); }} /></div>
              </div>
            </div>
            <div className="mp-panel"><div className="mp-panel-header"><div><div className="mp-panel-title">ISO {historyWeek.year}, Week {String(historyWeek.week).padStart(2, "0")}</div><div className="mp-panel-sub">Select a student to load their weekly history.</div>{historyWeekInvalid && <div className="mp-error-text">Choose a valid ISO week that is not in the future.</div>}</div></div>
              {rosterError ? <div className="mp-empty"><div className="mp-empty-title">Failed to load students</div><div className="mp-empty-desc">{rosterError}</div><button type="button" className="mp-btn mp-btn-secondary mp-btn-sm" onClick={loadRoster}>Retry</button></div> : rosterLoading ? <div style={{ padding: 24 }}><div className="mp-skeleton" style={{ height: 44 }} /></div> : rosterStudents.length === 0 ? <div className="mp-empty"><div className="mp-empty-title">No students found</div><div className="mp-empty-desc">Try a different search.</div></div> : <div className="mp-table-wrap"><table className="mp-table"><thead><tr><th>Student</th><th>Department</th><th>Year</th><th style={{ textAlign: "right" }}>History</th></tr></thead><tbody>{rosterStudents.map((student) => <tr key={student.student_id}><td><div style={{ fontWeight: 600 }}>{student.name}</div><div className="mp-cell-sub">{student.email}</div></td><td>{student.department || "—"}</td><td>{student.year ? "Year " + student.year : "—"}</td><td style={{ textAlign: "right" }}><button type="button" className="mp-btn mp-btn-secondary mp-btn-sm" disabled={historyWeekInvalid} onClick={() => setInspectorStudent({ ...student, inspectorInitialTab: "history", inspectorInitialWeek: historyWeek })}><Icon.Eye /> View Week</button></td></tr>)}</tbody></table></div>}
              {!rosterLoading && !rosterError && <div className="mp-pagination"><span>Page {rosterPage} · Showing {rosterStudents.length} student(s)</span><div style={{ display: "flex", gap: 6 }}><button type="button" className="mp-btn mp-btn-secondary mp-btn-sm" disabled={rosterPage <= 1} onClick={() => setRosterPage((p) => Math.max(1, p - 1))}><Icon.ChevronLeft /> Previous</button><button type="button" className="mp-btn mp-btn-secondary mp-btn-sm" disabled={rosterStudents.length < rosterLimit} onClick={() => setRosterPage((p) => p + 1)}>Next <Icon.ChevronRight /></button></div></div>}
            </div>
          </section>
        ) : activeTab === "profile" ? (
          <section>
            <div className="mp-header-row">
              <div>
                <h1 className="mp-page-title">Profile</h1>
                <p className="mp-page-sub">Your signed-in mentor account details.</p>
              </div>
              <button type="button" className="mp-btn mp-btn-secondary" onClick={() => loadDashboard(weekStart, true)} disabled={dashboardLoading}>
                <Icon.Refresh /> {dashboardLoading ? "Loading..." : "Refresh Profile"}
              </button>
            </div>
            {dashboard?.mentor ? (
              <div className="mp-box" style={{ maxWidth: 620, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
                <div><div className="mp-kpi-label">Name</div><div style={{ fontSize: 14, fontWeight: 600 }}>{dashboard.mentor.name || "—"}</div></div>
                <div><div className="mp-kpi-label">Email</div><div style={{ fontSize: 14, fontWeight: 600 }}>{dashboard.mentor.email || "—"}</div></div>
                {dashboard.mentor.id != null && <div><div className="mp-kpi-label">Mentor ID</div><div className="mp-tabular" style={{ fontSize: 14, fontWeight: 600 }}>#{dashboard.mentor.id}</div></div>}
                <div style={{ gridColumn: "1 / -1", borderTop: "1px solid var(--mp-border)", paddingTop: 14, fontSize: 12, color: "var(--mp-ink-3)" }}>
                  Profile details are loaded from the mentor dashboard. The provided backend guide does not include an endpoint for editing the mentor account.
                </div>
              </div>
            ) : dashboardLoading ? (
              <div className="mp-box" style={{ maxWidth: 620 }}>Loading profile...</div>
            ) : (
              <div className="mp-empty" style={{ maxWidth: 620 }}>
                <div className="mp-empty-title">Profile details unavailable</div>
                <div className="mp-empty-desc">{dashboardError || "Could not load your mentor details."}</div>
                <button type="button" className="mp-btn mp-btn-secondary mp-btn-sm" onClick={() => loadDashboard(weekStart, true)}>Retry</button>
              </div>
            )}
          </section>
        ) : (
          /* =================================================================
             Students Roster Tab
          ================================================================= */
          <>
            <div className="mp-header-row">
              <div>
                <h1 className="mp-page-title">Assigned Students</h1>
                <p className="mp-page-sub">
                  Manage student assignments, inspect weekly history, or transfer mentorship.
                </p>
              </div>
              <button
                type="button"
                className="mp-btn mp-btn-primary"
                onClick={() => setAddStudentOpen(true)}
              >
                <Icon.UserPlus /> Add Student
              </button>
            </div>

            <section className="mp-panel">
              <div className="mp-panel-header">
                <div className="mp-search-wrap" style={{ width: 320, maxWidth: "100%" }}>
                  <span className="mp-search-icon">
                    <Icon.Search />
                  </span>
                  <input
                    type="text"
                    className="mp-input"
                    placeholder="Search students by name or email..."
                    value={rosterSearchInput}
                    onChange={(e) => setRosterSearchInput(e.target.value)}
                  />
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 12, color: "var(--mp-ink-3)" }}>Per page</span>
                  <select
                    className="mp-select"
                    style={{ width: 82 }}
                    value={rosterLimit}
                    onChange={(e) => {
                      setRosterLimit(Number(e.target.value));
                      setRosterPage(1);
                    }}
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </div>
              </div>

              {rosterError ? (
                <div className="mp-empty">
                  <div className="mp-empty-title">Failed to load students</div>
                  <div className="mp-empty-desc" style={{ marginBottom: 14 }}>
                    {rosterError}
                  </div>
                  <button
                    type="button"
                    className="mp-btn mp-btn-secondary mp-btn-sm"
                    onClick={loadRoster}
                  >
                    Retry
                  </button>
                </div>
              ) : rosterLoading ? (
                <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 12 }}>
                  {[1, 2, 3, 4].map((row) => (
                    <div key={row} className="mp-skeleton" style={{ height: 40 }} />
                  ))}
                </div>
              ) : rosterStudents.length === 0 ? (
                <div className="mp-empty">
                  <div className="mp-empty-title">No assigned students found</div>
                  <div className="mp-empty-desc">
                    {rosterSearchQuery
                      ? "Try clearing or adjusting your search query."
                      : "Assign your first student using the Add Student button."}
                  </div>
                </div>
              ) : (
                <div className="mp-table-wrap">
                  <table className="mp-table">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Department</th>
                        <th>Year</th>
                        <th>Assigned At</th>
                        <th style={{ textAlign: "right" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rosterStudents.map((s) => (
                        <tr key={s.student_id}>
                          <td>
                            <button
                              type="button"
                              className="mp-link-btn"
                              onClick={() => setInspectorStudent(s)}
                            >
                              {s.name}
                            </button>
                            <div className="mp-cell-sub">{s.email}</div>
                          </td>
                          <td>{s.department || "—"}</td>
                          <td className="mp-tabular">{s.year ? `Year ${s.year}` : "—"}</td>
                          <td className="mp-tabular" style={{ fontSize: 12 }}>
                            {formatDateTime(s.assigned_at)}
                          </td>
                          <td>
                            <div className="mp-actions-row">
                              <button
                                type="button"
                                className="mp-btn mp-btn-secondary mp-btn-sm"
                                onClick={() => setInspectorStudent(s)}
                              >
                                <Icon.Eye /> Inspect
                              </button>
                              <button
                                type="button"
                                className="mp-btn mp-btn-secondary mp-btn-sm"
                                onClick={() => setReassignTarget(s)}
                              >
                                <Icon.Transfer /> Transfer
                              </button>
                              <button
                                type="button"
                                className="mp-btn mp-btn-ghost mp-btn-sm"
                                title="Remove assignment"
                                onClick={() => setRemoveTarget(s)}
                              >
                                <Icon.Trash /> Remove
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="mp-pagination">
                <span className="mp-tabular">
                  Page {rosterPage} · Showing {rosterStudents.length} student(s)
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="mp-btn mp-btn-secondary mp-btn-sm"
                    disabled={rosterPage <= 1 || rosterLoading}
                    onClick={() => setRosterPage((p) => Math.max(1, p - 1))}
                  >
                    <Icon.ChevronLeft /> Previous
                  </button>
                  <button
                    type="button"
                    className="mp-btn mp-btn-secondary mp-btn-sm"
                    disabled={rosterStudents.length < rosterLimit || rosterLoading}
                    onClick={() => setRosterPage((p) => p + 1)}
                  >
                    Next <Icon.ChevronRight />
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* =====================================================================
          Modals & Drawers
      ===================================================================== */}

      {reviewContext && (
        <ReviewDrawer
          context={reviewContext}
          feedbackOptions={feedbackOptions}
          onClose={() => setReviewContext(null)}
          onSuccess={handleReviewSuccess}
          onPreviewProof={handleOpenProofModal}
          onDownloadProof={handleQuickDownloadProof}
        />
      )}

      {inspectorStudent && (
        <StudentInspectorDrawer
          student={inspectorStudent}
          onClose={() => setInspectorStudent(null)}
          onPreviewProof={handleOpenProofModal}
          onDownloadProof={handleQuickDownloadProof}
        />
      )}

      {addStudentOpen && (
        <AddStudentModal
          onClose={() => setAddStudentOpen(false)}
          onSuccess={() => {
            setAddStudentOpen(false);
            pushToast("Student assigned successfully.");
            loadRoster();
            loadDashboard(weekStart, true);
          }}
        />
      )}

      {reassignTarget && (
        <ReassignStudentModal
          student={reassignTarget}
          onClose={() => setReassignTarget(null)}
          onSuccess={() => {
            setReassignTarget(null);
            pushToast("Student transferred to new mentor.");
            loadRoster();
            loadDashboard(weekStart, true);
          }}
        />
      )}

      {removeTarget && (
        <RemoveStudentModal
          student={removeTarget}
          onClose={() => setRemoveTarget(null)}
          onSuccess={() => {
            setRemoveTarget(null);
            pushToast("Student assignment removed.");
            loadRoster();
            loadDashboard(weekStart, true);
          }}
        />
      )}

      {proofViewer && (
        <ProofViewerModal viewer={proofViewer} onClose={() => setProofViewer(null)} />
      )}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="mp-toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`mp-toast ${t.isError ? "is-error" : ""}`}>
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                style={{
                  background: "none",
                  border: "none",
                  color: "inherit",
                  cursor: "pointer",
                  padding: 0,
                  display: "flex",
                }}
              >
                <Icon.X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Sub-component: Slide-over Review Drawer
// =============================================================================

function ReviewDrawer({
  context,
  feedbackOptions,
  onClose,
  onSuccess,
  onPreviewProof,
  onDownloadProof,
}) {
  const { student, submission } = context;
  const [decision, setDecision] = useState("ACCEPTED");
  const [selectedPreset, setSelectedPreset] = useState("");
  const [feedback, setFeedback] = useState("");
  const [allowResubmission, setAllowResubmission] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handlePresetChange = (val) => {
    setSelectedPreset(val);
    if (val) setFeedback(val);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (decision === "REJECTED" && !feedback.trim()) {
      setError("Please select or enter rejection feedback.");
      return;
    }

    setSubmitting(true);
    try {
      await mentorApi.reviewSubmission(submission.submission_id, {
        decision,
        feedback: decision === "REJECTED" ? feedback.trim() : undefined,
        allowResubmission: decision === "REJECTED" ? allowResubmission : false,
      });
      await onSuccess();
    } catch (err) {
      setError(err.message || "Failed to submit review.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mp-backdrop" onClick={onClose}>
      <div
        className="mp-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Review Submission"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mp-drawer-head">
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-0.02em" }}>
              Review Submission
            </div>
            <div style={{ fontSize: 12, color: "var(--mp-ink-3)", marginTop: 2 }}>
              {student.name} · {student.email}
            </div>
          </div>
          <button type="button" className="mp-icon-btn" onClick={onClose} aria-label="Close">
            <Icon.X />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "contents" }}>
          <div className="mp-drawer-body">
            {/* Submission Metadata */}
            <div className="mp-box">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <StatusBadge status={submission.status} />
                <span className="mp-tabular" style={{ fontSize: 12, color: "var(--mp-ink-3)" }}>
                  {formatShortDate(submission.submission_date)} · Attempt #{submission.attempt_number}
                </span>
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>
                {submission.title}
              </div>
              <div style={{ fontSize: 13, color: "var(--mp-ink-2)", lineHeight: 1.55 }}>
                {submission.description}
              </div>

              <div
                style={{
                  marginTop: 14,
                  paddingTop: 12,
                  borderTop: "1px solid var(--mp-border)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: 12, color: "var(--mp-ink-3)" }}>
                  {submission.proof_filename || "proof.pdf"}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="mp-btn mp-btn-secondary mp-btn-sm"
                    onClick={() =>
                      onPreviewProof({
                        title: `${student.name} — ${submission.title}`,
                        submissionId: submission.submission_id,
                        proofUrl: submission.proof_url,
                        attemptNumber: submission.attempt_number,
                        filename: submission.proof_filename,
                      })
                    }
                  >
                    <Icon.Eye /> Preview PDF
                  </button>
                  <button
                    type="button"
                    className="mp-btn mp-btn-secondary mp-btn-sm"
                    onClick={() =>
                      onDownloadProof({
                        submissionId: submission.submission_id,
                        proofUrl: submission.proof_url,
                        attemptNumber: submission.attempt_number,
                        filename: submission.proof_filename,
                      })
                    }
                  >
                    <Icon.Download /> Download
                  </button>
                </div>
              </div>
            </div>

            {/* Decision Selector */}
            <div>
              <span className="mp-field-label">Review Decision</span>
              <div className="mp-decision-grid">
                <button
                  type="button"
                  className={`mp-decision-card ${decision === "ACCEPTED" ? "is-selected" : ""}`}
                  onClick={() => setDecision("ACCEPTED")}
                >
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Accept Work</div>
                  <div style={{ fontSize: 11, opacity: 0.78, marginTop: 3 }}>
                    Marks submission as APPROVED
                  </div>
                </button>

                <button
                  type="button"
                  className={`mp-decision-card ${decision === "REJECTED" ? "is-selected" : ""}`}
                  onClick={() => setDecision("REJECTED")}
                >
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Request Revision</div>
                  <div style={{ fontSize: 11, opacity: 0.78, marginTop: 3 }}>
                    Marks as REVISION_REQUIRED
                  </div>
                </button>
              </div>
            </div>

            {decision === "REJECTED" && (
              <>
                <div>
                  <label className="mp-field-label" htmlFor="mp-preset-feedback">
                    Suggested Feedback
                  </label>
                  <select
                    id="mp-preset-feedback"
                    className="mp-select"
                    value={selectedPreset}
                    onChange={(e) => handlePresetChange(e.target.value)}
                  >
                    <option value="">Choose a preset reason (optional)...</option>
                    {feedbackOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mp-field-label" htmlFor="mp-custom-feedback">
                    Feedback for Student *
                  </label>
                  <textarea
                    id="mp-custom-feedback"
                    rows={4}
                    className="mp-textarea"
                    placeholder="Explain what needs to be updated before resubmission..."
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    required
                  />
                </div>

                <label
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    padding: "10px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--mp-border)",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={allowResubmission}
                    onChange={(e) => setAllowResubmission(e.target.checked)}
                    style={{ marginTop: 2 }}
                  />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>Allow resubmission</div>
                    <div style={{ fontSize: 12, color: "var(--mp-ink-3)" }}>
                      Grants a 24-hour window from review time to upload an updated proof.
                    </div>
                  </div>
                </label>
              </>
            )}

            {error && <div className="mp-error-text">{error}</div>}
          </div>

          <div className="mp-drawer-foot">
            <button type="button" className="mp-btn mp-btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="mp-btn mp-btn-primary" disabled={submitting}>
              {submitting
                ? "Saving Review..."
                : decision === "ACCEPTED"
                ? "Approve Submission"
                : "Submit Rejection"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// =============================================================================
// Sub-component: Read-Only Student Inspector Drawer
// =============================================================================

function StudentInspectorDrawer({ student, onClose, onPreviewProof, onDownloadProof }) {
  const [tab, setTab] = useState(student.inspectorInitialTab || "overview"); // "overview" | "history" | "profile" | "assignments"
  const [overview, setOverview] = useState(null);
  const [profile, setProfile] = useState(null);
  const [assignmentHistory, setAssignmentHistory] = useState([]);
  const [historyData, setHistoryData] = useState(null);

  const currentIso = useMemo(() => getIsoWeekInfo(new Date()), []);
  const [isoTarget, setIsoTarget] = useState(student.inspectorInitialWeek || currentIso);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const isFutureOrCurrentIsoWeek =
    isoTarget.year > currentIso.year ||
    (isoTarget.year === currentIso.year && isoTarget.week >= currentIso.week);

  const fetchTab = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === "overview") {
        const res = await mentorApi.getStudentDashboard(student.student_id);
        setOverview(res?.data || null);
      } else if (tab === "profile") {
        const res = await mentorApi.getStudentProfile(student.student_id);
        setProfile(res?.data || null);
      } else if (tab === "assignments") {
        const res = await mentorApi.getStudentAssignmentHistory(student.student_id);
        setAssignmentHistory(Array.isArray(res?.data) ? res.data : []);
      } else if (tab === "history") {
        const res = await mentorApi.getStudentHistory(student.student_id, isoTarget);
        setHistoryData(res?.data || null);
      }
    } catch (err) {
      setError(err.message || "Failed to load student details.");
    } finally {
      setLoading(false);
    }
  }, [tab, student.student_id, isoTarget]);

  useEffect(() => {
    fetchTab();
  }, [fetchTab]);

  return (
    <div className="mp-backdrop" onClick={onClose}>
      <div
        className="mp-drawer mp-drawer-wide"
        role="dialog"
        aria-modal="true"
        aria-label="Student Inspector"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mp-drawer-head">
          <div>
            <div style={{ fontSize: 17, fontWeight: 700, letterSpacing: "-0.02em" }}>
              {student.name}
            </div>
            <div style={{ fontSize: 12, color: "var(--mp-ink-3)", marginTop: 2 }}>
              ID #{student.student_id} · {student.email}
            </div>
          </div>
          <button type="button" className="mp-icon-btn" onClick={onClose} aria-label="Close">
            <Icon.X />
          </button>
        </div>

        <div
          style={{
            padding: "10px 22px",
            borderBottom: "1px solid var(--mp-border)",
            background: "var(--mp-surface-alt)",
          }}
        >
          <div className="mp-segmented" role="tablist">
            {[
              { id: "overview", label: "Current Week" },
              { id: "history", label: "Weekly History" },
              { id: "profile", label: "Profile" },
              { id: "assignments", label: "Assignment History" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={`mp-seg-btn ${tab === t.id ? "is-active" : ""}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mp-drawer-body">
          {error && <div className="mp-error-text">{error}</div>}

          {loading ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="mp-skeleton" style={{ height: 70 }} />
              <div className="mp-skeleton" style={{ height: 48 }} />
              <div className="mp-skeleton" style={{ height: 48 }} />
            </div>
          ) : tab === "overview" && overview ? (
            <>
              <div className="mp-box">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 10,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>
                      Current Week ({formatDayMonth(overview.current_week?.week_start)} –{" "}
                      {formatShortDate(overview.current_week?.week_end)})
                    </div>
                    <div style={{ fontSize: 12, color: "var(--mp-ink-3)" }}>
                      {overview.current_week?.progress?.completed_days ?? 0} of{" "}
                      {overview.current_week?.progress?.elapsed_days ?? 0} elapsed days completed
                    </div>
                  </div>
                  <div className="mp-tabular" style={{ fontSize: 20, fontWeight: 700 }}>
                    {overview.current_week?.progress?.completion_percentage ?? 0}%
                  </div>
                </div>
                <div className="mp-progress-track">
                  <div
                    className="mp-progress-fill"
                    style={{
                      width: `${overview.current_week?.progress?.completion_percentage ?? 0}%`,
                    }}
                  />
                </div>
              </div>

              {(overview.current_week?.days || []).map((day) => (
                <div
                  key={day.date}
                  style={{
                    border: "1px solid var(--mp-border)",
                    borderRadius: 8,
                    padding: "12px 14px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      {day.day_of_week}{" "}
                      <span className="mp-tabular" style={{ color: "var(--mp-ink-3)", fontWeight: 400 }}>
                        · {formatShortDate(day.date)}
                      </span>
                    </div>
                    {day.submission ? (
                      <div style={{ fontSize: 12, color: "var(--mp-ink-2)", marginTop: 3 }}>
                        {day.submission.title}
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: "var(--mp-ink-3)", marginTop: 3 }}>
                        No submission
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <StatusBadge
                      status={day.submission?.status || day.status}
                    />
                    {day.submission && (
                      <button
                        type="button"
                        className="mp-btn mp-btn-secondary mp-btn-sm"
                        onClick={() =>
                          onPreviewProof({
                            title: `${student.name} — ${day.submission.title}`,
                            submissionId: day.submission.id,
                            proofUrl: day.submission.proof_url,
                          })
                        }
                      >
                        <Icon.FileText size={13} /> Proof
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </>
          ) : tab === "history" ? (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <div className="mp-week-pill mp-tabular">
                  <Icon.Clock /> ISO {isoTarget.year} · Week {isoTarget.week}
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="mp-btn mp-btn-secondary mp-btn-sm"
                    onClick={() => setIsoTarget((w) => stepIsoWeek(w.year, w.week, -1))}
                  >
                    <Icon.ChevronLeft /> Prev
                  </button>
                  <button
                    type="button"
                    className="mp-btn mp-btn-secondary mp-btn-sm"
                    disabled={isFutureOrCurrentIsoWeek}
                    onClick={() => setIsoTarget((w) => stepIsoWeek(w.year, w.week, 1))}
                  >
                    Next <Icon.ChevronRight />
                  </button>
                </div>
              </div>

              {historyData && (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: 10,
                    }}
                  >
                    <div className="mp-box">
                      <div className="mp-kpi-label">Assigned Days</div>
                      <div className="mp-tabular" style={{ fontSize: 20, fontWeight: 700 }}>
                        {historyData.assigned_days}
                      </div>
                    </div>
                    <div className="mp-box">
                      <div className="mp-kpi-label">Completed</div>
                      <div className="mp-tabular" style={{ fontSize: 20, fontWeight: 700 }}>
                        {historyData.completed_days}
                      </div>
                    </div>
                    <div className="mp-box">
                      <div className="mp-kpi-label">Missed</div>
                      <div className="mp-tabular" style={{ fontSize: 20, fontWeight: 700 }}>
                        {historyData.missed_days}
                      </div>
                    </div>
                  </div>

                  {(historyData.days || []).map((day) => {
                    const sub = day.submission;
                    return (
                      <div
                        key={day.date}
                        style={{
                          border: "1px solid var(--mp-border)",
                          borderRadius: 8,
                          padding: "12px 14px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 600 }}>
                            {day.day_of_week} · {formatShortDate(day.date)}
                          </div>
                          <StatusBadge status={day.status} />
                        </div>

                        {sub && (
                          <div style={{ marginTop: 8 }}>
                            <div style={{ fontSize: 13, fontWeight: 600 }}>{sub.title}</div>
                            <div style={{ fontSize: 12, color: "var(--mp-ink-2)", marginTop: 2 }}>
                              {sub.description}
                            </div>
                            {sub.review_feedback && (
                              <div
                                style={{
                                  marginTop: 6,
                                  fontSize: 12,
                                  background: "#f4f4f5",
                                  padding: "6px 8px",
                                  borderRadius: 4,
                                }}
                              >
                                <strong>Feedback:</strong> {sub.review_feedback}
                              </div>
                            )}
                            <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                              <button
                                type="button"
                                className="mp-btn mp-btn-secondary mp-btn-sm"
                                onClick={() =>
                                  onPreviewProof({
                                    title: `${student.name} — ${sub.title}`,
                                    submissionId: sub.submission_id,
                                    proofUrl: sub.proof_url,
                                    attemptNumber: sub.attempt_number,
                                    filename: sub.proof_filename,
                                  })
                                }
                              >
                                <Icon.Eye /> Preview PDF
                              </button>
                              <button
                                type="button"
                                className="mp-btn mp-btn-ghost mp-btn-sm"
                                onClick={() =>
                                  onDownloadProof({
                                    submissionId: sub.submission_id,
                                    proofUrl: sub.proof_url,
                                    attemptNumber: sub.attempt_number,
                                    filename: sub.proof_filename,
                                  })
                                }
                              >
                                <Icon.Download /> Download
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </>
          ) : tab === "profile" && profile ? (
            <div className="mp-box" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {[
                ["Full Name", profile.name],
                ["Email", profile.email],
                ["Department", profile.department],
                ["Academic Year", profile.year ? `Year ${profile.year}` : "—"],
                ["Roll Number", profile.roll_no || "—"],
                ["Phone", profile.phone || "—"],
                ["Assigned Mentor", profile.mentor || "—"],
                ["Student ID", `#${profile.id}`],
              ].map(([label, value]) => (
                <div key={label}>
                  <div className="mp-kpi-label">{label}</div>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>{value}</div>
                </div>
              ))}
            </div>
          ) : tab === "assignments" ? (
            assignmentHistory.length === 0 ? (
              <div className="mp-empty">
                <div className="mp-empty-title">No assignment history</div>
              </div>
            ) : (
              <div className="mp-timeline">
                {assignmentHistory.map((item, idx) => {
                  const isActive = item.unassigned_at === null;
                  return (
                    <div
                      key={`${item.mentor_email}-${item.assigned_at}-${idx}`}
                      className={`mp-timeline-item ${isActive ? "is-active" : ""}`}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <strong style={{ fontSize: 13 }}>{item.mentor_email}</strong>
                        <span
                          className={`mp-badge ${
                            isActive ? "mp-badge-approved" : "mp-badge-muted"
                          }`}
                        >
                          {isActive ? "CURRENT" : "PAST"}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--mp-ink-3)", marginTop: 6 }}>
                        Assigned: {formatDateTime(item.assigned_at)}
                        {item.unassigned_at && ` · Unassigned: ${formatDateTime(item.unassigned_at)}`}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : null}
        </div>

        <div className="mp-drawer-foot">
          <button type="button" className="mp-btn mp-btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Sub-component: Student Management Modals
// =============================================================================

function AddStudentModal({ onClose, onSuccess }) {
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await mentorApi.addStudent(email.trim());
      onSuccess();
    } catch (err) {
      setError(err.message || "Failed to assign student.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mp-backdrop-center" onClick={onClose}>
      <div className="mp-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="mp-modal-head">
          <strong style={{ fontSize: 15 }}>Assign Student</strong>
          <button type="button" className="mp-icon-btn" onClick={onClose}>
            <Icon.X />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="mp-modal-body">
            <div>
              <label className="mp-field-label" htmlFor="mp-add-email">
                Student College Email
              </label>
              <input
                id="mp-add-email"
                type="email"
                className="mp-input"
                placeholder="student@rajalakshmi.edu.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
              <div style={{ fontSize: 11, color: "var(--mp-ink-3)", marginTop: 6 }}>
                Student must already have a profile and cannot be assigned to another mentor.
              </div>
            </div>
            {error && <div className="mp-error-text">{error}</div>}
          </div>
          <div className="mp-modal-foot">
            <button type="button" className="mp-btn mp-btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="mp-btn mp-btn-primary" disabled={saving}>
              {saving ? "Assigning..." : "Assign Student"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ReassignStudentModal({ student, onClose, onSuccess }) {
  const [mentorEmail, setMentorEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await mentorApi.reassignStudent(student.student_id, mentorEmail.trim());
      onSuccess();
    } catch (err) {
      setError(err.message || "Could not transfer student.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mp-backdrop-center" onClick={onClose}>
      <div className="mp-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="mp-modal-head">
          <strong style={{ fontSize: 15 }}>Transfer Student</strong>
          <button type="button" className="mp-icon-btn" onClick={onClose}>
            <Icon.X />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="mp-modal-body">
            <div className="mp-box">
              <div style={{ fontSize: 13, fontWeight: 600 }}>{student.name}</div>
              <div style={{ fontSize: 12, color: "var(--mp-ink-3)" }}>{student.email}</div>
            </div>
            <div>
              <label className="mp-field-label" htmlFor="mp-reassign-email">
                Destination Mentor Email
              </label>
              <input
                id="mp-reassign-email"
                type="email"
                className="mp-input"
                placeholder="newmentor@rajalakshmi.edu.in"
                value={mentorEmail}
                onChange={(e) => setMentorEmail(e.target.value)}
                required
                autoFocus
              />
            </div>
            {error && <div className="mp-error-text">{error}</div>}
          </div>
          <div className="mp-modal-foot">
            <button type="button" className="mp-btn mp-btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="mp-btn mp-btn-primary" disabled={saving}>
              {saving ? "Transferring..." : "Confirm Transfer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function RemoveStudentModal({ student, onClose, onSuccess }) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState(null);

  const handleConfirm = async () => {
    setError(null);
    setRemoving(true);
    try {
      await mentorApi.removeStudent(student.student_id);
      onSuccess();
    } catch (err) {
      setError(err.message || "Could not remove assignment.");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="mp-backdrop-center" onClick={onClose}>
      <div className="mp-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="mp-modal-head">
          <strong style={{ fontSize: 15 }}>Remove Student Assignment</strong>
          <button type="button" className="mp-icon-btn" onClick={onClose}>
            <Icon.X />
          </button>
        </div>
        <div className="mp-modal-body">
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: "var(--mp-ink-2)" }}>
            Remove <strong>{student.name}</strong> ({student.email}) from your roster? The student
            account, past submissions, and assignment history will be preserved.
          </p>
          {error && <div className="mp-error-text">{error}</div>}
        </div>
        <div className="mp-modal-foot">
          <button type="button" className="mp-btn mp-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="mp-btn mp-btn-primary"
            disabled={removing}
            onClick={handleConfirm}
          >
            {removing ? "Removing..." : "Remove Assignment"}
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Sub-component: PDF Proof Preview Modal
// =============================================================================

function ProofViewerModal({ viewer, onClose }) {
  const [objectUrl, setObjectUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [attemptInput, setAttemptInput] = useState(
    viewer.attemptNumber !== null && viewer.attemptNumber !== undefined
      ? String(viewer.attemptNumber)
      : ""
  );

  useEffect(() => {
    let active = true;
    let createdUrl = null;

    setLoading(true);
    setError(null);

    mentorApi
      .fetchProofBlob({
        proofUrl: viewer.proofUrl,
        submissionId: viewer.submissionId,
        attemptNumber: attemptInput || undefined,
      })
      .then(({ objectUrl: url }) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setObjectUrl(url);
      })
      .catch((err) => {
        if (active) setError(err.message || "Could not load PDF proof.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [viewer.proofUrl, viewer.submissionId, attemptInput]);

  return (
    <div className="mp-backdrop-center" onClick={onClose}>
      <div
        className="mp-modal mp-modal-pdf"
        role="dialog"
        aria-modal="true"
        aria-label="Proof Viewer"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mp-modal-head">
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{viewer.title}</div>
            <div style={{ fontSize: 12, color: "var(--mp-ink-3)" }}>{viewer.filename}</div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {viewer.attemptNumber > 1 && (
              <select
                className="mp-select"
                style={{ width: 125, padding: "5px 8px", fontSize: 12 }}
                value={attemptInput}
                onChange={(e) => setAttemptInput(e.target.value)}
                aria-label="Select attempt number"
              >
                {Array.from({ length: viewer.attemptNumber }, (_, i) => i + 1)
                  .reverse()
                  .map((num) => (
                    <option key={num} value={String(num)}>
                      Attempt #{num}
                    </option>
                  ))}
              </select>
            )}

            {objectUrl && (
              <>
                <a
                  href={objectUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mp-btn mp-btn-secondary mp-btn-sm"
                  style={{ textDecoration: "none" }}
                >
                  <Icon.ExternalLink /> Open Tab
                </a>
                <a
                  href={objectUrl}
                  download={viewer.filename || "proof.pdf"}
                  className="mp-btn mp-btn-primary mp-btn-sm"
                  style={{ textDecoration: "none" }}
                >
                  <Icon.Download /> Download
                </a>
              </>
            )}
            <button type="button" className="mp-icon-btn" onClick={onClose}>
              <Icon.X />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, background: "#171717", display: "grid", placeItems: "center" }}>
          {loading ? (
            <div style={{ color: "#e5e5e5", fontSize: 13 }}>Loading PDF proof...</div>
          ) : error ? (
            <div
              style={{
                background: "#fff",
                color: "#0a0a0a",
                padding: "18px 22px",
                borderRadius: 8,
                maxWidth: 400,
                textAlign: "center",
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 4 }}>Preview Unavailable</div>
              <div style={{ fontSize: 13, color: "#525252" }}>{error}</div>
            </div>
          ) : (
            <iframe
              title="Submission Proof PDF"
              src={objectUrl}
              style={{ width: "100%", height: "100%", border: "none", background: "#fff" }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default MentorDashboard;