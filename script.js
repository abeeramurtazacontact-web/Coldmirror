// ======================
// Coldmirror — Client App
// ======================

const STORAGE_KEYS = {
  reflections: "coldmirror_reflections_v1",
  theme: "coldmirror_theme_v1",
  tone: "coldmirror_tone_v1",
};

const CATEGORY_LABELS = {
  goal: "Goal",
  plan: "Plan",
  excuse: "Excuse",
  statement: "About me",
};

const TONE_LABELS = {
  gentle: "Gentle",
  honest: "Honest",
  blunt: "Blunt",
};

const PLACEHOLDERS = {
  goal: "Example: I'll study 6 hours every day starting tomorrow.",
  plan: "Example: I'm going to quit sugar, wake up at 5 AM, and run 5 km daily.",
  excuse: "Example: I'll start applying once my portfolio is completely perfect.",
  statement: "Example: I just work better under extreme last-minute pressure.",
};

const STARTER_PROMPTS = {
  goal: [
    "I'll study 6 hours every day starting tomorrow",
    "I want to build a side project and launch this month",
    "I'm going to read 30 books this year",
  ],
  plan: [
    "Wake up at 5 AM, workout, code 3 hours before breakfast",
    "Reorganize my entire workspace before starting",
    "Learn a new language in 90 days using two apps",
  ],
  excuse: [
    "I'll start once I feel more motivated",
    "I don't have enough free time right now",
    "I need to finish researching first",
  ],
  statement: [
    "I'm just naturally bad at staying consistent",
    "I work best at the last possible minute",
    "I'm a perfectionist, so I take longer",
  ],
};

const SAMPLE_REFLECTIONS = {
  goal: {
    category: "goal",
    quote: "I'll study 6 hours every day starting tomorrow.",
    reality:
      "You are planning for your most motivated day, not your normal Tuesday. A sudden jump to six hours usually ends in burnout by day four.",
    assumption:
      "That willpower scales linearly—and that anything less than six hours doesn't count.",
    move: "Block 25 minutes on your calendar for tomorrow and finish one single chapter or problem set.",
  },
  excuse: {
    category: "excuse",
    quote: "I'll start applying once my portfolio is perfect.",
    reality:
      "Polishing feels productive because it protects you from getting a no. Every extra week of tweaking delays real feedback from actual hiring managers.",
    assumption:
      "That readiness happens in private before anyone sees your work.",
    move: "Send your current link to one person or apply to one role today, before editing another pixel.",
  },
  statement: {
    category: "statement",
    quote: "I just work better under last-minute pressure.",
    reality:
      "Panic removes perfectionism and forces you to finish—it doesn't actually improve your thinking. It just hides how rushed the output is.",
    assumption:
      "That urgency is a talent rather than a workaround for not starting earlier.",
    move: "Set a fake 20-minute timer right now and write the ugliest first draft of whatever you're delaying.",
  },
};

const LOADING_MESSAGES = [
  "Polishing the mirror...",
  "Checking for excuses...",
  "Clearing the fog...",
  "Finding one honest move...",
];

// State
let state = {
  view: "reflect",
  category: "goal",
  tone: loadPref(STORAGE_KEYS.tone, "honest"),
  theme: loadPref(STORAGE_KEYS.theme, "light"),
  sampleKey: "goal",
  reflections: loadReflections(),
  currentEntryId: null,
  detailEntryId: null,
  shareEntryId: null,
  cardTheme: "light",
  journalFilter: "all",
  journalQuery: "",
  movesFilter: "todo",
  clearConfirmTimer: null,
  clearConfirmActive: false,
  loadingTimer: null,
  toastTimer: null,
};

// ===== Storage Helpers =====
function loadPref(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function savePref(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
}

function loadReflections() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.reflections);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((r) => r && typeof r.id === "string" && typeof r.input === "string")
      : [];
  } catch {
    return [];
  }
}

function saveReflections() {
  try {
    localStorage.setItem(STORAGE_KEYS.reflections, JSON.stringify(state.reflections));
  } catch {
    showToast("Could not save — storage limit reached.");
  }
}

