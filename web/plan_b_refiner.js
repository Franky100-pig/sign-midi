// SignMIDI Direction B — Experimental Plan B Local Neural Refiner
// Runs 100% client-side in the browser via @huggingface/transformers (Apache-2.0)
// inside a dedicated Module Web Worker (with automatic main-thread fallback on restricted origins).
// Supports Apache-2.0 quantized ONNX models only:
//   - vikasghodke/quietchip-grammar-coedit-small-onnx (CoEdIT-Small INT8, ~90 MB)
//   - Xenova/flan-t5-small (Flan-T5-Small INT8, ~77 MB)
//   - HuggingFaceTB/SmolLM2-135M-Instruct (SmolLM2-135M INT8, ~140 MB)
//   - HuggingFaceTB/SmolLM2-360M-Instruct (SmolLM2-360M INT8, ~360 MB)

import {
  reconstructEnglishFromASL,
  registerPlanBRefiner,
} from './asl_to_english.js';

export const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

export const PLAN_B_MODELS = [
  {
    id: 'coedit-small',
    label: 'CoEdIT-Small · 90 MB (Recommended Hybrid)',
    repo: 'vikasghodke/quietchip-grammar-coedit-small-onnx',
    task: 'text2text-generation',
    dtype: 'q8',
    approxSizeMB: 90,
    license: 'Apache-2.0',
    family: 'coedit',
    summary: 'Merged INT8 ONNX build of Grammarly CoEdIT-Small. Fast on CPU WASM; repairs serial verbs, missing prepositions, and plural agreement on top of Plan A.',
  },
  {
    id: 'smollm2-135m',
    label: 'SmolLM2-135M-Instruct · 140 MB (Few-Shot LLM)',
    repo: 'HuggingFaceTB/SmolLM2-135M-Instruct',
    task: 'text-generation',
    dtype: 'q8',
    approxSizeMB: 140,
    license: 'Apache-2.0',
    family: 'chatml',
    summary: 'Compact 135M instruction-tuned causal LLM. Supports multi-shot raw ASL Gloss + Facial Cue to English translation without syntax templates.',
  },
  {
    id: 'flan-t5-small',
    label: 'Flan-T5-Small · 77 MB (Smallest Footprint)',
    repo: 'Xenova/flan-t5-small',
    task: 'text2text-generation',
    dtype: 'q8',
    approxSizeMB: 77,
    license: 'Apache-2.0',
    family: 'flan',
    summary: 'Smallest encoder-decoder ONNX download (~77 MB). Useful for checking baseline instruction-tuned T5 behavior on low-memory devices.',
  },
  {
    id: 'smollm2-360m',
    label: 'SmolLM2-360M-Instruct · 360 MB (Higher Capacity)',
    repo: 'HuggingFaceTB/SmolLM2-360M-Instruct',
    task: 'text-generation',
    dtype: 'q8',
    approxSizeMB: 360,
    license: 'Apache-2.0',
    family: 'chatml',
    summary: '360M parameter Apache-2.0 chat LLM for desktop browsers. Stronger multi-clause reasoning and idiomatic phrasing at higher latency.',
  },
];

const FACIAL_DESC = {
  neutral: 'neutral statement face',
  brow_raise: 'raised eyebrows (Yes/No question)',
  brow_furrow: 'furrowed eyebrows (Wh-question)',
  head_shake: 'head shake (negation)',
};

const FEW_SHOT_EXAMPLES = [
  {
    gloss: 'TOMORROW -> YOU -> GO -> WHERE',
    cue: 'brow_furrow',
    draft: 'Where are you going tomorrow?',
    target: 'Where are you going tomorrow?',
  },
  {
    gloss: 'YOU -> TIRED',
    cue: 'brow_raise',
    draft: 'Are you tired?',
    target: 'Are you tired?',
  },
  {
    gloss: 'ME -> UNDERSTAND -> NOT',
    cue: 'head_shake',
    draft: "I don't understand.",
    target: "I don't understand.",
  },
  {
    gloss: 'YESTERDAY -> WHO -> CALL -> YOU',
    cue: 'brow_furrow',
    draft: 'Who called you yesterday?',
    target: 'Who called you yesterday?',
  },
  {
    gloss: 'YESTERDAY -> ME -> GO -> STORE -> BUY -> TWO -> APPLE',
    cue: 'neutral',
    draft: 'I went to the store buy two an apple yesterday.',
    target: 'I went to the store and bought two apples yesterday.',
  },
  {
    gloss: 'TODAY -> ME -> SICK -> STAY -> HOME',
    cue: 'neutral',
    draft: 'I am sick stay home today.',
    target: 'I am sick, so I am staying home today.',
  },
];

