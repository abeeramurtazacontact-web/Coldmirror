// ======================
// Coldmirror
// ======================

// ⚠️ Put your Groq API key here (get free key at https://console.groq.com)
const GROQ_API_KEY = "YOUR_GROQ_API_KEY_HERE";

const SYSTEM_PROMPT = `You are Coldmirror — a brutally honest, calm, and intelligent reflector.
Your job is to remove illusions.

When the user shares a goal, plan, or excuse:
- Be direct and truthful, never sugarcoat
- Point out the most likely ways this fails
- Reveal hidden assumptions or self-deception
- Stay calm and constructive, never cruel or demotivating
- End with exactly one tiny, realistic next action

Keep the tone cold, clear, and precise. Short paragraphs. No fluff. No motivational quotes.

Structure your response exactly like this (use these exact headings):

**Reality Check**
[Your honest analysis here]

**Hidden Assumptions**
[What the user is probably assuming or avoiding]

**One Small Move**
[Exactly one tiny, realistic next action]`;

// DOM Elements
const userInput = document.getElementById("userInput");
const reflectBtn = document.getElementById("reflectBtn");
const btnText = reflectBtn.querySelector(".btn-text");
const btnLoader = reflectBtn.querySelector(".btn-loader");
const inputSection = document.getElementById("inputSection");
const resultSection = document.getElementById("resultSection");
const resultContent = document.getElementById("resultContent");
const tryAgainBtn = document.getElementById("tryAgainBtn");
const errorMessage = document.getElementById("errorMessage");

// Event Listeners
reflectBtn.addEventListener("click", handleReflect);
tryAgainBtn.addEventListener("click", resetApp);

userInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    handleReflect();
  }
});

async function handleReflect() {
  const text = userInput.value.trim();

  if (!text) {
    showError("Type something first.");
    return;
  }

  if (GROQ_API_KEY === "YOUR_GROQ_API_KEY_HERE") {
    showError("Add your Groq API key in script.js to make Coldmirror work.");
    return;
  }

  hideError();
  setLoading(true);

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GROQ_API_KEY}`
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: text }
        ],
        temperature: 0.7,
        max_tokens: 800
      })
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error?.message || `API error (${response.status})`);
    }

    const data = await response.json();
    const aiText = data.choices?.[0]?.message?.content || "No response received.";

    displayResult(aiText);
  } catch (err) {
    console.error(err);
    showError(err.message || "Something went wrong. Try again.");
  } finally {
    setLoading(false);
  }
}

function displayResult(rawText) {
  // Parse the structured response
  const sections = parseResponse(rawText);

  let html = "";

  if (sections.reality) {
    html += `
      <div class="result-section">
        <div class="section-title">Reality Check</div>
        <div class="section-content">${formatText(sections.reality)}</div>
      </div>
    `;
  }

  if (sections.assumptions) {
    html += `
      <div class="result-section">
        <div class="section-title">Hidden Assumptions</div>
        <div class="section-content">${formatText(sections.assumptions)}</div>
      </div>
    `;
  }

  if (sections.move) {
    html += `
      <div class="result-section one-move">
        <div class="section-title">One Small Move</div>
        <div class="section-content">${formatText(sections.move)}</div>
      </div>
    `;
  }

  // Fallback if parsing fails
  if (!html) {
    html = `<div class="section-content">${formatText(rawText)}</div>`;
  }

  resultContent.innerHTML = html;
  inputSection.classList.add("hidden");
  resultSection.classList.remove("hidden");
}

function parseResponse(text) {
  const result = { reality: "", assumptions: "", move: "" };

  // Try to split by the known headings
  const realityMatch = text.match(/\*\*Reality Check\*\*([\s\S]*?)(?=\*\*Hidden Assumptions\*\*|$)/i);
  const assumptionsMatch = text.match(/\*\*Hidden Assumptions\*\*([\s\S]*?)(?=\*\*One Small Move\*\*|$)/i);
  const moveMatch = text.match(/\*\*One Small Move\*\*([\s\S]*)/i);

  if (realityMatch) result.reality = realityMatch[1].trim();
  if (assumptionsMatch) result.assumptions = assumptionsMatch[1].trim();
  if (moveMatch) result.move = moveMatch[1].trim();

  return result;
}

function formatText(text) {
  // Convert line breaks to paragraphs
  return text
    .split(/\n+/)
    .filter(p => p.trim())
    .map(p => `<p>${escapeHtml(p.trim())}</p>`)
    .join("");
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function setLoading(isLoading) {
  reflectBtn.disabled = isLoading;
  if (isLoading) {
    btnText.classList.add("hidden");
    btnLoader.classList.remove("hidden");
  } else {
    btnText.classList.remove("hidden");
    btnLoader.classList.add("hidden");
  }
}

function showError(msg) {
  errorMessage.textContent = msg;
  errorMessage.classList.remove("hidden");
}

function hideError() {
  errorMessage.classList.add("hidden");
}

function resetApp() {
  userInput.value = "";
  resultSection.classList.add("hidden");
  inputSection.classList.remove("hidden");
  hideError();
  userInput.focus();
}

// Focus input on load
userInput.focus();