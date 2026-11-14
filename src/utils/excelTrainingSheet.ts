import * as XLSX from 'xlsx';
import type {
  ExerciseOrRouteItem,
  MobilityProtocolItem,
  MobilityProtocolType,
  SeasonPhaseTag,
  SessionType,
  StaffRoleCategory,
  TrainingSheet,
  TrainingSheetRow,
  WeeklyCalendarBlock,
  WeeklyCalendarDay,
} from '../types/climbing';
import { createId, daysAgoIso, todayIso } from './climbing';

export interface ParsedSheetCandidate {
  sheetName: string;
  startLabel: string;
  hasFeedbackCols?: boolean;
  weekLabels: string[];
  rows: TrainingSheetRow[];
}

export type DetectedSheetKind =
  | 'weekly_calendar'
  | 'training_matrix'
  | 'intake_dossier'
  | 'mobility_protocol'
  | 'split_template'
  | 'season_staff';

export type ParsedCalendarWeek = Omit<
  WeeklyCalendarBlock,
  'id' | 'teamId' | 'coachId' | 'targetAthleteId' | 'targetAthleteUid' | 'assignedUids' | 'createdAt' | 'updatedAt'
>;

export interface ParsedDossierCandidate {
  background: string;
  shortTermGoals: string;
  longTermGoals: string;
  injuryHistory: string;
  painManagementFocus: string;
  availability: string;
  debriefTitle: string;
  debriefConclusions: string;
}

export interface ParsedMobilityCandidate {
  title: string;
  protocolType: MobilityProtocolType;
  items: MobilityProtocolItem[];
  weeklySplitMap: string[];
  notes: string;
}

export interface ParsedSeasonStaffCandidate {
  staff: Array<{
    name: string;
    roleCategory: StaffRoleCategory;
    roleLabel: string;
    contactInfo: string;
    notes: string;
  }>;
  milestones: Array<{
    title: string;
    date: string;
    phaseTag: SeasonPhaseTag;
    category: string;
    notes: string;
  }>;
}

export interface DetectedSheetItem {
  id: string;
  sheetName: string;
  sourceFileName: string;
  detectedKind: DetectedSheetKind;
  suggestedAthleteName: string;
  rawGrid: string[][];
  calendarWeeks: ParsedCalendarWeek[];
  matrixSheet: ParsedSheetCandidate | null;
  dossier: ParsedDossierCandidate | null;
  mobility: ParsedMobilityCandidate | null;
  seasonStaff: ParsedSeasonStaffCandidate | null;
}

export function inferSessionType(category: string, details: string): SessionType {
  const combined = `${category} ${details}`.toLowerCase();
  if (
    combined.includes('סיבולת') ||
    combined.includes('amrap') ||
    combined.includes('emom') ||
    combined.includes('endurance') ||
    combined.includes('arc') ||
    combined.includes('4x4')
  ) {
    return 'Endurance';
  }
  if (
    combined.includes('תחרות') ||
    combined.includes('ליגה') ||
    combined.includes('סימולצי') ||
    combined.includes('comp')
  ) {
    return 'Comp Simulation';
  }
  if (
    combined.includes('בורד') ||
    combined.includes('מונבורד') ||
    combined.includes('טנשן') ||
    combined.includes('moonboard') ||
    combined.includes('kilter') ||
    combined.includes('tension') ||
    combined.includes('board')
  ) {
    return 'Board Climbing';
  }
  if (
    combined.includes('טכניק') ||
    combined.includes('סלאב') ||
    combined.includes('technique') ||
    combined.includes('footwork') ||
    combined.includes('slab')
  ) {
    return 'Technique';
  }
  if (
    combined.includes('התאושש') ||
    combined.includes('גמישות') ||
    combined.includes('מוביל') ||
    combined.includes('שחרור') ||
    combined.includes('recovery') ||
    combined.includes('mobility')
  ) {
    return 'Recovery';
  }
  if (
    combined.includes('מקסימ') ||
    combined.includes('פרויקט') ||
    combined.includes('limit') ||
    combined.includes('project')
  ) {
    return 'Limit Bouldering';
  }
  return 'Strength';
}

/**
 * RFC-4180 compliant delimited text parser supporting multi-line quoted cells
 * and escaped double-quotes (""). Automatically detects Tab vs Comma delimiter.
 */
export function parseDelimitedText(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return [];

  let delimiter = '\t';
  let inQuotes = false;
  let tabs = 0;
  let commas = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === '\n') break;
      if (ch === '\t') tabs += 1;
      if (ch === ',') commas += 1;
    }
  }
  if (tabs === 0 && commas > 0) {
    delimiter = ',';
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"' && currentCell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
}

function isStartNoteCell(header: string): boolean {
  const clean = header.trim().toLowerCase();
  if (!clean) return false;
  return (
    clean.includes('התחלה') ||
    clean.startsWith('(התחלה') ||
    clean.startsWith('start') ||
    clean.startsWith('(start') ||
    clean.includes('תאריך התחלה')
  );
}

function isFeedbackHeader(header: string): boolean {
  const clean = header.trim().toLowerCase();
  return (
    clean === 'סיכום' ||
    clean.startsWith('סיכום.') ||
    clean.startsWith('סיכום ') ||
    clean === 'feedback' ||
    clean.startsWith('feedback.') ||
    clean === 'summary' ||
    clean.startsWith('summary.') ||
    clean === 'actual'
  );
}

function isDetailsHeader(header: string): boolean {
  const clean = header.trim().toLowerCase();
  return (
    clean.includes('פירוט') ||
    clean.includes('תרגיל') ||
    clean.includes('detail') ||
    clean.includes('exercise') ||
    clean.includes('description') ||
    clean.includes('drill')
  );
}