export function getModelSpec(modelId) {
  return PLAN_B_MODELS.find((m) => m.id === modelId) || PLAN_B_MODELS[0];
}

/**
 * Build a naive literal gloss string (without Plan A syntactic reordering)
 * so "Pure Neural" mode can also be tested fairly on text-editing Seq2Seq models.
 */
export function buildLiteralRoughFromGloss(tokens = [], facialKey = 'neutral') {
  const words = tokens.map((t) => {
    const g = String(t.gloss || '').toUpperCase();
    if (g.startsWith('#')) {
      const s = g.slice(1).replace(/-/g, '').toLowerCase();
      return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    }
    if (g === 'ME' || g === 'IX-1') return 'I';
    if (g === 'IX-2') return 'you';
    if (g === 'IX-3') return 'they';
    if (g === 'THANK_YOU') return 'thank you';
    return g.toLowerCase();
  }).filter(Boolean);

  if (!words.length) return '';
  if (facialKey === 'head_shake' && !words.includes('not') && !words.includes('never')) {
    const insertAt = Math.min(1, words.length);
    words.splice(insertAt, 0, 'not');
  }
  const raw = words.join(' ');
  const capped = raw.charAt(0).toUpperCase() + raw.slice(1);
  const punct = (facialKey === 'brow_raise' || facialKey === 'brow_furrow') ? '?' : '.';
  return `${capped}${punct}`;
}

/**
 * Construct the model-specific prompt payload (string for Seq2Seq, ChatML messages array for SmolLM2).
 */
export function buildPlanBPrompt(baseResult, modelSpec, strategy = 'hybrid') {
  const glossStr = (baseResult.tokens || []).map((t) => t.gloss).join(' -> ');
  const facialKey = baseResult.facialKey || 'neutral';
  const cueDesc = FACIAL_DESC[facialKey] || FACIAL_DESC.neutral;
  const planADraft = (baseResult.english || '').trim();
  const literalDraft = buildLiteralRoughFromGloss(baseResult.tokens, facialKey);

  if (modelSpec.family === 'coedit') {
    const sourceSentence = strategy === 'pure' ? literalDraft : planADraft;
    return {
      input: `Fix grammatical errors in this sentence: ${sourceSentence}`,
      genOptions: { max_new_tokens: 48 },
      promptPreview: `Fix grammatical errors in this sentence: ${sourceSentence}`,
    };
  }

  if (modelSpec.family === 'flan') {
    const promptText = strategy === 'pure'
      ? `Translate these ASL signs (${cueDesc}) into natural English: ${literalDraft}`
      : `Rewrite this rough ASL translation into natural, grammatical English: ${planADraft}`;
    return {
      input: promptText,
      genOptions: { max_new_tokens: 48 },
      promptPreview: promptText,
    };
  }

  // ChatML instruction models (SmolLM2-135M / SmolLM2-360M)
  const isPure = strategy === 'pure';
  const messages = [
    {
      role: 'system',
      content:
        'You translate American Sign Language (ASL) gloss sequences and facial grammar cues into natural everyday English. Output ONLY the single translated English sentence. Never answer questions; keep questions as questions.',
    },
  ];

  for (const ex of FEW_SHOT_EXAMPLES) {
    const exCue = FACIAL_DESC[ex.cue] || ex.cue;
    const userBody = isPure
      ? `ASL_GLOSS: ${ex.gloss}\nFACIAL_CUE: ${exCue}`
      : `ASL_GLOSS: ${ex.gloss}\nFACIAL_CUE: ${exCue}\nSTRUCTURAL_DRAFT: ${ex.draft}`;
    messages.push({ role: 'user', content: userBody });
    messages.push({ role: 'assistant', content: ex.target });
  }

  const targetUserBody = isPure
    ? `ASL_GLOSS: ${glossStr}\nFACIAL_CUE: ${cueDesc}`
    : `ASL_GLOSS: ${glossStr}\nFACIAL_CUE: ${cueDesc}\nSTRUCTURAL_DRAFT: ${planADraft}`;
  messages.push({ role: 'user', content: targetUserBody });

  return {
    input: messages,
    genOptions: {
      max_new_tokens: 44,
      do_sample: false,
      repetition_penalty: 1.08,
    },
    promptPreview: `[ChatML ${FEW_SHOT_EXAMPLES.length}-shot]\n${targetUserBody}`,
  };
}