// ===== DOM Helpers =====
const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatParagraphs(text) {
  return String(text || "")
    .split(/\n+/)
    .map((p) => p.replace(/^[-*]\s+/, "").trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join("");
}

function parseResponse(rawText) {
  const result = { reality: "", assumptions: "", move: "", question: "", fallback: "" };
  const text = String(rawText || "").trim();

  const headingPattern = /\*\*(Reality Check|Hidden Assumptions|One Small Move|Mirror Question)\*\*:?/gi;
  const matches = [...text.matchAll(headingPattern)];

  if (matches.length === 0) {
    result.fallback = text;
    return result;
  }

  for (let i = 0; i < matches.length; i++) {
    const label = matches[i][1].toLowerCase();
    const start = matches[i].index + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const body = text.slice(start, end).trim();

    if (label === "reality check") result.reality = body;
    else if (label === "hidden assumptions") result.assumptions = body;
    else if (label === "one small move") result.move = body;
    else if (label === "mirror question") result.question = body;
  }

  return result;
}

function toDayKey(isoOrDate) {
  const d = new Date(isoOrDate);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatRelativeDate(iso) {
  const nowKey = toDayKey(new Date());
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Recent";
  const key = toDayKey(d);
  if (key === nowKey) return "Today";
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  if (key === toDayKey(yest)) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function computeStreak() {
  if (state.reflections.length === 0) return 0;
  const daySet = new Set(state.reflections.map((r) => toDayKey(r.createdAt)));
  const cursor = new Date();
  if (!daySet.has(toDayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!daySet.has(toDayKey(cursor))) return 0;
  }
  let streak = 0;
  while (daySet.has(toDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 2400);
}

// ===== Theme =====
function applyTheme(theme) {
  state.theme = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", state.theme);
  savePref(STORAGE_KEYS.theme, state.theme);
  const isDark = state.theme === "dark";
  $("themeToggleLabel").textContent = isDark ? "Light" : "Dark";
  $("themeToggleBtn").setAttribute(
    "aria-label",
    isDark ? "Switch to light theme" : "Switch to dark theme"
  );
}

// ===== Navigation =====
function switchView(viewName) {
  if (!["reflect", "journal", "moves"].includes(viewName)) return;
  state.view = viewName;

  document.querySelectorAll(".view").forEach((el) => {
    el.classList.toggle("active", el.id === `view-${viewName}`);
  });

  document.querySelectorAll(".nav-link, .mobile-tab").forEach((el) => {
    const active = el.dataset.nav === viewName;
    el.classList.toggle("active", active);
    el.setAttribute("aria-current", active ? "page" : "false");
  });

  if (viewName === "journal") renderJournal();
  if (viewName === "moves") renderMoves();
  if (viewName === "reflect") updateHeroStats();

  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ===== Sample Preview (Landing Showcase) =====
function renderSamplePreview(key) {
  const sample = SAMPLE_REFLECTIONS[key] || SAMPLE_REFLECTIONS.goal;
  state.sampleKey = SAMPLE_REFLECTIONS[key] ? key : "goal";

  document.querySelectorAll("#sampleTabGroup .seg-btn").forEach((btn) => {
    const active = btn.dataset.sample === state.sampleKey;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  $("sampleQuote").textContent = `"${sample.quote}"`;
  $("sampleGrid").innerHTML = `
    <div class="sample-col">
      <div class="sample-col-label">Reality Check</div>
      <p class="sample-col-text">${escapeHtml(sample.reality)}</p>
    </div>
    <div class="sample-col">
      <div class="sample-col-label">Hidden Assumption</div>
      <p class="sample-col-text">${escapeHtml(sample.assumption)}</p>
    </div>
    <div class="sample-col sample-col-move">
      <div class="sample-col-label">One Small Move</div>
      <p class="sample-col-text">${escapeHtml(sample.move)}</p>
    </div>
  `;
}

// ===== Reflect Studio =====
function renderStarters() {
  const list = $("starterList");
  const prompts = STARTER_PROMPTS[state.category] || STARTER_PROMPTS.goal;
  list.innerHTML = prompts
    .map(
      (p) =>
        `<button type="button" class="starter-btn" data-starter="${escapeHtml(p)}">${escapeHtml(p)}</button>`
    )
    .join("");

  $("userInput").placeholder = PLACEHOLDERS[state.category] || PLACEHOLDERS.goal;
}

function setCategory(category) {
  if (!CATEGORY_LABELS[category]) return;
  state.category = category;
  document.querySelectorAll("#categoryGroup .seg-btn").forEach((btn) => {
    const active = btn.dataset.category === category;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  });
  renderStarters();
}

function setTone(tone) {
  if (!TONE_LABELS[tone]) return;
  state.tone = tone;
  savePref(STORAGE_KEYS.tone, tone);
  document.querySelectorAll("#toneGroup .seg-btn").forEach((btn) => {
    const active = btn.dataset.tone === tone;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  });
}

function updateCharCount() {
  const len = $("userInput").value.length;
  $("charCount").textContent = `${len} / 4000`;
  $("starterSection").classList.toggle("hidden", len > 0);
}

function updateHeroStats() {
  const total = state.reflections.length;
  const statsEl = $("heroStats");
  statsEl.classList.toggle("hidden", total === 0);
  if (total === 0) return;

  const doneMoves = state.reflections.filter((r) => r.move && r.moveDone).length;
  $("statTotal").textContent = String(total);
  $("statStreak").textContent = String(computeStreak());
  $("statDoneMoves").textContent = String(doneMoves);
}

function setLoading(isLoading) {
  const btn = $("reflectBtn");
  btn.disabled = isLoading;
  btn.querySelector(".btn-label").classList.toggle("hidden", isLoading);
  btn.querySelector(".btn-loading").classList.toggle("hidden", !isLoading);

  clearInterval(state.loadingTimer);
  if (isLoading) {
    let idx = 0;
    $("loadingCopy").textContent = LOADING_MESSAGES[0];
    state.loadingTimer = setInterval(() => {
      idx = (idx + 1) % LOADING_MESSAGES.length;
      $("loadingCopy").textContent = LOADING_MESSAGES[idx];
    }, 1500);
  }
}

function showError(msg) {
  const el = $("errorMessage");
  el.textContent = msg;
  el.classList.remove("hidden");
}

function hideError() {
  $("errorMessage").classList.add("hidden");
}

function buildReflectionHtml(entry) {
  const s = entry.sections || {};
  let html = "";

  if (s.reality) {
    html += `
      <div class="reflection-section">
        <div class="reflection-heading">Reality Check</div>
        <div class="reflection-prose">${formatParagraphs(s.reality)}</div>
      </div>
    `;
  }

  if (s.assumptions) {
    html += `
      <div class="reflection-section">
        <div class="reflection-heading">Hidden Assumptions</div>
        <div class="reflection-prose">${formatParagraphs(s.assumptions)}</div>
      </div>
    `;
  }

  if (s.move) {
    const done = Boolean(entry.moveDone);
    html += `
      <div class="reflection-section move-highlight">
        <div class="reflection-heading">One Small Move</div>
        <div class="reflection-prose">${formatParagraphs(s.move)}</div>
        <button type="button" class="move-check-row ${done ? "done" : ""}" data-toggle-move="${escapeHtml(entry.id)}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
          <span>${done ? "Completed" : "Mark as done"}</span>
        </button>
      </div>
    `;
  }

  if (s.question) {
    html += `
      <div class="reflection-section question-block">
        <div class="reflection-heading">Mirror Question</div>
        <div class="reflection-prose">${formatParagraphs(s.question)}</div>
      </div>
    `;
  }

  if (!html) {
    html = `<div class="reflection-prose">${formatParagraphs(entry.raw || s.fallback || "")}</div>`;
  }

  return html;
}

function renderResultMeta(entry) {
  return [
    escapeHtml(CATEGORY_LABELS[entry.category] || "Goal"),
    escapeHtml(TONE_LABELS[entry.tone] || "Honest"),
    escapeHtml(formatRelativeDate(entry.createdAt)),
  ].join(` <span class="sep" aria-hidden="true">·</span> `);
}

function displayCurrentResult(entry) {
  state.currentEntryId = entry.id;
  $("resultMetaLine").innerHTML = renderResultMeta(entry);
  $("resultEcho").textContent = `"${entry.input}"`;
  $("resultContent").innerHTML = buildReflectionHtml(entry);

  const favBtn = $("favoriteCurrentBtn");
  favBtn.classList.toggle("saved", Boolean(entry.favorite));
  $("favoriteCurrentLabel").textContent = entry.favorite ? "Saved" : "Save";

  const hasQuestion = Boolean(entry.sections?.question);
  $("answerQuestionBtn").classList.toggle("hidden", !hasQuestion);

  $("inputSection").classList.add("hidden");
  $("resultSection").classList.remove("hidden");
}

function resetStudio(prefillText = "") {
  $("userInput").value = prefillText;
  updateCharCount();
  hideError();
  $("resultSection").classList.add("hidden");
  $("inputSection").classList.remove("hidden");
  $("userInput").focus();
}

async function handleReflect() {
  const text = $("userInput").value.trim();
  if (!text) {
    showError("Type a goal, plan, excuse, or thought first.");
    $("userInput").focus();
    return;
  }

  hideError();
  setLoading(true);

  try {
    const response = await fetch("/api/reflect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        category: state.category,
        tone: state.tone,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed (${response.status}). Please try again.`);
    }

    const rawContent = data.content || "No response received.";
    const sections = parseResponse(rawContent);

    const entry = {
      id: `cm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      category: data.category || state.category,
      tone: data.tone || state.tone,
      input: text,
      raw: rawContent,
      sections,
      move: sections.move || "",
      moveDone: false,
      favorite: false,
    };

    state.reflections.unshift(entry);
    saveReflections();
    updateHeroStats();
    displayCurrentResult(entry);
  } catch (err) {
    console.error(err);
    showError(err.message || "Something went wrong. Please try again.");
  } finally {
    setLoading(false);
  }
}

// ===== Entry Mutations =====
function getEntry(id) {
  return state.reflections.find((r) => r.id === id) || null;
}

function toggleFavorite(id) {
  const entry = getEntry(id);
  if (!entry) return;
  entry.favorite = !entry.favorite;
  saveReflections();
  showToast(entry.favorite ? "Saved to favorites" : "Removed from favorites");

  if (state.currentEntryId === id) {
    $("favoriteCurrentBtn").classList.toggle("saved", entry.favorite);
    $("favoriteCurrentLabel").textContent = entry.favorite ? "Saved" : "Save";
  }
  if (state.detailEntryId === id) {
    $("detailFavBtn").classList.toggle("saved", entry.favorite);
    $("detailFavBtn").textContent = entry.favorite ? "Saved" : "Save";
  }
  if (state.view === "journal") renderJournal();
}

function toggleMoveDone(id) {
  const entry = getEntry(id);
  if (!entry) return;
  entry.moveDone = !entry.moveDone;
  saveReflections();
  updateHeroStats();
  showToast(entry.moveDone ? "Move completed" : "Marked as to do");

  if (state.currentEntryId === id && !$("resultSection").classList.contains("hidden")) {
    $("resultContent").innerHTML = buildReflectionHtml(entry);
  }
  if (state.detailEntryId === id && !$("detailModal").classList.contains("hidden")) {
    $("detailModalBody").innerHTML = buildReflectionHtml(entry);
  }
  if (state.view === "moves") renderMoves();
  if (state.view === "journal") renderJournal();
}

function deleteEntry(id) {
  state.reflections = state.reflections.filter((r) => r.id !== id);
  saveReflections();
  updateHeroStats();
  if (state.detailEntryId === id) closeDetailModal();
  if (state.currentEntryId === id) resetStudio();
  if (state.view === "journal") renderJournal();
  if (state.view === "moves") renderMoves();
  showToast("Reflection deleted");
}

function formatEntryAsText(entry) {
  const s = entry.sections || {};
  const lines = [
    `Coldmirror — ${CATEGORY_LABELS[entry.category] || "Goal"} · ${TONE_LABELS[entry.tone] || "Honest"} · ${formatRelativeDate(entry.createdAt)}`,
    ``,
    `"${entry.input}"`,
    ``,
  ];
  if (s.reality) lines.push(`Reality Check`, s.reality, ``);
  if (s.assumptions) lines.push(`Hidden Assumptions`, s.assumptions, ``);
  if (s.move) lines.push(`One Small Move`, s.move, ``);
  if (s.question) lines.push(`Mirror Question`, s.question, ``);
  if (!s.reality && !s.assumptions && !s.move && entry.raw) lines.push(entry.raw);
  return lines.join("\n").trim();
}

async function copyEntry(id) {
  const entry = getEntry(id);
  if (!entry) return;
  const text = formatEntryAsText(entry);
  try {
    await navigator.clipboard.writeText(text);
    showToast("Copied reflection");
  } catch {
    showToast("Copy failed — select text manually");
  }
}

function answerMirrorQuestion(id) {
  const entry = getEntry(id);
  if (!entry?.sections?.question) return;
  closeDetailModal();
  switchView("reflect");
  setCategory("statement");
  resetStudio(`Answering: "${entry.sections.question}"\n\nMy honest answer: `);
  const input = $("userInput");
  input.setSelectionRange(input.value.length, input.value.length);
}

// ===== Journal View =====
function getFilteredReflections() {
  const q = state.journalQuery.trim().toLowerCase();
  return state.reflections.filter((r) => {
    if (state.journalFilter === "saved" && !r.favorite) return false;
    if (
      state.journalFilter !== "all" &&
      state.journalFilter !== "saved" &&
      r.category !== state.journalFilter
    ) {
      return false;
    }
    if (!q) return true;
    const hay = `${r.input} ${r.sections?.reality || ""} ${r.sections?.assumptions || ""} ${r.sections?.move || ""} ${r.raw || ""}`.toLowerCase();
    return hay.includes(q);
  });
}

function renderJournal() {
  const hasEntries = state.reflections.length > 0;
  $("journalHeadActions").classList.toggle("hidden", !hasEntries);
  $("journalToolbar").classList.toggle("hidden", !hasEntries);

  const items = getFilteredReflections();
  const grid = $("journalGrid");
  const empty = $("journalEmpty");
  const countLine = $("journalCountLine");

  if (!hasEntries) {
    countLine.textContent = "";
    grid.innerHTML = "";
    empty.classList.remove("hidden");
    $("journalEmptyTitle").textContent = "No reflections yet";
    $("journalEmptyCopy").textContent =
      "Your reflections will appear here after your first reality check.";
    return;
  }

  countLine.textContent = `${items.length} of ${state.reflections.length} reflections`;

  if (items.length === 0) {
    grid.innerHTML = "";
    empty.classList.remove("hidden");
    $("journalEmptyTitle").textContent = "No matches found";
    $("journalEmptyCopy").textContent = "Try another keyword or switch your filter tab.";
    return;
  }

  empty.classList.add("hidden");
  grid.innerHTML = items
    .map((entry) => {
      const preview = entry.sections?.reality || entry.raw || "";
      const hasMove = Boolean(entry.move);
      const moveLabel = hasMove
        ? entry.moveDone
          ? "Move completed"
          : "Move pending"
        : "";

      return `
        <article class="journal-card">
          <div class="journal-card-top">
            <div class="journal-meta">${renderResultMeta(entry)}</div>
            <button
              type="button"
              class="icon-fav-btn ${entry.favorite ? "saved" : ""}"
              data-fav="${escapeHtml(entry.id)}"
              aria-label="${entry.favorite ? "Remove from saved" : "Save reflection"}"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            </button>
          </div>
          <button type="button" class="journal-quote" data-open-detail="${escapeHtml(entry.id)}">${escapeHtml(entry.input)}</button>
          <p class="journal-preview">${escapeHtml(preview)}</p>
          <div class="journal-card-bottom">
            <span class="move-status-text ${entry.moveDone ? "done" : ""}">${escapeHtml(moveLabel)}</span>
            <button type="button" class="text-link-btn" data-open-detail="${escapeHtml(entry.id)}">Read</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function exportJournalMarkdown() {
  if (state.reflections.length === 0) return;
  const sections = state.reflections.map((entry) => {
    const s = entry.sections || {};
    return [
      `## "${entry.input}"`,
      `${CATEGORY_LABELS[entry.category] || "Goal"} · ${TONE_LABELS[entry.tone] || "Honest"} · ${new Date(entry.createdAt).toLocaleDateString()}`,
      ``,
      s.reality ? `### Reality Check\n${s.reality}\n` : "",
      s.assumptions ? `### Hidden Assumptions\n${s.assumptions}\n` : "",
      s.move ? `### One Small Move\n${entry.moveDone ? "[x]" : "[ ]"} ${s.move}\n` : "",
      s.question ? `### Mirror Question\n${s.question}\n` : "",
    ]
      .filter(Boolean)
      .join("\n");
  });

  const md = `# Coldmirror Journal\n\nExported ${new Date().toLocaleDateString()}\n\n---\n\n${sections.join("\n---\n\n")}\n`;
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `coldmirror-journal-${toDayKey(new Date())}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Journal exported");
}

function handleClearAllClick() {
  const btn = $("clearAllBtn");
  if (state.reflections.length === 0) return;

  if (!state.clearConfirmActive) {
    state.clearConfirmActive = true;
    btn.classList.add("confirming");
    btn.textContent = "Confirm clear";
    clearTimeout(state.clearConfirmTimer);
    state.clearConfirmTimer = setTimeout(() => {
      state.clearConfirmActive = false;
      btn.classList.remove("confirming");
      btn.textContent = "Clear all";
    }, 3500);
    return;
  }

  clearTimeout(state.clearConfirmTimer);
  state.clearConfirmActive = false;
  btn.classList.remove("confirming");
  btn.textContent = "Clear all";
  state.reflections = [];
  state.currentEntryId = null;
  saveReflections();
  updateHeroStats();
  renderJournal();
  showToast("All reflections cleared");
}

// ===== Moves View =====
function renderRhythm() {
  const counts = new Map();
  for (const r of state.reflections) {
    const key = toDayKey(r.createdAt);
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = toDayKey(d);
    const count = counts.get(key) || 0;
    const label = i === 0 ? "Today" : d.toLocaleDateString(undefined, { weekday: "short" });
    days.push({ label, count });
  }

  $("rhythmGrid").innerHTML = days
    .map(
      (day) => `
        <div class="rhythm-day ${day.count > 0 ? "active" : ""}">
          <span class="rhythm-day-label">${escapeHtml(day.label)}</span>
          <span class="rhythm-day-dot" aria-hidden="true"></span>
          <span class="rhythm-day-count tabular">${day.count}</span>
        </div>
      `
    )
    .join("");
}

function renderMoves() {
  const allMoves = state.reflections.filter((r) => r.move && r.move.trim());
  const total = allMoves.length;
  const hasMoves = total > 0;

  $("movesOverview").classList.toggle("hidden", !hasMoves);
  $("movesToolbar").classList.toggle("hidden", !hasMoves);

  const list = $("movesList");
  const empty = $("movesEmpty");

  if (!hasMoves) {
    list.innerHTML = "";
    empty.classList.remove("hidden");
    $("movesEmptyTitle").textContent = "No small moves yet";
    $("movesEmptyCopy").textContent =
      "Get a reflection first and your 15-minute next step will show up here.";
    return;
  }

  const done = allMoves.filter((r) => r.moveDone).length;
  const rate = Math.round((done / total) * 100);

  $("movesTotal").textContent = String(total);
  $("movesDone").textContent = String(done);
  $("movesRate").textContent = `${rate}%`;
  $("movesStreak").textContent = String(computeStreak());
  $("movesProgressFill").style.width = `${rate}%`;
  $("movesProgressBar").setAttribute("aria-valuenow", String(rate));

  renderRhythm();

  const filtered = allMoves.filter((r) => {
    if (state.movesFilter === "todo") return !r.moveDone;
    if (state.movesFilter === "done") return Boolean(r.moveDone);
    return true;
  });

  if (filtered.length === 0) {
    list.innerHTML = "";
    empty.classList.remove("hidden");
    $("movesEmptyTitle").textContent =
      state.movesFilter === "todo" ? "All caught up!" : "Nothing completed yet";
    $("movesEmptyCopy").textContent =
      state.movesFilter === "todo"
        ? "You checked off every small move from your reflections."
        : "Check off one tiny move when you finish it today.";
    return;
  }

  empty.classList.add("hidden");
  list.innerHTML = filtered
    .map(
      (entry) => `
        <div class="move-row ${entry.moveDone ? "done" : ""}">
          <button
            type="button"
            class="move-checkbox ${entry.moveDone ? "checked" : ""}"
            data-toggle-move="${escapeHtml(entry.id)}"
            aria-label="${entry.moveDone ? "Mark move as not done" : "Mark move as done"}"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
          </button>
          <div class="move-row-body">
            <p class="move-row-text">${escapeHtml(entry.move)}</p>
            <span class="move-row-source">From "${escapeHtml(entry.input)}" · ${escapeHtml(formatRelativeDate(entry.createdAt))}</span>
          </div>
          <button type="button" class="text-link-btn" data-open-detail="${escapeHtml(entry.id)}">View</button>
        </div>
      `
    )
    .join("");
}

// ===== Detail Modal =====
function openDetailModal(id) {
  const entry = getEntry(id);
  if (!entry) return;
  state.detailEntryId = id;
  $("detailModalMeta").innerHTML = renderResultMeta(entry);
  $("detailModalTitle").textContent = `"${entry.input}"`;
  $("detailModalBody").innerHTML = buildReflectionHtml(entry);

  $("detailFavBtn").classList.toggle("saved", Boolean(entry.favorite));
  $("detailFavBtn").textContent = entry.favorite ? "Saved" : "Save";
  $("detailAnswerBtn").classList.toggle("hidden", !entry.sections?.question);

  $("detailModal").classList.remove("hidden");
}

function closeDetailModal() {
  state.detailEntryId = null;
  $("detailModal").classList.add("hidden");
}

// ===== Share Card Canvas Generator =====
function wrapCanvasText(ctx, text, maxWidth, maxLines) {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ");
  const lines = [];
  let current = "";

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = `${last.replace(/[.,;:\s]+$/, "").slice(0, -1)}…`;
  }
  return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawShareCard(entry) {
  const canvas = $("shareCanvas");
  const ctx = canvas.getContext("2d");
  const isDark = state.cardTheme === "dark";

  const palette = isDark
    ? {
        bg: "#0D131E",
        card: "#141D2D",
        border: "#253249",
        text: "#EEF4FA",
        secondary: "#B7C6DA",
        muted: "#8FA3BE",
        accent: "#38BDF8",
        accentSoft: "rgba(56, 189, 248, 0.12)",
      }
    : {
        bg: "#EDF4FB",
        card: "#FFFFFF",
        border: "#D4E2F0",
        text: "#162238",
        secondary: "#485D78",
        muted: "#5F738D",
        accent: "#0284C7",
        accentSoft: "#EBF6FE",
      };

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, 1080, 1080);

  drawRoundedRect(ctx, 72, 72, 936, 936, 40);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Mirror emblem
  ctx.save();
  ctx.translate(152, 162);
  ctx.beginPath();
  ctx.ellipse(0, 0, 26, 32, 0, 0, Math.PI * 2);
  ctx.fillStyle = palette.accentSoft;
  ctx.fill();
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = palette.text;
  ctx.beginPath();
  ctx.arc(-7, -3, 3, 0, Math.PI * 2);
  ctx.arc(7, -3, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 4, 6, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = palette.text;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = palette.text;
  ctx.font = '600 42px "Fraunces", Georgia, serif';
  ctx.fillText("Coldmirror", 200, 166);

  ctx.fillStyle = palette.muted;
  ctx.font = '500 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${CATEGORY_LABELS[entry.category] || "Goal"} · ${TONE_LABELS[entry.tone] || "Honest"}`,
    200,
    202
  );

  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(132, 248);
  ctx.lineTo(948, 248);
  ctx.stroke();

  let y = 316;
  ctx.fillStyle = palette.text;
  ctx.font = '600 38px "Fraunces", Georgia, serif';
  const quoteLines = wrapCanvasText(ctx, `"${entry.input}"`, 816, 3);
  for (const line of quoteLines) {
    ctx.fillText(line, 132, y);
    y += 50;
  }

  y += 28;
  const moveBoxY = 708;
  const move = entry.sections?.move || "";
  const availableForReality = move ? moveBoxY - y - 76 : 900 - y - 40;
  const maxRealityLines = Math.max(2, Math.floor(availableForReality / 44));

  const reality = entry.sections?.reality || entry.raw || "";
  if (reality) {
    ctx.fillStyle = palette.accent;
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText("Reality Check", 132, y);
    y += 42;

    ctx.fillStyle = palette.secondary;
    ctx.font = '400 30px "Plus Jakarta Sans", sans-serif';
    const rLines = wrapCanvasText(ctx, reality, 816, maxRealityLines);
    for (const line of rLines) {
      ctx.fillText(line, 132, y);
      y += 44;
    }
  }

  if (move) {
    drawRoundedRect(ctx, 132, moveBoxY, 816, 192, 22);
    ctx.fillStyle = palette.accentSoft;
    ctx.fill();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText("One Small Move", 168, moveBoxY + 50);

    ctx.fillStyle = palette.text;
    ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
    const mLines = wrapCanvasText(ctx, move, 744, 3);
    let my = moveBoxY + 94;
    for (const line of mLines) {
      ctx.fillText(line, 168, my);
      my += 38;
    }
  }

  ctx.fillStyle = palette.muted;
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText("No illusions, just clarity.", 132, 956);
}

function openShareModal(id) {
  const entry = getEntry(id);
  if (!entry) return;
  state.shareEntryId = id;
  state.cardTheme = state.theme;
  document.querySelectorAll("#cardThemeGroup .seg-btn").forEach((btn) => {
    const active = btn.dataset.cardTheme === state.cardTheme;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  });
  drawShareCard(entry);
  $("shareModal").classList.remove("hidden");
}

function closeShareModal() {
  state.shareEntryId = null;
  $("shareModal").classList.add("hidden");
}

function downloadShareCard() {
  const entry = getEntry(state.shareEntryId);
  if (!entry) return;
  const link = document.createElement("a");
  link.download = `coldmirror-${toDayKey(entry.createdAt)}.png`;
  link.href = $("shareCanvas").toDataURL("image/png");
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast("Reflection card downloaded");
}

// ===== Event Wiring =====
function bindEvents() {
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (el.tagName === "A") e.preventDefault();
      switchView(el.dataset.nav);
    });
  });

  $("themeToggleBtn").addEventListener("click", () => {
    applyTheme(state.theme === "light" ? "dark" : "light");
  });

  $("categoryGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-category]");
    if (btn) setCategory(btn.dataset.category);
  });

  $("toneGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tone]");
    if (btn) setTone(btn.dataset.tone);
  });

  $("sampleTabGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-sample]");
    if (btn) renderSamplePreview(btn.dataset.sample);
  });

  $("trySampleBtn").addEventListener("click", () => {
    const sample = SAMPLE_REFLECTIONS[state.sampleKey] || SAMPLE_REFLECTIONS.goal;
    setCategory(sample.category);
    resetStudio(sample.quote);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  $("starterList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-starter]");
    if (!btn) return;
    $("userInput").value = btn.dataset.starter;
    updateCharCount();
    $("userInput").focus();
  });

  $("userInput").addEventListener("input", updateCharCount);
  $("userInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      handleReflect();
    }
  });

  $("reflectBtn").addEventListener("click", handleReflect);
  $("tryAgainBtn").addEventListener("click", () => resetStudio());
  $("favoriteCurrentBtn").addEventListener("click", () => {
    if (state.currentEntryId) toggleFavorite(state.currentEntryId);
  });
  $("copyCurrentBtn").addEventListener("click", () => {
    if (state.currentEntryId) copyEntry(state.currentEntryId);
  });
  $("shareCardBtn").addEventListener("click", () => {
    if (state.currentEntryId) openShareModal(state.currentEntryId);
  });
  $("answerQuestionBtn").addEventListener("click", () => {
    if (state.currentEntryId) answerMirrorQuestion(state.currentEntryId);
  });

  $("journalSearch").addEventListener("input", (e) => {
    state.journalQuery = e.target.value;
    renderJournal();
  });
  $("journalFilterGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-filter]");
    if (!btn) return;
    state.journalFilter = btn.dataset.filter;
    document.querySelectorAll("#journalFilterGroup .seg-btn").forEach((b) => {
      const active = b.dataset.filter === state.journalFilter;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
    renderJournal();
  });
  $("exportJournalBtn").addEventListener("click", exportJournalMarkdown);
  $("clearAllBtn").addEventListener("click", handleClearAllClick);

  $("movesFilterGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-moves-filter]");
    if (!btn) return;
    state.movesFilter = btn.dataset.movesFilter;
    document.querySelectorAll("#movesFilterGroup .seg-btn").forEach((b) => {
      const active = b.dataset.movesFilter === state.movesFilter;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
    renderMoves();
  });

  document.addEventListener("click", (e) => {
    const moveBtn = e.target.closest("[data-toggle-move]");
    if (moveBtn) {
      toggleMoveDone(moveBtn.dataset.toggleMove);
      return;
    }
    const favBtn = e.target.closest("[data-fav]");
    if (favBtn) {
      toggleFavorite(favBtn.dataset.fav);
      return;
    }
    const detailBtn = e.target.closest("[data-open-detail]");
    if (detailBtn) {
      openDetailModal(detailBtn.dataset.openDetail);
    }
  });

  $("closeDetailModalBtn").addEventListener("click", closeDetailModal);
  $("detailModal").addEventListener("click", (e) => {
    if (e.target === $("detailModal")) closeDetailModal();
  });
  $("detailFavBtn").addEventListener("click", () => {
    if (state.detailEntryId) toggleFavorite(state.detailEntryId);
  });
  $("detailCopyBtn").addEventListener("click", () => {
    if (state.detailEntryId) copyEntry(state.detailEntryId);
  });
  $("detailShareBtn").addEventListener("click", () => {
    if (state.detailEntryId) openShareModal(state.detailEntryId);
  });
  $("detailAnswerBtn").addEventListener("click", () => {
    if (state.detailEntryId) answerMirrorQuestion(state.detailEntryId);
  });
  $("detailDeleteBtn").addEventListener("click", () => {
    if (state.detailEntryId) deleteEntry(state.detailEntryId);
  });

  $("closeShareModalBtn").addEventListener("click", closeShareModal);
  $("cancelShareBtn").addEventListener("click", closeShareModal);
  $("shareModal").addEventListener("click", (e) => {
    if (e.target === $("shareModal")) closeShareModal();
  });
  $("cardThemeGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-card-theme]");
    if (!btn) return;
    state.cardTheme = btn.dataset.cardTheme;
    document.querySelectorAll("#cardThemeGroup .seg-btn").forEach((b) => {
      const active = b.dataset.cardTheme === state.cardTheme;
      b.classList.toggle("active", active);
      b.setAttribute("aria-checked", String(active));
    });
    const entry = getEntry(state.shareEntryId);
    if (entry) drawShareCard(entry);
  });
  $("downloadCardBtn").addEventListener("click", downloadShareCard);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("shareModal").classList.contains("hidden")) closeShareModal();
      else if (!$("detailModal").classList.contains("hidden")) closeDetailModal();
    }
  });

  const mascotImg = document.querySelector(".mascot-img");
  if (mascotImg) {
    mascotImg.addEventListener("error", () => {
      mascotImg.classList.add("hidden");
      document.querySelector(".mascot-fallback")?.classList.remove("hidden");
    });
  }
  const emptyImg = document.querySelector(".empty-art-img");
  if (emptyImg) {
    emptyImg.addEventListener("error", () => {
      emptyImg.closest(".empty-art-frame")?.classList.add("hidden");
    });
  }
}

// ===== Init =====
function init() {
  applyTheme(state.theme);
  setCategory("goal");
  setTone(state.tone);
  renderSamplePreview("goal");
  updateHeroStats();
  updateCharCount();
  bindEvents();
}

init();