function isCategoryHeader(header: string): boolean {
  const clean = header.trim().toLowerCase();
  return (
    clean.includes('סוג') ||
    clean.includes('קטגור') ||
    clean.includes('אימון') ||
    clean.includes('תרגיל') ||
    clean.includes('type') ||
    clean.includes('category') ||
    clean.includes('focus') ||
    clean.includes('module')
  );
}

function isUnnamedHeader(header: string): boolean {
  const clean = header.trim().toLowerCase();
  return !clean || clean.startsWith('unnamed:');
}

export function convertGridToTrainingSheet(
  rawGrid: string[][],
  fallbackTitle: string
): ParsedSheetCandidate | null {
  const grid = rawGrid
    .map((row) => row.map((c) => String(c ?? '').trim()))
    .filter((row) => row.some((c) => c.length > 0));

  if (grid.length === 0) return null;

  const headerRow = grid[0];
  const dataRows = grid.slice(1);
  const colCount = Math.max(...grid.map((r) => r.length));

  if (colCount === 0) return null;

  let startLabel = '';
  let notesCol: number | null = null;
  const excludedCols = new Set<number>();

  for (let col = 0; col < colCount; col += 1) {
    const h = headerRow[col] || '';
    const hasBodyValues = dataRows.some((r) => (r[col] || '').trim().length > 0);
    if (isStartNoteCell(h)) {
      startLabel = h.replace(/^\((.*)\)$/, '$1').trim();
      if (!hasBodyValues) {
        excludedCols.add(col);
      } else {
        // 8th column in coaching sheets has start note header + per-row rest instructions below
        notesCol = col;
        excludedCols.add(col);
      }
    } else if ((isUnnamedHeader(h) || h.includes('הער')) && hasBodyValues && col >= 3) {
      if (notesCol === null) {
        notesCol = col;
        excludedCols.add(col);
      }
    } else if (isUnnamedHeader(h) && !hasBodyValues) {
      excludedCols.add(col);
    }
  }

  let categoryCol = 0;
  for (let col = 0; col < headerRow.length; col += 1) {
    if (!excludedCols.has(col) && isCategoryHeader(headerRow[col])) {
      categoryCol = col;
      break;
    }
  }

  let detailsCol: number | null = null;
  for (let col = 0; col < headerRow.length; col += 1) {
    if (col !== categoryCol && !excludedCols.has(col) && isDetailsHeader(headerRow[col])) {
      detailsCol = col;
      break;
    }
  }

  if (detailsCol === null && colCount >= 3) {
    const candidateCol = categoryCol === 0 ? 1 : 0;
    if (!excludedCols.has(candidateCol)) {
      const h = (headerRow[candidateCol] || '').toLowerCase();
      if (!h.includes('שבוע') && !h.includes('week') && !isFeedbackHeader(h)) {
        detailsCol = candidateCol;
      }
    }
  }

  // Pair week target columns with optional adjacent סיכום/feedback columns
  interface WeekColPair {
    label: string;
    targetCol: number;
    feedbackCol: number | null;
  }

  const weekPairs: WeekColPair[] = [];
  for (let col = 0; col < colCount; col += 1) {
    if (col === categoryCol || col === detailsCol || excludedCols.has(col)) continue;
    const h = headerRow[col] || '';
    if (isFeedbackHeader(h)) {
      if (weekPairs.length > 0 && weekPairs[weekPairs.length - 1].feedbackCol === null) {
        weekPairs[weekPairs.length - 1].feedbackCol = col;
      }
      continue;
    }
    const nextH = headerRow[col + 1] || '';
    if (col + 1 < colCount && isFeedbackHeader(nextH)) {
      weekPairs.push({
        label: (h || `Week ${weekPairs.length + 1}`).replace(/\n+/g, ' '),
        targetCol: col,
        feedbackCol: col + 1,
      });
      col += 1;
    } else {
      weekPairs.push({
        label: (h || `Week ${weekPairs.length + 1}`).replace(/\n+/g, ' '),
        targetCol: col,
        feedbackCol: null,
      });
    }
  }

  if (weekPairs.length === 0) {
    weekPairs.push({ label: 'Week 1', targetCol: -1, feedbackCol: null });
  }

  const boundedPairs = weekPairs.slice(0, 16);
  const hasFeedbackCols = boundedPairs.some((p) => p.feedbackCol !== null);
  const weekLabels = boundedPairs.map((p) => p.label);

  const rows: TrainingSheetRow[] = [];
  for (const r of dataRows) {
    if (rows.length >= 50) break;
    const c0 = (r[categoryCol] || '').trim();
    const d0 = detailsCol !== null ? (r[detailsCol] || '').trim() : '';

    // Skip repeated sub-table header lines inside stacked sheets (e.g., תרגיל | פירוט | שבוע 1 | סיכום)
    if (
      rows.length > 0 &&
      (c0 === 'תרגיל' || c0 === 'סוג האימון') &&
      (d0 === 'פירוט' || d0.toLowerCase().includes('detail'))
    ) {
      continue;
    }

    // Detect stacked section headers (e.g., "כוח חדר כושר:" with empty details & targets)
    const hasAnyWeekVal = boundedPairs.some(
      (p) =>
        (p.targetCol >= 0 && (r[p.targetCol] || '').trim().length > 0) ||
        (p.feedbackCol !== null && (r[p.feedbackCol] || '').trim().length > 0)
    );
    if (c0 && !d0 && !hasAnyWeekVal && c0.endsWith(':')) {
      rows.push({
        id: createId('sec'),
        category: c0.replace(/:$/, '').slice(0, 120),
        details: '',
        weekTargets: weekLabels.map(() => ''),
        weekFeedback: weekLabels.map(() => ''),
        rowNote: '',
        rowType: 'section',
        linkedSessionType: 'Strength',
      });
      continue;
    }

    if (!c0 && !d0) continue;

    rows.push({
      id: createId('row'),
      category: c0.slice(0, 120),
      details: d0.slice(0, 800),
      weekTargets: boundedPairs.map((p) =>
        p.targetCol === -1 ? '' : (r[p.targetCol] || '').slice(0, 60)
      ),
      weekFeedback: boundedPairs.map((p) =>
        p.feedbackCol === null ? '' : (r[p.feedbackCol] || '').slice(0, 120)
      ),
      rowNote: notesCol !== null ? (r[notesCol] || '').slice(0, 200) : '',
      rowType: 'exercise',
      linkedSessionType: inferSessionType(c0, d0),
    });
  }

  if (rows.length === 0) return null;

  return {
    sheetName: fallbackTitle,
    startLabel,
    hasFeedbackCols,
    weekLabels,
    rows,
  };
}