/**
 * Sanitize neural output and enforce semantic guardrails (question/negation polarity & anti-chatter).
 */
export function sanitizeNeuralOutput(rawText, baseResult) {
  const fallback = (baseResult?.english || '').trim();
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { text: fallback, usedFallback: true, reason: 'Empty model output' };
  }

  let cleaned = rawText
    .replace(/<\|im_end\|>/g, '')
    .replace(/<\|endoftext\|>/g, '')
    .trim();

  // Take first non-empty line to strip multi-line explanations
  const firstLine = cleaned.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
  cleaned = firstLine
    .replace(/^(?:fixed sentence|corrected sentence|natural english|english translation|translation|english|output|rewrite)\s*:\s*/i, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();

  if (!cleaned || cleaned.length < 2) {
    return { text: fallback, usedFallback: true, reason: 'Output too short after cleanup' };
  }

  // Reject assistant meta-chatter or prompt echoing
  if (/^(?:sure[,!]|here is|as an ai|i can help|asl_gloss\s*:)/i.test(cleaned)) {
    return { text: fallback, usedFallback: true, reason: 'Filtered assistant meta-chatter' };
  }

  // Reject excessive length blow-up (> 3.2x rough draft + 35 chars)
  const maxAllowed = Math.max(80, Math.round(fallback.length * 3.2) + 35);
  if (cleaned.length > maxAllowed) {
    cleaned = cleaned.slice(0, maxAllowed).replace(/\s+\S*$/, '').trim();
  }

  // Capitalize first letter
  cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);

  // Enforce question punctuation when facial cue or Plan A indicates an interrogative
  const expectsQuestion =
    baseResult?.facialKey === 'brow_raise' ||
    baseResult?.facialKey === 'brow_furrow' ||
    fallback.endsWith('?');

  if (expectsQuestion) {
    cleaned = cleaned.replace(/[.!]+$/, '') + (cleaned.endsWith('?') ? '' : '?');
    // Guard against tiny chat LLM answering a question instead of translating it
    // e.g. input has YOU + WHERE/TIRED, Plan A starts with Where/Are/Do/Who, but LLM says "I am going to..."
    const inputGlosses = new Set((baseResult?.tokens || []).map((t) => t.gloss));
    const hasFirstPersonInput = inputGlosses.has('ME') || inputGlosses.has('I') || inputGlosses.has('IX-1') || inputGlosses.has('MY');
    if (!hasFirstPersonInput && /^I(?:\s+|'m\b)/i.test(cleaned)) {
      return {
        text: fallback,
        usedFallback: true,
        reason: 'Guarded: model attempted to answer the question in 1st person instead of translating',
      };
    }
  } else if (!/[.!?]$/.test(cleaned)) {
    cleaned += '.';
  }

  return { text: cleaned, usedFallback: false, reason: 'OK' };
}

