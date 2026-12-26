import { z } from "zod";

/** Where a piece of feedback came from. Reddit is collected via its API; the rest arrive as uploads. */
export const SOURCES = ["reddit", "x", "facebook_group", "interview", "survey", "other"] as const;
export type Source = (typeof SOURCES)[number];

export const SOURCE_LABELS: Record<Source, string> = {
  reddit: "Reddit",
  x: "X",
  facebook_group: "Facebook group",
  interview: "Interview",
  survey: "Survey",
  other: "Other",
};

/** One unit of user voice: a post, comment, survey answer or interview excerpt. */
export interface Post {
  id: string;
  source: Source;
  /** Free-form origin, e.g. "r/productivity" or "FB: Indie Makers". */
  channel?: string;
  url?: string;
  /** Salted hash of the author handle; the raw handle is never stored. */
  authorHash: string;
  createdAt?: string;
  title?: string;
  text: string;
  score?: number;
  collectedAt: string;
}

// ---------- LLM output schemas (also used as Ollama JSON-schema `format`) ----------

export const BriefSchema = z.object({
  targetUsers: z.string().describe("Who experiences the problem, in one or two sentences"),
  researchQuestions: z.array(z.string()).min(3).describe("At most 8 items"),
  hypotheses: z.array(z.string()).min(2).describe("At most 6 items"),
  searchQueries: z.array(z.string()).min(3).describe("Short queries, 2-5 words each, in the first-person words a user with the problem would post ('my app keeps crashing'), not topic labels ('app stability'). Every query must contain the problem's core noun, the thing itself ('crash', 'crashes'), not only a generic verb ('chasing', 'waiting'): generic phrases match unrelated posts. At most 10 items"),
  subreddits: z.array(z.string()).describe("Subreddit names without the r/ prefix. At most 8 items"),
});
export type BriefDraft = z.infer<typeof BriefSchema>;

export interface Brief extends BriefDraft {
  problemStatement: string;
  context: string;
  approved: boolean;
}

export const KINDS = [
  "pain",
  "workaround",
  "feature_request",
  "willingness_to_pay",
  "competitor_mention",
  "praise",
  "promotional",
  "other",
] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_LABELS: Record<Kind, string> = {
  pain: "Pain point",
  workaround: "Workaround",
  feature_request: "Feature request",
  willingness_to_pay: "Willingness to pay",
  competitor_mention: "Competitor mention",
  praise: "Praise",
  promotional: "Promotional",
  other: "Other",
};

export const ClassificationBatchSchema = z.object({
  items: z.array(
    z.object({
      postId: z.string(),
      relevance: z.number().describe("Between 0 and 1: 0 = unrelated to the research problem, 1 = squarely about it"),
      kind: z.enum(KINDS),
      intensity: z.number().describe("1, 2 or 3: 1 = mild, 2 = clear frustration or need, 3 = severe, costly or urgent"),
      summary: z.string().describe("What the user is saying, max 25 words, neutral wording"),
      quote: z.string().describe("The single most telling sentence, copied VERBATIM from the post text. Empty string if none."),
    }),
  ),
});

/** Kinds that are never evidence: off-topic posts, and marketing that sells to the users we study rather than speaking as one. */
export const NON_EVIDENCE: readonly Kind[] = ["promotional", "other"];
export const RELEVANCE_MIN = 0.5;

export interface Classification {
  postId: string;
  relevance: number;
  kind: Kind;
  intensity: 1 | 2 | 3;
  summary: string;
  quote: string;
  /** True only when `quote` was found word-for-word in the stored post. */
  quoteVerified: boolean;
}

/** A classified post counts as evidence when it is on-topic and is a user's own voice. */
export const isEvidence = (c: Pick<Classification, "relevance" | "kind">) => c.relevance >= RELEVANCE_MIN && !NON_EVIDENCE.includes(c.kind);

export const ThemeSchema = z.object({
  themes: z.array(
    z.object({
      title: z.string().describe("Short theme name, max 8 words"),
      statement: z.string().describe("The insight as one or two plain sentences a PM could act on"),
      kind: z.enum(KINDS),
      evidencePostIds: z.array(z.string()).min(1),
      reasoning: z.string().describe("Why these posts belong together and what the pattern implies, 2-3 sentences"),
    }),
  ),
});

export interface Quote {
  postId: string;
  text: string;
}

export interface Insight {
  id: string;
  title: string;
  statement: string;
  kind: Kind;
  evidencePostIds: string[];
  quotes: Quote[];
  distinctAuthors: number;
  postCount: number;
  sources: Source[];
  avgIntensity: number;
  recency: number;
  score: number;
  confidence: "low" | "medium" | "high";
  reasoning: string;
}

