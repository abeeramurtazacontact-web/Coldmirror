import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local .env if present (no extra dependency needed on Node 22+)
const envPath = path.join(__dirname, ".env");
if (typeof process.loadEnvFile === "function" && fs.existsSync(envPath)) {
  try {
    process.loadEnvFile(envPath);
  } catch {
    // Ignore malformed or unreadable .env
  }
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const MAX_INPUT_LENGTH = 4000;

const CATEGORY_GUIDE = {
  goal: "The user is sharing a goal or ambition they want to achieve.",
  plan: "The user is sharing a plan, schedule, or strategy they intend to follow.",
  excuse: "The user is sharing an excuse, hesitation, or reason they are delaying something.",
  statement: "The user is sharing a belief or statement about themselves.",
};

const TONE_GUIDE = {
  gentle:
    "Keep the honesty gentle and calm—kind like a clear-eyed friend who won't lie to you, still completely free of sugarcoating or empty praise.",
  honest:
    "Keep the tone crisp, direct, slightly cool, and grounded—classic Coldmirror clarity without fluff or softness.",
  blunt:
    "Be sharply direct, concise, and uncompromisingly plain-spoken. Cut straight to the flaw and self-deception. Still respectful and constructive, never cruel or insulting.",
};

function buildSystemPrompt(category, tone) {
  const categoryLine = CATEGORY_GUIDE[category] || CATEGORY_GUIDE.goal;
  const toneLine = TONE_GUIDE[tone] || TONE_GUIDE.honest;

  return `You are Coldmirror — an honest, calm, sharp reflection tool.
Your job is to remove illusions while staying constructive.

Context: ${categoryLine}
Tone: ${toneLine}

Rules:
- Never flatter, sugarcoat, or use motivational clichés.
- Point out the most likely way this fails or stalls.
- Expose hidden assumptions, avoidance, or magical thinking.
- Keep paragraphs short, crisp, and easy to read (1-3 sentences per section).
- End with one genuinely tiny action doable in under 15 minutes today.
- Finish with one sharp, honest question the user can sit with.

Structure your response using these exact four headings:

**Reality Check**
[Your direct honest analysis here]

**Hidden Assumptions**
[What the user is likely assuming, overlooking, or avoiding]

**One Small Move**
[Exactly one tiny, concrete action doable in under 15 minutes]

**Mirror Question**
[One sharp, honest question worth answering next]`;
}

const app = express();
app.use(express.json({ limit: "64kb" }));

let geminiClient = null;
function getGeminiClient() {
  if (!geminiClient && process.env.GEMINI_API_KEY) {
    geminiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return geminiClient;
}

async function reflectWithGroq(text, systemPrompt, apiKey) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: text },
      ],
      temperature: 0.65,
      max_tokens: 900,
    }),
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    const message = errData.error?.message || `Groq API error (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || "No response received.";
}

function extractErrorDetails(err) {
  const statusCandidate =
    err?.status ??
    err?.statusCode ??
    err?.data$?.httpMeta?.response?.status ??
    err?.data$?.error?.code;
  const status =
    typeof statusCandidate === "number" && statusCandidate >= 400 && statusCandidate < 600
      ? statusCandidate
      : 500;
  const message =
    err?.data$?.error?.message ||
    err?.error?.message ||
    err?.message ||
    "Something went wrong. Try again.";
  return { status, message: String(message) };
}

async function withRetry(fn, retries = 1) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const { status } = extractErrorDetails(err);
      const isTransient = status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
      if (attempt < retries && isTransient) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
}

async function reflectWithGemini(text, systemPrompt) {
  const ai = getGeminiClient();
  if (!ai) {
    const error = new Error("Gemini API key is not configured on the server.");
    error.status = 503;
    throw error;
  }

  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    input: text,
    system_instruction: systemPrompt,
    generation_config: {
      thinking_level: "low",
    },
    store: false,
  });

  return interaction.output_text || "No response received.";
}

app.post("/api/reflect", async (req, res) => {
  const rawText = req.body?.text;
  if (typeof rawText !== "string") {
    return res.status(400).json({ error: "Type something first." });
  }

  const text = rawText.trim();
  if (!text) {
    return res.status(400).json({ error: "Type something first." });
  }

  if (text.length > MAX_INPUT_LENGTH) {
    return res
      .status(400)
      .json({ error: `Input is too long (max ${MAX_INPUT_LENGTH} characters).` });
  }

  const rawCategory = String(req.body?.category || "goal").toLowerCase();
  const rawTone = String(req.body?.tone || "honest").toLowerCase();
  const category = Object.hasOwn(CATEGORY_GUIDE, rawCategory) ? rawCategory : "goal";
  const tone = Object.hasOwn(TONE_GUIDE, rawTone) ? rawTone : "honest";
  const systemPrompt = buildSystemPrompt(category, tone);

  const groqKey = process.env.GROQ_API_KEY?.trim();
  const hasGroqKey = Boolean(groqKey && groqKey !== "YOUR_GROQ_API_KEY_HERE");
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());

  if (!hasGroqKey && !hasGeminiKey) {
    return res.status(503).json({
      error:
        "No AI API key is set yet. Open Settings > Secrets, add GEMINI_API_KEY (or GROQ_API_KEY), and try again.",
    });
  }

  try {
    const content = await withRetry(() =>
      hasGroqKey
        ? reflectWithGroq(text, systemPrompt, groqKey)
        : reflectWithGemini(text, systemPrompt)
    );

    return res.json({ content, category, tone });
  } catch (err) {
    const { status, message: rawMsg } = extractErrorDetails(err);
    console.warn(`Reflection error [${status}]: ${rawMsg}`);

    let message = "Something went wrong. Please try again in a moment.";
    if (
      status === 403 ||
      rawMsg.includes("PERMISSION_DENIED") ||
      rawMsg.includes("API_KEY_INVALID")
    ) {
      message =
        "The configured API key was rejected. Please verify it in Settings > Secrets and try again.";
    } else if (status === 429 || rawMsg.includes("RESOURCE_EXHAUSTED")) {
      message =
        "Rate limit or quota reached. Wait a moment or check your API key quota in Settings > Secrets.";
    } else if (status === 400) {
      message = rawMsg;
    }

    return res.status(status).json({ error: message });
  }
});

// Explicitly allowlisted static frontend assets so server code/config are never exposed
const PUBLIC_FILES = new Map([
  ["/", { file: "index.html", type: "text/html; charset=utf-8" }],
  ["/index.html", { file: "index.html", type: "text/html; charset=utf-8" }],
  ["/style.css", { file: "style.css", type: "text/css; charset=utf-8" }],
  ["/script.js", { file: "script.js", type: "application/javascript; charset=utf-8" }],
  [
    "/src/assets/images/coldmirror_mascot_1797870397417.jpg",
    {
      file: "src/assets/images/coldmirror_mascot_1797870397417.jpg",
      type: "image/jpeg",
    },
  ],
  [
    "/src/assets/images/coldmirror_journal_empty_1797870398902.jpg",
    {
      file: "src/assets/images/coldmirror_journal_empty_1797870398902.jpg",
      type: "image/jpeg",
    },
  ],
]);

app.use((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(404).json({ error: "Not found" });
  }

  const asset = PUBLIC_FILES.get(req.path);
  if (asset) {
    res.setHeader("Content-Type", asset.type);
    return res.sendFile(path.join(__dirname, asset.file));
  }

  return res.status(404).send("Not found");
});

app.listen(PORT, HOST, () => {
  console.log(`Coldmirror running at http://${HOST}:${PORT}`);
});