const WORKER_SOURCE = `
let pipelineFn = null;
let envObj = null;
const loadedPipelines = new Map();

async function ensureTransformers(cdnUrl) {
  if (!pipelineFn) {
    const mod = await import(cdnUrl);
    pipelineFn = mod.pipeline;
    envObj = mod.env;
    if (envObj) {
      envObj.allowLocalModels = false;
      envObj.useBrowserCache = typeof caches !== 'undefined';
    }
  }
}

async function getOrLoadPipeline(spec, cdnUrl, reqId) {
  const key = spec.repo + '::' + spec.dtype;
  if (loadedPipelines.has(key)) {
    return loadedPipelines.get(key);
  }
  await ensureTransformers(cdnUrl);
  const pipe = await pipelineFn(spec.task, spec.repo, {
    dtype: spec.dtype,
    progress_callback: (info) => {
      self.postMessage({ type: 'progress', reqId, modelId: spec.id, info });
    },
  });
  loadedPipelines.set(key, pipe);
  return pipe;
}

self.onmessage = async (event) => {
  const msg = event.data || {};
  const { type, reqId, spec, cdnUrl, input, genOptions } = msg;
  try {
    if (type === 'load') {
      const t0 = performance.now();
      await getOrLoadPipeline(spec, cdnUrl, reqId);
      self.postMessage({
        type: 'loaded',
        reqId,
        modelId: spec.id,
        loadMs: Math.round(performance.now() - t0),
      });
    } else if (type === 'generate') {
      const pipe = await getOrLoadPipeline(spec, cdnUrl, reqId);
      const t0 = performance.now();
      const out = await pipe(input, genOptions || {});
      const inferMs = Math.round(performance.now() - t0);
      let rawText = '';
      if (Array.isArray(out) && out[0]) {
        const gt = out[0].generated_text;
        if (Array.isArray(gt)) {
          const lastMsg = gt[gt.length - 1];
          rawText = typeof lastMsg?.content === 'string' ? lastMsg.content : JSON.stringify(lastMsg);
        } else if (typeof gt === 'string') {
          rawText = gt;
        }
      }
      self.postMessage({
        type: 'generated',
        reqId,
        rawText,
        inferMs,
      });
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      reqId,
      message: err?.message || String(err),
    });
  }
};
`;

/**
 * Controller managing Worker lifecycle, model downloads, progress callbacks, and inference.
 */
export class PlanBNeuralController {
  constructor(options = {}) {
    this.cdnUrl = options.cdnUrl || TRANSFORMERS_CDN;
    this.modelId = options.modelId || 'coedit-small';
    this.strategy = options.strategy || 'hybrid'; // 'hybrid' | 'pure'
    this.onProgress = options.onProgress || null;
    this.onStatus = options.onStatus || null;

    this._worker = null;
    this._workerFailed = false;
    this._mainThreadPipes = new Map();
    this._reqCounter = 0;
    this._pending = new Map();
    this.loadedModels = new Set();
    this.lastRunMeta = null;
  }

  setModel(modelId) {
    this.modelId = getModelSpec(modelId).id;
  }

  setStrategy(strategy) {
    this.strategy = strategy === 'pure' ? 'pure' : 'hybrid';
  }

  isModelLoaded(modelId = this.modelId) {
    return this.loadedModels.has(modelId);
  }