export const KitSchema = z.object({
  gaps: z.array(z.string()).min(2).describe("What the secondary data cannot answer yet. At most 8 items"),
  interviewGuide: z.array(
    z.object({
      section: z.string(),
      questions: z.array(z.string()).min(2).describe("At most 6 items"),
    }),
  ).min(3).describe("At most 6 items"),
  screener: z.array(z.string()).min(3).describe("At most 8 items"),
  survey: z.array(
    z.object({
      question: z.string(),
      type: z.enum(["single_choice", "multi_choice", "scale_1_5", "open"]),
      options: z.array(z.string()),
    }),
  ).min(4).describe("At most 12 items"),
});
export type ResearchKit = z.infer<typeof KitSchema>;

export const HEURISTICS = [
  "Visibility of system status",
  "Match between system and the real world",
  "User control and freedom",
  "Consistency and standards",
  "Error prevention",
  "Recognition rather than recall",
  "Flexibility and efficiency of use",
  "Aesthetic and minimalist design",
  "Help users recognize, diagnose, and recover from errors",
  "Help and documentation",
  "Accessibility",
] as const;

export const AuditSchema = z.object({
  screenSummary: z.string().describe("What this screen is and what the user is meant to do on it, 2-3 sentences"),
  components: z.array(z.object({ name: z.string(), purpose: z.string() })).describe("At most 20 items"),
  findings: z.array(
    z.object({
      title: z.string(),
      heuristic: z.enum(HEURISTICS),
      severity: z.number().describe("1, 2, 3 or 4: 1 cosmetic, 2 minor, 3 major, 4 blocks the task"),
      location: z.string().describe("Where on the screen, e.g. 'top nav, right side'"),
      issue: z.string(),
      recommendation: z.string(),
      evidenceInsightIds: z.array(z.string()).describe("Ids of research insights that support this finding; empty if it is a pure heuristic issue"),
    }),
  ).describe("At most 15 items"),
  coverage: z.array(
    z.object({
      insightId: z.string(),
      status: z.enum(["addressed", "partially", "missing"]),
      note: z.string(),
    }),
  ),
});
export type AuditDraft = z.infer<typeof AuditSchema>;

export interface Audit extends AuditDraft {
  id: string;
  imageFile: string;
  imageName: string;
  model: string;
  createdAt: string;
}

const ids = z.array(z.string()).describe("Ids of the research insights (e.g. I1, I3) that support this. Use only ids from the list given.");

export const VERDICTS = ["supported", "partially_supported", "not_supported", "insufficient_evidence"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** The interpretive layer of the final report. Everything factual (counts, quotes, sources) is computed in code. */
export const SynthesisSchema = z.object({
  headline: z.string().describe("The single most important finding, as one plain sentence, max 25 words"),
  executiveSummary: z.string().describe("3-5 sentences for a busy stakeholder: what we studied, what we found, how sure we are, what to do"),
  keyTakeaways: z.array(z.object({ text: z.string(), insightIds: ids })).min(2).describe("At most 5 items"),
  questionAnswers: z.array(z.object({
    question: z.string().describe("The research question, copied exactly"),
    answer: z.string().describe("Direct answer in 1-3 sentences. Say plainly when the evidence cannot answer it."),
    confidence: z.enum(["low", "medium", "high"]),
    insightIds: ids,
  })).describe("One per research question, in the same order"),
  hypotheses: z.array(z.object({
    hypothesis: z.string().describe("The hypothesis, copied exactly"),
    verdict: z.enum(VERDICTS),
    rationale: z.string().describe("Why, in 1-2 sentences, citing what the evidence does and does not show"),
    insightIds: ids,
  })).describe("One per hypothesis, in the same order"),
  implications: z.array(z.object({
    insightId: z.string(),
    soWhat: z.string().describe("What this means for the product or decision, 1 sentence"),
    nextStep: z.string().describe("A concrete next action: a test, a design change, or a question for interviews"),
  })).describe("One per insight listed"),
  jobsToBeDone: z.array(z.object({
    statement: z.string().describe("Format: When <situation>, I want to <motivation>, so I can <outcome>."),
    insightIds: ids,
  })).describe("2 to 5 jobs, grounded in the insights"),
  recommendation: z.object({
    decision: z.string().describe("The recommended decision in one sentence, honest about uncertainty"),
    rationale: z.string().describe("2-3 sentences"),
    nextSteps: z.array(z.string()).min(2).describe("At most 6 items, in priority order"),
  }),
  limitations: z.array(z.string()).describe("Biases and gaps specific to this evidence, at most 6 items"),
});
export type SynthesisDraft = z.infer<typeof SynthesisSchema>;

export interface Synthesis extends SynthesisDraft {
  generatedAt: string;
  model: string;
}

export interface LogEntry {
  at: string;
  stage: "brief" | "collect" | "clean" | "classify" | "synthesize" | "kit" | "audit" | "report";
  summary: string;
  details?: string;
}

export interface Study {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  brief: Brief;
  posts: Post[];
  classifications: Classification[];
  insights: Insight[];
  kit?: ResearchKit;
  synthesis?: Synthesis;
  audits: Audit[];
  log: LogEntry[];
}