// ---------------------------------------------------------------------------
// Smart Auto-Classifier & Specialized Parsers for Coach Workbooks
// ---------------------------------------------------------------------------

function normalizeDateToken(cell: string, preferMonthFirst = false): string | null {
  const s = cell.replace(/^\uFEFF/, '').trim();
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const sepMatch = s.match(/^(\d{1,2})([./])(\d{1,2})\2(\d{2,4})$/);
  if (sepMatch) {
    const p1 = Number(sepMatch[1]);
    const sep = sepMatch[2];
    const p2 = Number(sepMatch[3]);
    const yr = sepMatch[4].length === 2 ? `20${sepMatch[4]}` : sepMatch[4];
    let mon = p2;
    let day = p1;
    if ((sep === '/' && preferMonthFirst) || (p2 > 12 && p1 <= 12)) {
      mon = p1;
      day = p2;
    }
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

const PAIN_KEYWORDS = [
  'כאב',
  'כואב',
  'כאבים',
  'פציע',
  'דלקת',
  'נאלצתי להפסיק',
  'הפסקתי',
  'פגיע',
  'pain',
  'injured',
  'injury',
  'sore',
];

function detectPainInSummary(text: string): { hasPainFlag: boolean; painNote: string } {
  const lower = text.toLowerCase();
  const hit = PAIN_KEYWORDS.find((kw) => lower.includes(kw));
  if (!hit) return { hasPainFlag: false, painNote: '' };

  const sentences = text.split(/[.,\n]+/).map((s) => s.trim());
  const relevant = sentences.find((s) => s.toLowerCase().includes(hit));
  return {
    hasPainFlag: true,
    painNote: (relevant || text).slice(0, 280),
  };
}

const DAY_TOKEN_PATTERNS: RegExp[] = [
  /^(יום\s+)?(ראשון|א['׳]?|sun(day)?)$/i,
  /^(יום\s+)?(שני|ב['׳]?|mon(day)?)$/i,
  /^(יום\s+)?(שלישי|ג['׳]?|tue(sday)?)$/i,
  /^(יום\s+)?(רביעי|ד['׳]?|wed(nesday)?)$/i,
  /^(יום\s+)?(חמישי|ה['׳]?|thu(rsday)?)$/i,
  /^(יום\s+)?(שישי|ו['׳]?|fri(day)?)$/i,
  /^(יום\s+)?(שבת|sat(urday)?)$/i,
];

function matchDayIndex(cell: string): number {
  const clean = cell.replace(/^\uFEFF/, '').trim();
  if (!clean || clean.length > 16) return -1;
  return DAY_TOKEN_PATTERNS.findIndex((re) => re.test(clean));
}

function isDayHeaderRow(row: string[]): boolean {
  let matchedDays = 0;
  for (const cell of row) {
    if (matchDayIndex(cell) >= 0) matchedDays += 1;
  }
  return matchedDays >= 4;
}

export function extractAthleteHint(fileName: string, sheetName: string): string {
  const cleanFile = fileName.replace(/\.(csv|tsv|txt|xlsx|xls)$/i, '').trim();
  if (cleanFile.includes(' - ')) {
    const prefix = cleanFile.split(' - ')[0].trim();
    if (
      prefix &&
      !prefix.includes('נבחרת') &&
      !prefix.toLowerCase().includes('squad')
    ) {
      return prefix;
    }
  }
  const cleanSheet = sheetName.trim();
  if (cleanSheet && !cleanSheet.includes('Sheet') && cleanSheet.length <= 40) {
    return cleanSheet.split('-')[0].trim();
  }
  return '';
}

interface DayColRange {
  startCol: number;
  endCol: number;
}

function buildDayColRanges(headerRow: string[] | undefined): DayColRange[] {
  if (!headerRow) {
    return Array.from({ length: 7 }, (_, i) => ({ startCol: i, endCol: i + 1 }));
  }
  const found: Array<{ dayIdx: number; col: number }> = [];
  const seenDays = new Set<number>();
  for (let c = 0; c < headerRow.length; c += 1) {
    const idx = matchDayIndex(headerRow[c] || '');
    if (idx >= 0 && !seenDays.has(idx)) {
      seenDays.add(idx);
      found.push({ dayIdx: idx, col: c });
    }
  }
  if (found.length < 4) {
    return Array.from({ length: 7 }, (_, i) => ({ startCol: i, endCol: i + 1 }));
  }

  found.sort((a, b) => a.col - b.col);
  const ranges: DayColRange[] = Array.from({ length: 7 }, (_, i) => ({
    startCol: i,
    endCol: i + 1,
  }));
  for (let i = 0; i < found.length; i += 1) {
    const cur = found[i];
    if (i + 1 < found.length) {
      ranges[cur.dayIdx] = {
        startCol: cur.col,
        endCol: Math.max(cur.col + 1, found[i + 1].col),
      };
    } else {
      const prevSpan = i > 0 ? Math.max(1, cur.col - found[i - 1].col) : 1;
      const nextHdr = (headerRow[cur.col + 1] || '').trim();
      const span = prevSpan > 1 && isUnnamedHeader(nextHdr) ? 2 : 1;
      ranges[cur.dayIdx] = { startCol: cur.col, endCol: cur.col + span };
    }
  }
  return ranges;
}

function rowDateCount(row: string[]): number {
  let count = 0;
  for (const c of row) {
    if (normalizeDateToken(c, true) !== null) count += 1;
  }
  return count;
}

export function parseWeeklyCalendarGrid(
  grid: string[][],
  titlePrefix: string
): ParsedCalendarWeek[] {
  const weekStarts: Array<{ startRow: number; hasDayHeader: boolean }> = [];
  for (let i = 0; i < grid.length; i += 1) {
    if (isDayHeaderRow(grid[i])) {
      weekStarts.push({ startRow: i, hasDayHeader: true });
    } else if (rowDateCount(grid[i]) >= 4) {
      const prevIsHeader = i > 0 && isDayHeaderRow(grid[i - 1]);
      if (!prevIsHeader) {
        weekStarts.push({ startRow: i, hasDayHeader: false });
      }
    }
  }
  if (weekStarts.length === 0) return [];

  const weeks: ParsedCalendarWeek[] = [];
  let lastDayColRanges: DayColRange[] = Array.from({ length: 7 }, (_, i) => ({
    startCol: i,
    endCol: i + 1,
  }));

  for (let w = 0; w < weekStarts.length; w += 1) {
    const startIdx = weekStarts[w].startRow;
    const endIdx = w + 1 < weekStarts.length ? weekStarts[w + 1].startRow : grid.length;
    const slice = grid.slice(startIdx, endIdx);

    const headerRow = weekStarts[w].hasDayHeader ? slice[0] : undefined;
    const dayColRanges = weekStarts[w].hasDayHeader
      ? buildDayColRanges(headerRow)
      : lastDayColRanges;
    lastDayColRanges = dayColRanges;

    const lastDayColEnd = Math.max(...dayColRanges.map((r) => r.endCol));

    // Check if the date row uses slash dates where any second token > 12 (MM/DD/YY)
    const dateRowIdx = slice.findIndex(
      (r) => rowDateCount(r.slice(0, lastDayColEnd)) >= 3
    );
    const dateRow = dateRowIdx >= 0 ? slice[dateRowIdx] : [];
    const preferMonthFirst = dateRow.some((cell) => {
      const m = cell.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
      return Boolean(m && Number(m[1]) <= 12 && Number(m[2]) > 12);
    });

    const firstValidDate =
      dateRow
        .slice(0, lastDayColEnd)
        .map((c) => normalizeDateToken(c, preferMonthFirst))
        .find((d): d is string => Boolean(d)) || todayIso();

    const weekStartDate = firstValidDate;
    const weekEndDate = daysAgoIso(-6, weekStartDate);

    // Check if there is a summary header row ("סיכום" / "מטרות" across day columns)
    const summaryHeaderIdx = slice.findIndex((r, idx) => {
      if (idx <= Math.max(0, dateRowIdx)) return false;
      const count = r.slice(0, lastDayColEnd).filter((c) => {
        const clean = c.trim().toLowerCase();
        return clean === 'סיכום' || clean === 'summary';
      }).length;
      return count >= 3;
    });
    const summaryHeaderRow = summaryHeaderIdx >= 0 ? slice[summaryHeaderIdx] : [];

    const blockStart = dateRowIdx >= 0 ? dateRowIdx + 1 : weekStarts[w].hasDayHeader ? 1 : 0;
    const blockEnd = summaryHeaderIdx >= 0 ? summaryHeaderIdx : slice.length;

    let isCampMode = false;
    const weeklyCoachNotesList: string[] = [];
    const weeklyGoalsList: string[] = [];
    const weeklyStrengthList: string[] = [];

    const days: WeeklyCalendarDay[] = Array.from({ length: 7 }, (_, dayIdx) => {
      const range = dayColRanges[dayIdx];
      let foundDate: string | null = null;
      for (let c = range.startCol; c < range.endCol; c += 1) {
        const parsed = normalizeDateToken(dateRow[c] || '', preferMonthFirst);
        if (parsed) {
          foundDate = parsed;
          break;
        }
      }
      return {
        dayIndex: dayIdx,
        date: foundDate || daysAgoIso(-dayIdx, weekStartDate),
        blocks: [],
        amSession: '',
        pmSession: '',
        gradeRange: '',
        dailyGoal: '',
        athleteSummary: '',
        hasPainFlag: false,
        painNote: '',
      };
    });

    const hasSidebarStrengthHeader = Boolean(
      headerRow && headerRow.slice(lastDayColEnd).some((c) => c.includes('סיכום אימוני כוח'))
    );

    const weekBlockSlice = slice.slice(blockStart, blockEnd);
    const sheetHasCampMarkers = weekBlockSlice.some((r) => {
      const txt = r.slice(0, lastDayColEnd).join(' ').toLowerCase();
      return txt.includes('סשן 1') || txt.includes('סשן 2') || /\bam\b.*\bpm\b/.test(txt);
    });
    if (sheetHasCampMarkers) {
      isCampMode = true;
    }
    let activeCampPhase: 'am' | 'pm' = 'am';
    const GRADE_RANGE_RE = /^(?:5\.\d+|6[a-c][+\\\/]?|7[a-c][+\\\/]?|8[a-c][+\\\/]?|9[a-c][+\\\/]?|V\d+)[+\-\\\/]*\s*[-–]\s*(?:5\.\d+|6[a-c][+\\\/]?|7[a-c][+\\\/]?|8[a-c][+\\\/]?|9[a-c][+\\\/]?|V\d+)/i;

    for (let rIdx = blockStart; rIdx < blockEnd; rIdx += 1) {
      const row = slice[rIdx];
      const rowJoin = row.join(' ').trim();
      if (!rowJoin) continue;

      if (rowJoin.includes('סיכום אימוני כוח')) {
        weeklyStrengthList.push(row.filter(Boolean).join(' · '));
        continue;
      }

      // Collect coaching sidebar notes / strength summaries beyond lastDayColEnd
      for (let c = lastDayColEnd; c < row.length; c += 1) {
        const extra = (row[c] || '').trim();
        if (!extra || isUnnamedHeader(extra)) continue;
        if (hasSidebarStrengthHeader && c === lastDayColEnd) {
          weeklyStrengthList.push(extra);
        } else {
          weeklyCoachNotesList.push(extra);
        }
      }

      const firstCell = (row[0] || '').trim();
      const dayRowText = row.slice(0, lastDayColEnd).join(' ');
      if (dayRowText.includes('סשן 2') || /\bpm\b/i.test(firstCell)) {
        isCampMode = true;
        activeCampPhase = 'pm';
      } else if (dayRowText.includes('סשן 1') || /\bam\b/i.test(firstCell)) {
        isCampMode = true;
        activeCampPhase = 'am';
      }

      const looksLikeGoalRow = firstCell === 'מטרות' || firstCell.toLowerCase() === 'goals';

      for (let dayIdx = 0; dayIdx < 7; dayIdx += 1) {
        const range = dayColRanges[dayIdx];
        const parts: string[] = [];
        for (let c = range.startCol; c < range.endCol; c += 1) {
          const val = (row[c] || '').trim();
          if (val) parts.push(val);
        }
        const combinedVal = parts.join(' · ');
        if (!combinedVal) continue;

        if (looksLikeGoalRow) {
          days[dayIdx].dailyGoal = days[dayIdx].dailyGoal
            ? `${days[dayIdx].dailyGoal}\n${combinedVal}`
            : combinedVal;
        } else if (isCampMode) {
          if (GRADE_RANGE_RE.test(combinedVal)) {
            days[dayIdx].gradeRange = days[dayIdx].gradeRange
              ? `${days[dayIdx].gradeRange} / ${combinedVal}`
              : combinedVal;
          }
          if (activeCampPhase === 'am') {
            days[dayIdx].amSession = days[dayIdx].amSession
              ? `${days[dayIdx].amSession}\n${combinedVal}`
              : combinedVal;
          } else {
            days[dayIdx].pmSession = days[dayIdx].pmSession
              ? `${days[dayIdx].pmSession}\n${combinedVal}`
              : combinedVal;
          }
        } else {
          days[dayIdx].blocks.push(combinedVal);
        }
      }
    }

    if (summaryHeaderIdx >= 0) {
      for (let rIdx = summaryHeaderIdx + 1; rIdx < slice.length; rIdx += 1) {
        const row = slice[rIdx];
        const rowText = row.filter(Boolean).join(' ');
        if (!rowText) continue;
        if (rowText.includes('סיכום אימוני כוח')) {
          weeklyStrengthList.push(row.filter(Boolean).join(' · '));
          continue;
        }
        for (let c = lastDayColEnd; c < row.length; c += 1) {
          const extra = (row[c] || '').trim();
          if (extra && !isUnnamedHeader(extra)) {
            if (hasSidebarStrengthHeader && c === lastDayColEnd) {
              weeklyStrengthList.push(extra);
            } else {
              weeklyCoachNotesList.push(extra);
            }
          }
        }
        for (let dayIdx = 0; dayIdx < 7; dayIdx += 1) {
          const range = dayColRanges[dayIdx];
          for (let c = range.startCol; c < range.endCol; c += 1) {
            const cellVal = (row[c] || '').trim();
            if (!cellVal) continue;
            const subHdr = (summaryHeaderRow[c] || '').trim().toLowerCase();
            if (subHdr === 'מטרות' || subHdr === 'goals' || subHdr === 'goal') {
              days[dayIdx].dailyGoal = days[dayIdx].dailyGoal
                ? `${days[dayIdx].dailyGoal}\n${cellVal}`
                : cellVal;
            } else {
              days[dayIdx].athleteSummary = days[dayIdx].athleteSummary
                ? `${days[dayIdx].athleteSummary}\n${cellVal}`
                : cellVal;
            }
          }
        }
      }
    }

    for (const d of days) {
      if (d.athleteSummary) {
        const pain = detectPainInSummary(d.athleteSummary);
        d.hasPainFlag = pain.hasPainFlag;
        d.painNote = pain.painNote;
      }
    }

    // Read sidebar header notes beyond lastDayColEnd
    for (const r of [headerRow, dateRow].filter((x): x is string[] => Boolean(x))) {
      for (let c = lastDayColEnd; c < r.length; c += 1) {
        const extra = (r[c] || '').trim();
        if (extra && !isUnnamedHeader(extra) && !extra.includes('סיכום אימוני כוח')) {
          weeklyCoachNotesList.push(extra);
        }
      }
    }

    const weekLabel = titlePrefix
      ? `${titlePrefix} · ${weekStartDate}`
      : `${weekStartDate} – ${weekEndDate}`;

    weeks.push({
      title: weekLabel.slice(0, 120),
      startDate: weekStartDate,
      endDate: weekEndDate,
      isCampMode,
      weeklyGoals: weeklyGoalsList.join('\n').slice(0, 2000),
      weeklyCoachNotes: Array.from(new Set(weeklyCoachNotesList)).join('\n').slice(0, 2000),
      weeklyStrengthSummary: Array.from(new Set(weeklyStrengthList)).join('\n').slice(0, 2000),
      days,
    });
  }

  return weeks;
}

export function parseDossierGrid(grid: string[][], sheetTitle: string): ParsedDossierCandidate {
  const result: ParsedDossierCandidate = {
    background: '',
    shortTermGoals: '',
    longTermGoals: '',
    injuryHistory: '',
    painManagementFocus: '',
    availability: '',
    debriefTitle: '',
    debriefConclusions: '',
  };

  type SectionKey =
    | 'background'
    | 'shortGoals'
    | 'longGoals'
    | 'injuries'
    | 'pain'
    | 'availability'
    | 'debrief'
    | 'training';
  let activeSection: SectionKey = 'background';
  const buckets: Record<SectionKey, string[]> = {
    background: [],
    shortGoals: [],
    longGoals: [],
    injuries: [],
    pain: [],
    availability: [],
    debrief: [],
    training: [],
  };

  const isDebriefSheet =
    sheetTitle.includes('סיכום') ||
    sheetTitle.includes('מסקנות') ||
    grid.some((r) => r.join(' ').includes('מסקנות להמשך'));

  if (isDebriefSheet) {
    result.debriefTitle = sheetTitle;
    activeSection = 'debrief';
  }

  for (const row of grid) {
    const line = row.filter(Boolean).join(' · ').trim();
    if (!line) continue;
    const lower = line.toLowerCase();

    if (lower.startsWith('רקע')) {
      activeSection = 'background';
      const rest = line.replace(/^רקע[:\s]*/i, '').trim();
      if (rest) buckets.background.push(rest);
      continue;
    }
    if (lower.startsWith('מטרות')) {
      activeSection = 'shortGoals';
      const rest = line.replace(/^מטרות[:\s]*/i, '').trim();
      if (rest) buckets.shortGoals.push(rest);
      continue;
    }
    if (lower.includes('טווח רחוק') || lower.includes('שאיפות')) {
      activeSection = 'longGoals';
      buckets.longGoals.push(line);
      continue;
    }
    if (lower.startsWith('פציעות') || lower.includes('פציעה')) {
      activeSection = 'injuries';
      const rest = line.replace(/^פציעות[:\s]*/i, '').trim();
      if (rest) buckets.injuries.push(rest);
      continue;
    }
    if (lower.includes('ניהול כאב') || lower.includes('שיקום')) {
      activeSection = 'pain';
      buckets.pain.push(line);
      continue;
    }
    if (lower.includes('תדירות') || lower.includes('זמינות')) {
      activeSection = 'availability';
      const rest = line.replace(/^תדירות\s*\+?\s*זמינות[^:]*[:\s]*/i, '').trim();
      if (rest) buckets.availability.push(rest);
      continue;
    }
    if (lower.includes('מסקנות')) {
      activeSection = 'debrief';
      buckets.debrief.push(line);
      continue;
    }
    if (lower.startsWith('אימונים:') || lower.startsWith('היכרות')) {
      activeSection = 'training';
      buckets.training.push(line);
      continue;
    }

    buckets[activeSection].push(line);
  }

  result.background = [...buckets.background, ...buckets.training].join('\n').slice(0, 2500);
  result.shortTermGoals = buckets.shortGoals.join('\n').slice(0, 2500);
  result.longTermGoals = buckets.longGoals.join('\n').slice(0, 2500);
  result.injuryHistory = buckets.injuries.join('\n').slice(0, 2500);
  result.painManagementFocus = buckets.pain.join('\n').slice(0, 2500);
  result.availability = buckets.availability.join('\n').slice(0, 2500);
  result.debriefConclusions = buckets.debrief.join('\n').slice(0, 1500);
  return result;
}

export function parseMobilityOrSplitGrid(
  grid: string[][],
  title: string
): ParsedMobilityCandidate {
  const items: MobilityProtocolItem[] = [];
  let weeklySplitMap = ['', '', '', '', '', '', ''];
  let isSplit = false;

  const splitHeaderIdx = grid.findIndex((r) =>
    r.some((c) => c.trim() === 'סידור' || c.trim().toLowerCase() === 'split')
  );

  if (splitHeaderIdx >= 0) {
    isSplit = true;
    const hdr = grid[splitHeaderIdx];
    const splitCol = hdr.findIndex((c) => c.trim() === 'סידור' || c.trim().toLowerCase() === 'split');
    const catCol = hdr.findIndex((c, idx) => idx > splitCol && isCategoryHeader(c));
    const detCol = hdr.findIndex((c, idx) => idx > splitCol && isDetailsHeader(c));
    const sunCol = hdr.findIndex((c) => c.trim() === 'ראשון' || c.trim().toLowerCase() === 'sunday');

    if (sunCol >= 0) {
      const mapRow1 = grid[splitHeaderIdx + 1] || [];
      const mapRow2 = grid[splitHeaderIdx + 2] || [];
      weeklySplitMap = Array.from({ length: 7 }, (_, i) =>
        [mapRow1[sunCol + i], mapRow2[sunCol + i]].filter(Boolean).join(' + ')
      );
    }

    for (let i = splitHeaderIdx + 1; i < grid.length; i += 1) {
      const r = grid[i];
      const cVal = (r[catCol >= 0 ? catCol : splitCol + 1] || '').trim();
      const dVal = (r[detCol >= 0 ? detCol : splitCol + 2] || '').trim();
      const sCode = (r[splitCol] || '').trim();
      if (cVal === 'סוג האימון') break;
      if (cVal || dVal) {
        items.push({
          id: createId('mob'),
          splitCode: sCode.slice(0, 16),
          category: cVal.slice(0, 120),
          details: dVal.slice(0, 800),
        });
      }
    }
  } else {
    // Standard 2-column mobility protocol: תרגיל | פירוט
    const startRow =
      grid.length > 0 && (isCategoryHeader(grid[0][0] || '') || (grid[0][0] || '') === 'תרגיל')
        ? 1
        : 0;
    for (let i = startRow; i < grid.length; i += 1) {
      const r = grid[i];
      const name = (r[0] || '').trim();
      const desc = (r[1] || '').trim();
      if (!name && !desc) continue;
      items.push({
        id: createId('mob'),
        splitCode: '',
        category: name.slice(0, 120),
        details: desc.slice(0, 800),
      });
    }
  }

  return {
    title: title.slice(0, 120),
    protocolType: isSplit ? 'split_template' : 'mobility',
    items: items.slice(0, 40),
    weeklySplitMap,
    notes: '',
  };
}

export function parseSeasonStaffGrid(grid: string[][]): ParsedSeasonStaffCandidate {
  const staff: ParsedSeasonStaffCandidate['staff'] = [];
  const milestones: ParsedSeasonStaffCandidate['milestones'] = [];

  const phaseMap: Array<{ key: string; tag: SeasonPhaseTag }> = [
    { key: 'תחרות', tag: 'competition' },
    { key: 'כוח בסיס', tag: 'base_strength' },
    { key: 'כוח מקסימלי', tag: 'max_strength' },
    { key: 'כוח מתפרץ', tag: 'power' },
    { key: 'סיבולת בסיס', tag: 'base_endurance' },
    { key: 'סיבולת מסלולים', tag: 'route_endurance' },
    { key: 'אינטרוול אינטנסיבי', tag: 'high_intensity_interval' },
    { key: 'טיפול', tag: 'treatment' },
    { key: 'דילואוד', tag: 'deload' },
  ];

  for (const row of grid) {
    for (const cell of row) {
      const val = cell.trim();
      if (!val || isUnnamedHeader(val)) continue;
      if (
        val.includes('רופא') ||
        val.includes('WADA') ||
        val.includes('תזונה') ||
        val.includes('משלחת')
      ) {
        const parts = val.split('-').map((p) => p.trim());
        const name = parts[0] || val;
        const roleLabel = parts.slice(1).join(' - ') || val;
        let roleCategory: StaffRoleCategory = 'other';
        if (val.includes('רופא')) roleCategory = 'medical';
        else if (val.includes('WADA')) roleCategory = 'wada';
        else if (val.includes('תזונה')) roleCategory = 'nutrition';
        else if (val.includes('משלחת')) roleCategory = 'delegation';

        staff.push({
          name: name.slice(0, 80),
          roleCategory,
          roleLabel: roleLabel.slice(0, 80),
          contactInfo: '',
          notes: val.slice(0, 600),
        });
      } else {
        const matchedPhase = phaseMap.find((p) => val.includes(p.key));
        if (matchedPhase && val.length <= 60) {
          milestones.push({
            title: val,
            date: todayIso(),
            phaseTag: matchedPhase.tag,
            category: matchedPhase.tag === 'competition' ? 'WC / Comp' : 'Mesocycle Phase',
            notes: '',
          });
        }
      }
    }
  }

  return { staff, milestones };
}

export function classifyAndParseGrid(
  rawGrid: string[][],
  sheetName: string,
  sourceFileName: string
): DetectedSheetItem[] {
  const grid = rawGrid
    .map((row) => row.map((c) => String(c ?? '').trim()))
    .filter((row) => row.some((c) => c.length > 0));

  if (grid.length === 0) return [];

  const flatText = grid.map((r) => r.join(' ')).join('\n');
  const suggestedAthlete = extractAthleteHint(sourceFileName, sheetName);

  // 1. Dated Weekly Calendar? (ראשון..שבת + dates)
  if (grid.some((r) => isDayHeaderRow(r)) && grid.some((r) => r.some((c) => normalizeDateToken(c) !== null))) {
    const calendarWeeks = parseWeeklyCalendarGrid(grid, sheetName);
    if (calendarWeeks.length > 0) {
      return [
        {
          id: createId('imp'),
          sheetName,
          sourceFileName,
          detectedKind: 'weekly_calendar',
          suggestedAthleteName: suggestedAthlete,
          rawGrid: grid,
          calendarWeeks,
          matrixSheet: null,
          dossier: null,
          mobility: null,
          seasonStaff: null,
        },
      ];
    }
  }

  // 2. Master Split Template with multiple named athlete sections (e.g. נבחרת צעירה - כוח.csv)
  const hasSplitKeyword = flatText.includes('סידור') && (flatText.includes('כללי') || flatText.includes('ראשון'));
  if (hasSplitKeyword) {
    const mobility = parseMobilityOrSplitGrid(grid, sheetName);
    const items: DetectedSheetItem[] = [
      {
        id: createId('imp'),
        sheetName,
        sourceFileName,
        detectedKind: 'split_template',
        suggestedAthleteName: suggestedAthlete,
        rawGrid: grid,
        calendarWeeks: [],
        matrixSheet: null,
        dossier: null,
        mobility,
        seasonStaff: null,
      },
    ];
    return items;
  }

  // 3. Structured Athlete Dossier / Intake / Post-Trip Debrief
  const hasDossierMarkers =
    flatText.includes('רקע:') ||
    flatText.includes('רקע כללי:') ||
    flatText.includes('פציעות:') ||
    flatText.includes('פציעה') ||
    flatText.includes('תדירות + זמינות') ||
    flatText.includes('מסקנות להמשך') ||
    (flatText.includes('מטרות:') && (grid[0]?.length || 0) <= 2) ||
    sheetName.includes('פגישה') ||
    sourceFileName.includes('פגישה');
  if (hasDossierMarkers) {
    const dossier = parseDossierGrid(grid, sheetName);
    return [
      {
        id: createId('imp'),
        sheetName,
        sourceFileName,
        detectedKind: 'intake_dossier',
        suggestedAthleteName: suggestedAthlete,
        rawGrid: grid,
        calendarWeeks: [],
        matrixSheet: null,
        dossier,
        mobility: null,
        seasonStaff: null,
      },
    ];
  }

  // 4. Season Staff & Periodization Matrix
  const hasSeasonStaff =
    flatText.includes('WADA') ||
    flatText.includes('רופאה') ||
    (flatText.includes('כוח בסיס') && flatText.includes('דילואוד'));
  if (hasSeasonStaff) {
    const seasonStaff = parseSeasonStaffGrid(grid);
    return [
      {
        id: createId('imp'),
        sheetName,
        sourceFileName,
        detectedKind: 'season_staff',
        suggestedAthleteName: suggestedAthlete,
        rawGrid: grid,
        calendarWeeks: [],
        matrixSheet: null,
        dossier: null,
        mobility: null,
        seasonStaff,
      },
    ];
  }

  // 5. Mobility Protocol (2-column תרגיל | פירוט without week columns)
  const header0 = (grid[0]?.[0] || '').trim();
  const header1 = (grid[0]?.[1] || '').trim();
  const isTwoColMobility =
    (header0 === 'תרגיל' || header0.toLowerCase() === 'exercise') &&
    (header1.includes('פירוט') || header1.toLowerCase().includes('detail')) &&
    (grid[0]?.length || 0) <= 2;

  if (isTwoColMobility || sheetName.includes('גמישות') || sourceFileName.includes('גמישות')) {
    const mobility = parseMobilityOrSplitGrid(grid, sheetName);
    return [
      {
        id: createId('imp'),
        sheetName,
        sourceFileName,
        detectedKind: 'mobility_protocol',
        suggestedAthleteName: suggestedAthlete,
        rawGrid: grid,
        calendarWeeks: [],
        matrixSheet: null,
        dossier: null,
        mobility,
        seasonStaff: null,
      },
    ];
  }

  // 6. Default: Training Progression Matrix (classic or dual-column Target + סיכום)
  const matrixSheet = convertGridToTrainingSheet(grid, sheetName);
  if (matrixSheet) {
    return [
      {
        id: createId('imp'),
        sheetName,
        sourceFileName,
        detectedKind: 'training_matrix',
        suggestedAthleteName: suggestedAthlete,
        rawGrid: grid,
        calendarWeeks: [],
        matrixSheet,
        dossier: null,
        mobility: null,
        seasonStaff: null,
      },
    ];
  }

  return [];
}

export async function parseMultiTabImportFiles(files: FileList | File[]): Promise<DetectedSheetItem[]> {
  const results: DetectedSheetItem[] = [];
  const fileArr = Array.from(files);

  for (const file of fileArr) {
    const lower = file.name.toLowerCase();
    const baseName = file.name.replace(/\.(csv|tsv|txt|xlsx|xls)$/i, '');

    if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
      const text = await file.text();
      const grid = parseDelimitedText(text);
      results.push(...classifyAndParseGrid(grid, baseName, file.name));
    } else {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          defval: '',
          raw: false,
        });
        const grid = rawRows.map((row) =>
          Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
        );
        results.push(...classifyAndParseGrid(grid, sheetName, file.name));
      }
    }
  }

  return results;
}

export async function parseExcelFile(file: File): Promise<ParsedSheetCandidate[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = await file.text();
    const grid = parseDelimitedText(text);
    const parsed = convertGridToTrainingSheet(grid, file.name.replace(/\.(csv|tsv|txt)$/i, ''));
    return parsed ? [parsed] : [];
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const results: ParsedSheetCandidate[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: false,
    });
    const grid = rawRows.map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
    );
    const parsed = convertGridToTrainingSheet(grid, sheetName);
    if (parsed) {
      results.push(parsed);
    }
  }

  return results;
}

export function extractExercisesFromDetails(
  category: string,
  details: string,
  targetSets: string
): ExerciseOrRouteItem[] {
  const lines = details
    .split('\n')
    .map((line) => line.trim().replace(/^[-•·*]\s*/, ''))
    .filter(Boolean);

  const cleanTarget = targetSets.trim();
  const setsLabel =
    cleanTarget && cleanTarget !== '-'
      ? /^\d+$/.test(cleanTarget)
        ? `${cleanTarget} sets`
        : cleanTarget
      : '';

  if (lines.length === 0) {
    return category.trim()
      ? [
          {
            id: createId('ex'),
            name: category.trim().slice(0, 100),
            gradeIndex: null,
            setsReps: setsLabel.slice(0, 40),
            attempts: 1,
            sent: true,
          },
        ]
      : [];
  }

  return lines.slice(0, 20).map((line) => ({
    id: createId('ex'),
    name: line.slice(0, 100),
    gradeIndex: null,
    setsReps: setsLabel.slice(0, 40),
    attempts: 1,
    sent: true,
  }));
}

export function exportTrainingSheetToXlsx(
  sheet: TrainingSheet,
  labels: {
    categoryHeader: string;
    detailsHeader: string;
    feedbackHeader?: string;
    notesHeader?: string;
    rtl: boolean;
  }
): void {
  const hasFeedback = Boolean(sheet.hasFeedbackCols);
  const weekCols: string[] = [];
  for (const wl of sheet.weekLabels) {
    weekCols.push(wl);
    if (hasFeedback) weekCols.push(labels.feedbackHeader || 'Feedback');
  }

  const header = [
    labels.categoryHeader,
    labels.detailsHeader,
    ...weekCols,
    ...(sheet.startLabel ? [`(${sheet.startLabel})`] : []),
  ];

  const aoa: string[][] = [
    header,
    ...sheet.rows.map((row) => {
      const cells: string[] = [];
      for (let idx = 0; idx < sheet.weekLabels.length; idx += 1) {
        cells.push(row.weekTargets[idx] ?? '');
        if (hasFeedback) cells.push(row.weekFeedback?.[idx] ?? '');
      }
      if (row.rowNote) cells.push(row.rowNote);
      return [row.category, row.details, ...cells];
    }),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (labels.rtl) {
    ws['!views'] = [{ rightToLeft: true }];
  }
  ws['!cols'] = [
    { wch: 24 },
    { wch: 48 },
    ...weekCols.map(() => ({ wch: 16 })),
    ...(sheet.startLabel ? [{ wch: 24 }] : []),
  ];

  const wb = XLSX.utils.book_new();
  const safeSheetName = (sheet.title || 'Training Plan').slice(0, 31).replace(/[\\/*?:[\]]/g, '');
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName || 'Training Plan');
  const fileName = `${(sheet.title || 'training-sheet').replace(/[^\w\u0590-\u05FF-]+/g, '_')}.xlsx`;
  XLSX.writeFile(wb, fileName);
}