  _ensureWorker() {
    if (this._worker || this._workerFailed) return this._worker;
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      this._workerFailed = true;
      return null;
    }
    try {
      const blob = new Blob([WORKER_SOURCE], { type: 'text/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      const w = new Worker(blobUrl, { type: 'module' });
      w.onmessage = (ev) => this._handleWorkerMessage(ev.data || {});
      w.onerror = (err) => {
        this._workerFailed = true;
        for (const [, p] of this._pending) {
          p.reject(new Error(err?.message || 'Module Web Worker failed to start'));
        }
        this._pending.clear();
        w.terminate();
        this._worker = null;
      };
      this._worker = w;
      return w;
    } catch {
      this._workerFailed = true;
      return null;
    }
  }

  _handleWorkerMessage(data) {
    if (data.type === 'progress') {
      this.onProgress?.(data.info, data.modelId);
      return;
    }
    const entry = this._pending.get(data.reqId);
    if (!entry) return;
    this._pending.delete(data.reqId);

    if (data.type === 'error') {
      entry.reject(new Error(data.message || 'Worker inference error'));
    } else {
      entry.resolve(data);
    }
  }

  _callWorker(payload) {
    const worker = this._ensureWorker();
    if (!worker) return Promise.reject(new Error('Worker unavailable'));
    const reqId = ++this._reqCounter;
    return new Promise((resolve, reject) => {
      this._pending.set(reqId, { resolve, reject });
      worker.postMessage({ ...payload, reqId, cdnUrl: this.cdnUrl });
    });
  }

  async _getMainThreadPipe(spec) {
    const key = `${spec.repo}::${spec.dtype}`;
    if (this._mainThreadPipes.has(key)) return this._mainThreadPipes.get(key);
    const mod = await import(this.cdnUrl);
    if (mod.env) {
      mod.env.allowLocalModels = false;
      mod.env.useBrowserCache = typeof caches !== 'undefined';
    }
    const pipe = await mod.pipeline(spec.task, spec.repo, {
      dtype: spec.dtype,
      progress_callback: (info) => this.onProgress?.(info, spec.id),
    });
    this._mainThreadPipes.set(key, pipe);
    return pipe;
  }

  async loadModel(modelId = this.modelId) {
    const spec = getModelSpec(modelId);
    this.modelId = spec.id;
    this.onStatus?.({ state: 'loading', model: spec });

    try {
      let loadMs = 0;
      if (!this._workerFailed) {
        try {
          const res = await this._callWorker({ type: 'load', spec });
          loadMs = res.loadMs || 0;
        } catch {
          this._workerFailed = true;
        }
      }
      if (this._workerFailed) {
        const t0 = performance.now();
        await this._getMainThreadPipe(spec);
        loadMs = Math.round(performance.now() - t0);
      }
      this.loadedModels.add(spec.id);
      this.onStatus?.({ state: 'ready', model: spec, loadMs });
      return { model: spec, loadMs, backend: this._workerFailed ? 'main-wasm' : 'worker-wasm' };
    } catch (err) {
      this.onStatus?.({ state: 'error', model: spec, error: err.message || String(err) });
      throw err;
    }
  }

  async refineFromBase(baseResult, overrideOptions = {}) {
    const spec = getModelSpec(overrideOptions.modelId || this.modelId);
    const strategy = overrideOptions.strategy || this.strategy;
    const promptPkg = buildPlanBPrompt(baseResult, spec, strategy);

    let rawText = '';
    let inferMs = 0;

    if (!this._workerFailed) {
      try {
        const res = await this._callWorker({
          type: 'generate',
          spec,
          input: promptPkg.input,
          genOptions: promptPkg.genOptions,
        });
        rawText = res.rawText || '';
        inferMs = res.inferMs || 0;
        this.loadedModels.add(spec.id);
      } catch (err) {
        if (!this.loadedModels.has(spec.id)) {
          this._workerFailed = true;
        } else {
          throw err;
        }
      }
    }

    if (this._workerFailed) {
      const pipe = await this._getMainThreadPipe(spec);
      this.loadedModels.add(spec.id);
      const t0 = performance.now();
      const out = await pipe(promptPkg.input, promptPkg.genOptions);
      inferMs = Math.round(performance.now() - t0);
      if (Array.isArray(out) && out[0]) {
        const gt = out[0].generated_text;
        rawText = Array.isArray(gt) ? (gt[gt.length - 1]?.content || '') : String(gt || '');
      }
    }

    const sanitized = sanitizeNeuralOutput(rawText, baseResult);
    this.lastRunMeta = {
      modelId: spec.id,
      modelLabel: spec.label,
      repo: spec.repo,
      strategy,
      inferMs,
      promptPreview: promptPkg.promptPreview,
      rawOutput: rawText,
      english: sanitized.text,
      usedFallback: sanitized.usedFallback,
      guardNote: sanitized.reason,
    };
    return this.lastRunMeta;
  }

  /**
   * Convenience end-to-end A/B comparison helper for any gloss input + facial options.
   */
  async comparePlanAvsB(input, facialOptions = {}, runOptions = {}) {
    const tA0 = performance.now();
    const planA = reconstructEnglishFromASL(input, facialOptions);
    const planAMs = Number((performance.now() - tA0).toFixed(2));
    const planB = await this.refineFromBase(planA, runOptions);
    return {
      planA: { ...planA, latencyMs: planAMs },
      planB,
    };
  }

  /**
   * Bind or unbind this controller into asl_to_english.js's registerPlanBRefiner() hook.
   */
  bindGlobalHook(enabled = true) {
    if (!enabled) {
      registerPlanBRefiner(null);
      return;
    }
    registerPlanBRefiner(async (baseResult) => {
      const meta = await this.refineFromBase(baseResult);
      return meta.english;
    });
  }
}
