import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

async function reflectWithGemini(text, systemPrompt) {
  const ai = getGeminiClient();
  if (!ai) {
    const error = new Error("Gemini API key is not configured on the server.");
    error.status = 500;
    throw error;
  }

  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    input: text,
    system_instruction: systemPrompt,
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
    return res.status(500).json({
      error: "AI service is not configured. Check Settings > Secrets.",
    });
  }

  try {
    const content = hasGroqKey
      ? await reflectWithGroq(text, systemPrompt, groqKey)
      : await reflectWithGemini(text, systemPrompt);

    return res.json({ content, category, tone });
  } catch (err) {
    console.error("Reflection error:", err);
    const status =
      typeof err?.status === "number" && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    const message = err?.message || "Something went wrong. Try again.";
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
