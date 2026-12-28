/* JevHire — developed by Shakeel Ahmed Sanjrani */
(() => {
const { useState } = React;
const h = htm.bind(React.createElement);
const PROXY = "https://square-dawn-54f7.shakeelahmedsanjrani.workers.dev/";
const LINKS = { hf: "https://huggingface.co/shakeel143", gh: "https://github.com/shakeel143", mail: "mailto:shakeelsanjrani143@gmail.com" };
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} }
};
const split = (s) => (s || "").split(",").map((x) => x.trim()).filter(Boolean);
const cleanKey = (k) => (k || "").replace(/^bearer\s+/i, "").replace(/["'\s]/g, "");
const choice = (a, fb) => {
  if (!a) return fb;
  const v = a.choice !== undefined ? a.choice : a;
  return String(typeof v === "object" && v ? v.choice || v.label || fb : v).toLowerCase();
};

// Recruiter Scoring
function score(job, ans) {
  const S = Number(job.shortlistThreshold || 75), R = Number(job.reviewThreshold || 45);
  ans = ans || {};
  const exp = { meets: 30, does_not_meet: 5 }[choice(ans.experience, "unclear")] ?? 15;
  const evi = { strong: 15, weak: 4 }[choice(ans.evidence_quality, "moderate")] ?? 8;
  const part = (list, key, max) => {
    const pts = list.reduce((t, _, i) => t + ({ match: 10, partial: 5 }[choice(ans[key + i], "missing")] || 0), 0);
    return list.length ? Math.round((pts / (list.length * 10)) * max) : max;
  };
  const req = part(split(job.required), "req_", 40), pref = part(split(job.preferred), "pref_", 15);
  const percent = Math.min(100, Math.max(5, exp + evi + req + pref));
  const label = percent >= S ? "SHORTLIST" : percent >= R ? "REVIEW" : "REJECT";
  return { percent, label, cls: "b-" + label.toLowerCase(), parts: [["Required skills", req, 40], ["Experience", exp, 30], ["Preferred skills", pref, 15], ["Evidence depth", evi, 15]] };
}

// Candidate Self-Audit Scoring
// function scoreCandidateAudit(ans) {
//   ans = ans || {};
//   const expVal = choice(ans.experience_fit, "borderline");
//   const keyVal = choice(ans.keywords_presence, "partial");
//   const fitScoreRaw = ans.resume_strength?.score;

//   let pct = 50;
//   if (typeof fitScoreRaw === "number") {
//     pct = fitScoreRaw === 2 ? 88 : fitScoreRaw === 1 ? 58 : 25;
//   } else {
//     const base = { comprehensive: 45, partial: 28, sparse: 12 }[keyVal] ?? 25;
//     const exp = { meets: 45, borderline: 25, underqualified: 10 }[expVal] ?? 20;
//     pct = Math.min(95, base + exp);
//   }

//   const label = pct >= 75 ? "READY TO APPLY" : pct >= 45 ? "NEEDS TAILORING" : "SIGNIFICANT GAPS";
//   const cls = pct >= 75 ? "b-shortlist" : pct >= 45 ? "b-review" : "b-reject";
//   return { pct, label, cls, expVal, keyVal };
// }

// Candidate Self-Audit Multi-Factor Scoring
function scoreCandidateAudit(ans) {
  ans = ans || {};
  const expVal = choice(ans.experience_fit, "borderline");
  const keyVal = choice(ans.keywords_presence, "partial");
  const actionKey = choice(ans.action_priority, "highlight_projects");

  // 1. Keyword & Technology Fit (max 45)
  const keyPoints = { comprehensive: 45, partial: 25, sparse: 10 }[keyVal] ?? 25;

  // 2. Experience & Seniority Fit (max 35)
  const expPoints = { meets: 35, borderline: 20, underqualified: 8 }[expVal] ?? 20;

  // 3. Action Readiness (max 20)
  const actionPoints = actionKey === "ready_to_apply" ? 20 : 10;

  const total = Math.min(98, Math.max(10, keyPoints + expPoints + actionPoints));

  let label = "SIGNIFICANT GAPS";
  let cls = "b-reject";

  if (total >= 75) {
    label = "READY TO APPLY";
    cls = "b-shortlist";
  } else if (total >= 45) {
    label = "NEEDS TAILORING";
    cls = "b-review";
  }

  return { pct: total, label, cls, expVal, keyVal };
}  

function extractEmail(text) {
  const m = (text || "").match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return m ? m[0] : "";
}

function extractPhone(text) {
  const m = (text || "").match(/(?:\+?\d{1,3}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,6}/);
  return m && m[0].replace(/\D/g, "").length >= 7 ? m[0].trim() : "";
}

function guessName(text, file) {
  const lines = (text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 5);
  for (const l of lines) {
    const c = l.replace(/^(curriculum vitae|resume|cv|biodata)\s*[:-]?\s*/i, "")
               .split(/\b(contact|address|phone|email|tel|mobile|cell|github|linkedin|postal|software|engineer|developer|researcher)\b/i)[0].trim();
    const m = c.match(/^([A-Z][a-zA-Z'.]+(?:\s+[A-Z][a-zA-Z'.]+){1,3})/);
    if (m && m[1].length >= 3 && m[1].length <= 35) return m[1];
  }
  return file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ").replace(/resume|cv|profile/gi, "").trim() || "Candidate";
}

async function readFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) {
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    let out = "";
    for (let i = 1; i <= pdf.numPages; i++) out += (await (await pdf.getPage(i)).getTextContent()).items.map((x) => x.str).join(" ") + "\n";
    return out;
  }
  if (name.endsWith(".docx") && window.mammoth) {
    const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return res.value || "";
  }
  return file.text();
}

async function evaluate(provider, key, job, cand) {
  const req = split(job.required), pref = split(job.preferred), q = {};
  q.experience = { type: "choice", instructions: `Does the candidate demonstrate at least ${job.experience} years of relevant professional experience?`, criteria: { meets: `Clearly demonstrates at least ${job.experience} years.`, does_not_meet: `Clearly has less than ${job.experience} years.`, unclear: "Timeline is ambiguous or not stated." } };
  q.evidence_quality = { type: "choice", instructions: "Evaluate the depth of concrete work/project evidence in the resume.", criteria: { strong: "Detailed descriptions of real projects and work.", moderate: "Some work history with moderate detail.", weak: "Keywords without substantive evidence." } };
  req.forEach((s, i) => (q["req_" + i] = { type: "choice", instructions: `Evaluate demonstrated skill for required skill: ${s}`, criteria: { match: `Clear, verified experience with ${s}.`, partial: `Basic exposure to ${s} without strong evidence.`, missing: `No meaningful evidence of ${s}.` } }));
  pref.forEach((s, i) => (q["pref_" + i] = { type: "choice", instructions: `Evaluate skill level for preferred skill: ${s}`, criteria: { match: `Clear evidence of ${s}.`, partial: "Mentioned or basic exposure.", missing: "No evidence found." } }));
  const or = provider === "openrouter";
  const headers = { Authorization: "Bearer " + key, "Content-Type": "application/json" };
  if (or) { headers["HTTP-Referer"] = location.origin; headers["X-Title"] = "JevHire"; }
  const res = await fetch(or ? "https://openrouter.ai/api/alpha/decisions" : PROXY, {
    method: "POST", headers,
    body: JSON.stringify({ model: or ? "~typesafe/jev-latest" : "jev-latest", questions: q, state: { job_title: job.title, minimum_years_required: job.experience, required_skills: req, preferred_skills: pref, candidate_name: cand.name, resume_text: cand.text.slice(0, 10000) } })
  });
  if (!res.ok) throw new Error(`${or ? "OpenRouter" : "Jev"} returned ${res.status}${res.status === 401 ? " — your API key was rejected." : ""}`);
  const raw = await res.json();
  return { raw, answers: raw.answers || raw.choices?.[0]?.answers || {} };
}

// Candidate Audit API call
async function evaluateCandidateAudit(provider, key, jobDesc, resumeText, candName) {
  const q = {
    experience_fit: {
      type: "choice",
      instructions: "How well does the candidate's career duration and seniority match the job description?",
      criteria: { meets: "Meets or exceeds required tenure.", borderline: "Close but may need to highlight relevant roles.", underqualified: "Clearly below required seniority." }
    },
    keywords_presence: {
      type: "choice",
      instructions: "How well does the resume incorporate the key tools, frameworks, and skills specified in the job posting?",
      criteria: { comprehensive: "Major required skills are present with project context.", partial: "Some tools present, but notable gaps exist.", sparse: "Core requirements are missing." }
    },
    resume_strength: {
      type: "score",
      instructions: "How competitive is this resume against the job description for landing an interview?",
      criteria: ["Weak Fit", "Moderate Fit", "Highly Competitive"]
    },
    action_priority: {
      type: "choice",
      instructions: "What is the single most important action the candidate should take before applying?",
      criteria: {
        highlight_projects: "Add concrete project bullet points with measurable outcomes and tools used.",
        add_missing_skills: "Incorporate critical missing keywords and frameworks from the posting into experience bullets.",
        clarify_timeline: "Clarify employment dates and career progression timeline.",
        ready_to_apply: "Resume is already strong and tailored; ready for application."
      }
    }
  };

  const or = provider === "openrouter";
  const headers = { Authorization: "Bearer " + key, "Content-Type": "application/json" };
  if (or) { headers["HTTP-Referer"] = location.origin; headers["X-Title"] = "JevHire"; }
  const res = await fetch(or ? "https://openrouter.ai/api/alpha/decisions" : PROXY, {
    method: "POST", headers,
    body: JSON.stringify({
      model: or ? "~typesafe/jev-latest" : "jev-latest",
      questions: q,
      state: {
        candidate_name: candName || "Candidate",
        job_description: jobDesc.slice(0, 8000),
        resume_text: resumeText.slice(0, 8000)
      }
    })
  });
  if (!res.ok) throw new Error(`${or ? "OpenRouter" : "Jev"} returned ${res.status}`);
  const raw = await res.json();
  return { raw, answers: raw.answers || raw.choices?.[0]?.answers || {} };
}

function exportCSV(job, candidates) {
  const rows = [["Rank", "Candidate Name", "Email", "Phone", "Fit Score (%)", "Status", "Experience", "Evidence Depth", "File Name", "Date Evaluated"]];
  candidates.forEach((c, idx) => {
    const f = score(job, c.evaluation.answers);
    const ans = c.evaluation.answers || {};
    rows.push([idx + 1, `"${c.name.replace(/"/g, '""')}"`, `"${c.email || ''}"`, `"${c.phone || ''}"`, f.percent, f.label, choice(ans.experience, "unclear"), choice(ans.evidence_quality, "moderate"), `"${c.fileName}"`, c.date || ""]);
  });
  const csvContent = "data:text/csv;charset=utf-8," + rows.map(e => e.join(",")).join("\n");
  const link = document.createElement("a");
  link.setAttribute("href", encodeURI(csvContent));
  link.setAttribute("download", `JevHire-${job.title.replace(/\s+/g, "_")}-Report.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

const Icon = {
  gh: h`<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z"/></svg>`,
  mail: h`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>`,
  csv: h`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`
};

const Footer = () => h`<footer>
  <div>Developed by <strong>Shakeel Ahmed Sanjrani</strong><br/>JevHire · Powered by the Jev decision engine</div>
  <div class="social"><span>Business / support</span>
    <a href=${LINKS.hf} target="_blank" rel="noopener" aria-label="Hugging Face profile" title="Hugging Face">🤗</a>
    <a href=${LINKS.gh} target="_blank" rel="noopener" aria-label="GitHub profile" title="GitHub">${Icon.gh}</a>
    <a href=${LINKS.mail} aria-label="Email Shakeel" title="shakeelsanjrani143@gmail.com">${Icon.mail}</a>
  </div></footer>`;

const KeyForm = ({ provider, keyVal, onSave, onCancel, onClear, first }) => {
  const [p, setP] = useState(provider), [k, setK] = useState(keyVal);
  const save = () => { const c = cleanKey(k); if (c) onSave(c, c.startsWith("sk-or-") ? "openrouter" : p); };
  return h`<div>
    <div class="field"><label for="prov">Provider</label>
      <select id="prov" value=${p} onChange=${(e) => setP(e.target.value)}>
        <option value="openrouter">OpenRouter (~typesafe/jev-latest)</option>
        <option value="typesafe">TypeSafe direct</option></select></div>
    <div class="field"><label for="key">${p === "openrouter" ? "OpenRouter API key" : "TypeSafe API key"}</label>
      <input id="key" type="password" autocomplete="off" placeholder=${p === "openrouter" ? "sk-or-v1-…" : "Paste your TypeSafe key"} value=${k} onChange=${(e) => setK(e.target.value)} onInput=${(e) => setK(e.target.value)}/>
      <div class="hint">Stored only in this browser. Sent directly to your selected provider.</div></div>
    <div class="actions">
      ${!first && h`<button class="btn ghost danger" onClick=${onClear}>Disconnect</button>`}
      ${!first && h`<button class="btn ghost" onClick=${onCancel}>Cancel</button>`}
      <button class="btn" disabled=${!cleanKey(k)} onClick=${save}>${first ? "Save and start" : "Save key"}</button></div></div>`;
};

const JobForm = ({ job, onSave, onCancel }) => {
  const [err, setErr] = useState("");
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target), s = Number(f.get("s")), r = Number(f.get("r"));
    if (r >= s) return setErr("The review threshold must be lower than the shortlist threshold.");
    onSave({ id: job?.id || Date.now(), title: f.get("title").trim(), experience: f.get("exp"), required: f.get("req").trim(), preferred: f.get("pref").trim(), shortlistThreshold: s, reviewThreshold: r });
  };
  return h`<form class="card form" onSubmit=${submit}>
    <h2>${job ? "Edit job" : "Create a job"}</h2>
    <div class="field"><label>Job title</label><input name="title" defaultValue=${job?.title} placeholder="e.g. Flutter Developer" required/></div>
    <div class="field"><label>Minimum experience</label>
      <select name="exp" defaultValue=${job?.experience || "2"}>${[["0", "No requirement"], ["1", "1+ year"], ["2", "2+ years"], ["3", "3+ years"], ["5", "5+ years"]].map(([v, l]) => h`<option key=${v} value=${v}>${l}</option>`)}</select></div>
    <div class="field"><label>Required skills</label><input name="req" defaultValue=${job?.required} placeholder="Kotlin, Git, Compose" required/><div class="hint">Separate with commas. Worth 40% of candidate fit score.</div></div>
    <div class="field"><label>Preferred skills</label><input name="pref" defaultValue=${job?.preferred} placeholder="Firebase, REST APIs"/></div>
    <div class="field"><label>Decision thresholds</label>
      <div class="two"><div><input type="number" name="s" min="2" max="100" defaultValue=${job?.shortlistThreshold || 75} required/><div class="hint">Shortlist at or above (%)</div></div>
      <div><input type="number" name="r" min="1" max="99" defaultValue=${job?.reviewThreshold || 45} required/><div class="hint">Review at or above (%). Below is rejected.</div></div></div>
      ${err && h`<div class="hint" style=${{ color: "var(--bad)" }}>${err}</div>`}</div>
    <div class="actions"><button type="button" class="btn ghost" onClick=${onCancel}>Cancel</button><button class="btn">${job ? "Save changes" : "Create job"}</button></div></form>`;
};

const Ring = ({ pct, color }) => {
  const r = 56, c = 2 * Math.PI * r;
  return h`<div class="ring"><svg width="132" height="132"><circle cx="66" cy="66" r=${r} fill="none" stroke="rgba(255,255,255,.15)" stroke-width="10"/><circle cx="66" cy="66" r=${r} fill="none" stroke=${color} stroke-width="10" stroke-linecap="round" stroke-dasharray=${c} stroke-dashoffset=${c * (1 - pct / 100)}/></svg><b>${pct}%</b></div>`;
};

function App() {
  const [mode, setMode] = useState("recruiter"); // "recruiter" or "candidate"
  const [page, setPage] = useState("dashboard");
  const [provider, setProvider] = useState(store.get("jevhire_provider", "openrouter"));
  const [key, setKey] = useState(store.get("jevhire_key", ""));
  const [keyModal, setKeyModal] = useState(false);
  const [jobs, setJobs] = useState(store.get("JEV_JOBS", [{ id: 1, title: "Android Developer", experience: "2", required: "Kotlin, Git", preferred: "Jetpack Compose, Firebase, Java", shortlistThreshold: 75, reviewThreshold: 45 }]));
  const [selId, setSelId] = useState(jobs[0]?.id);
  const [editing, setEditing] = useState(null);
  const [cands, setCands] = useState(store.get("JEV_CANDIDATES", []));
  const [sel, setSel] = useState(null);
  const [filter, setFilter] = useState("ALL");
  const [batchQueue, setBatchQueue] = useState([]);
  const [parsing, setParsing] = useState(false);
  const [evaluatingIndex, setEvaluatingIndex] = useState(-1);
  const [toast, setToast] = useState(null);

  // Candidate Self-Audit States
  const [auditJobText, setAuditJobText] = useState("");
  const [auditFile, setAuditFile] = useState(null);
  const [auditResumeText, setAuditResumeText] = useState("");
  const [auditCandidateName, setAuditCandidateName] = useState("");
  const [auditResult, setAuditResult] = useState(null);
  const [isAuditing, setIsAuditing] = useState(false);

  const say = (msg, err) => { setToast({ msg, err }); setTimeout(() => setToast(null), 4000); };
  const saveJobs = (v) => { setJobs(v); store.set("JEV_JOBS", v); };
  const saveCands = (v) => { setCands(v); store.set("JEV_CANDIDATES", v); };
  const saveKey = (k, p) => { store.set("jevhire_key", k); store.set("jevhire_provider", p); setKey(k); setProvider(p); setKeyModal(false); say("API key saved"); };
  const clearKey = () => { store.del("jevhire_key"); setKey(""); setKeyModal(false); };

  const header = h`<header class="topbar">
    <button class="brand" onClick=${() => { setPage("dashboard"); setAuditResult(null); }}>
      <span class="logo">J</span>
      <span><span class="brand-name">JevHire</span><span class="brand-sub">${provider === "openrouter" ? "via OpenRouter" : "via TypeSafe"}</span></span>
    </button>
    <div class="mode-switch">
      <button class=${"mode-btn " + (mode === "recruiter" ? "on" : "")} onClick=${() => { setMode("recruiter"); setPage("dashboard"); }}>🏢 Recruiter Mode</button>
      <button class=${"mode-btn " + (mode === "candidate" ? "on" : "")} onClick=${() => { setMode("candidate"); setAuditResult(null); }}>👤 Candidate Audit</button>
    </div>
    ${key && h`<button class="pill" onClick=${() => setKeyModal(true)}><span class="dot"></span>${provider === "openrouter" ? "OpenRouter" : "TypeSafe"} connected</button>`}
  </header>`;

  const wrap = (body) => h`<div class="app">${header}<main class="main">${body}</main><${Footer}/>
    ${keyModal && h`<div class="overlay" onClick=${() => setKeyModal(false)}><div class="modal" onClick=${(e) => e.stopPropagation()}><h2>API settings</h2><${KeyForm} provider=${provider} keyVal=${key} onSave=${saveKey} onCancel=${() => setKeyModal(false)} onClear=${clearKey}/></div></div>`}
    ${toast && h`<div class=${"toast " + (toast.err ? "err" : "")} role="status">${toast.msg}</div>`}</div>`;

  if (!key) return wrap(h`<div class="card welcome"><h1 style=${{ fontSize: 34 }}>Add your API key to start</h1>
    <p class="lead">JevHire has no shared key. Connect your OpenRouter or TypeSafe key to screen resumes.</p>
    <ol class="steps"><li>Create a key at openrouter.ai/keys (or use your TypeSafe key).</li><li>Paste it below. It stays in this browser.</li></ol>
    <${KeyForm} provider=${provider} keyVal="" first onSave=${saveKey}/></div>`);

  const job = jobs.find((j) => j.id === selId) || jobs[0];

  // ==========================================
  // CANDIDATE AUDIT MODE
  // ==========================================
  if (mode === "candidate") {
    const handleAuditFile = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      setAuditFile(f); setParsing(true);
      try {
        const t = await readFile(f);
        setAuditResumeText(t);
        setAuditCandidateName(guessName(t, f));
      } catch (err) { say("Could not read resume: " + err.message, true); setAuditFile(null); }
      setParsing(false);
    };

    const runCandidateAudit = async (e) => {
      e.preventDefault();
      if (!auditJobText.trim()) return say("Please paste a target Job Description first.", true);
      if (!auditResumeText.trim()) return say("Please upload your resume file.", true);
      setIsAuditing(true);
      try {
        const ev = await evaluateCandidateAudit(provider, key, auditJobText, auditResumeText, auditCandidateName);
        setAuditResult({ evaluation: ev, jobText: auditJobText, fileName: auditFile?.name, name: auditCandidateName });
      } catch (err) { say(err.message, true); }
      setIsAuditing(false);
    };

    if (auditResult) {
      const ans = auditResult.evaluation.answers || {};
      const { pct, label, cls, expVal, keyVal } = scoreCandidateAudit(ans);
      const actionKey = choice(ans.action_priority, "highlight_projects");
      const col = pct >= 75 ? "#4ade80" : pct >= 45 ? "#fbbf24" : "#f87171";

      const actionTextMap = {
        highlight_projects: "Add concrete project bullet points with measurable outcomes and tools used.",
        add_missing_skills: "Incorporate critical missing keywords and frameworks from the job posting into experience bullets.",
        clarify_timeline: "Clarify employment dates and career progression timeline to satisfy tenure expectations.",
        ready_to_apply: "Your resume aligns strongly with the core requirements. Ready for submission!"
      };

      return wrap(h`<button class="back" onClick=${() => setAuditResult(null)}>← Audit another job / resume</button>
        <div class="result">
          <div class="hero">
            <${Ring} pct=${pct} color=${col}/>
            <div>
              <h2>Pre-Application Audit for ${auditResult.name}</h2>
              <p>Evaluated against target Job Description · ${auditResult.fileName}</p>
              <span class=${"badge " + cls}>${label}</span>
            </div>
          </div>

          <div class="advice-box">
            <h3 style=${{ margin: "0 0 6px", display: "flex", alignItems: "center", gap: 8 }}>💡 Primary Recommendation Before Applying</h3>
            <p style=${{ margin: 0, fontSize: 15, fontWeight: 500 }}>${actionTextMap[actionKey] || actionTextMap.highlight_projects}</p>
          </div>

          <div class="grid" style=${{ gridTemplateColumns: "1fr 1fr", marginTop: 20 }}>
            <div class="card">
              <h3>Keyword & Skills Alignment</h3>
              <div class="srow"><span>Core Technologies Presence</span><span class=${"tag t-" + keyVal}>${keyVal}</span></div>
              <p class="muted" style=${{ marginTop: 10 }}>
                ${keyVal === "comprehensive" ? "✓ Strong alignment with tools and frameworks in posting." : "⚠️ Ensure missing libraries and tools from the job post are explicitly listed."}
              </p>
            </div>
            <div class="card">
              <h3>Experience & Seniority Fit</h3>
              <div class="srow"><span>Tenure Match</span><span class=${"tag t-" + expVal}>${expVal}</span></div>
              <p class="muted" style=${{ marginTop: 10 }}>
                ${expVal === "meets" ? "✓ Experience level matches or exceeds the job's stated seniority." : "⚠️ Reframe past achievements to demonstrate leadership and depth."}
              </p>
            </div>
          </div>

          <div class="card" style=${{ marginTop: 20 }}>
            <h3>Tailoring Checklist Before Submitting</h3>
            <div class="checklist">
              <div class="check-item"><span>☑️</span><span>Add the exact job title keywords into your professional summary.</span></div>
              <div class="check-item"><span>☑️</span><span>Verify all bullet points start with strong action verbs and include metrics (e.g. reduced load time, shipped X features).</span></div>
              <div class="check-item"><span>☑️</span><span>Ensure tools mentioned in the job description appear within project descriptions, not just a standalone skills list.</span></div>
            </div>
          </div>

          <details><summary>Raw Jev Decision JSON</summary><pre>${JSON.stringify(auditResult.evaluation.raw, null, 2)}</pre></details>
        </div>`);
    }

    return wrap(h`<div>
      <h1>Audit Your Resume Fit</h1>
      <p class="lead">Paste any job description from LinkedIn, Indeed, or a careers site and upload your CV. Jev evaluates your match and points out missing keywords before you apply.</p>

      <form class="card form" style=${{ maxWidth: 960, marginTop: 28 }} onSubmit=${runCandidateAudit}>
        <div class="audit-grid">
          <div>
            <div style=${{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <label style=${{ margin: 0 }}>Target Job Description</label>
              ${jobs.length > 0 && h`<select style=${{ width: "auto", padding: "4px 8px", fontSize: 12 }} onChange=${(e) => {
                const j = jobs.find(x => x.id === Number(e.target.value));
                if (j) setAuditJobText(`Position: ${j.title}\nRequired Skills: ${j.required}\nPreferred Skills: ${j.preferred}\nExperience: ${j.experience}+ years`);
              }}>
                <option value="">Paste or choose existing job…</option>
                ${jobs.map(j => h`<option key=${j.id} value=${j.id}>${j.title}</option>`)}
              </select>`}
            </div>
            <textarea
              placeholder="Paste full job description, responsibilities, and required qualifications here…"
              value=${auditJobText}
              onInput=${(e) => setAuditJobText(e.target.value)}
              required
            ></textarea>
            <div class="hint">Includes requirements, tech stack, and responsibilities.</div>
          </div>

          <div>
            <label>Upload Your Resume</label>
            <div class=${"drop " + (auditFile ? "has" : "")} style=${{ marginTop: 0 }}>
              <div class="ico">${auditFile ? "📄" : "📁"}</div>
              <b>${auditFile ? auditFile.name : "Select your resume (.pdf, .docx, .txt)"}</b>
              <input type="file" accept=".pdf,.docx,.txt" style=${{ marginTop: 12 }} onChange=${handleAuditFile} required/>
              ${parsing && h`<div class="hint">Reading resume text…</div>`}
              ${auditResumeText && h`<div class="hint" style=${{ color: "var(--ok)", fontWeight: 600 }}>✓ Extracted ${auditResumeText.length} characters</div>`}
            </div>
            ${auditFile && h`<div class="field" style=${{ marginTop: 12 }}>
              <label>Detected Name</label>
              <input value=${auditCandidateName} onInput=${(e) => setAuditCandidateName(e.target.value)}/>
            </div>`}
          </div>
        </div>

        <div class="actions">
          <button class="btn block" style=${{ marginTop: 8 }} disabled=${isAuditing || parsing || !auditFile || !auditJobText.trim()}>
            ${isAuditing ? "Auditing Resume with Jev…" : "Audit Resume Fit & Get Suggestions"}
          </button>
        </div>
      </form>
    </div>`);
  }

  // ==========================================
  // RECRUITER MODE
  // ==========================================
  if (page === "create-job") return wrap(h`<button class="back" onClick=${() => setPage("dashboard")}>← Back to dashboard</button><${JobForm} onCancel=${() => setPage("dashboard")} onSave=${(j) => { saveJobs([j, ...jobs]); setSelId(j.id); setPage("dashboard"); }}/>`);
  if (page === "edit-job" && editing) return wrap(h`<button class="back" onClick=${() => setPage("dashboard")}>← Back to dashboard</button><${JobForm} job=${editing} onCancel=${() => setPage("dashboard")} onSave=${(j) => {
    saveJobs(jobs.map((x) => (x.id === j.id ? j : x)));
    saveCands(cands.map((c) => (c.jobId === j.id ? { ...c, job: j, jobTitle: j.title } : c)));
    setPage("dashboard");
  }}/>`);

  if (page === "batch-upload") {
    const onFiles = async (e) => {
      const fl = Array.from(e.target.files || []);
      if (!fl.length) return;
      setParsing(true);
      const queue = [];
      for (const f of fl) {
        try {
          const t = await readFile(f);
          queue.push({
            file: f,
            name: guessName(t, f),
            email: extractEmail(t),
            phone: extractPhone(t),
            text: t,
            status: "ready"
          });
        } catch (err) {
          queue.push({ file: f, name: f.name, email: "", phone: "", text: "", status: "error", err: err.message });
        }
      }
      setBatchQueue(queue);
      setParsing(false);
    };

    const runBatch = async () => {
      if (!batchQueue.length) return;
      const valid = batchQueue.filter(q => q.status === "ready" && q.text);
      if (!valid.length) return say("No valid readable resumes found in queue.", true);
      const newEvaluated = [];
      for (let i = 0; i < valid.length; i++) {
        setEvaluatingIndex(i);
        const item = valid[i];
        try {
          const ev = await evaluate(provider, key, job, { name: item.name, text: item.text });
          const rec = {
            id: Date.now() + i,
            jobId: job.id,
            name: item.name || "Candidate",
            email: item.email,
            phone: item.phone,
            fileName: item.file.name,
            jobTitle: job.title,
            job,
            evaluation: ev,
            date: new Date().toLocaleDateString()
          };
          newEvaluated.push(rec);
        } catch (err) {
          say(`Failed for ${item.name}: ${err.message}`, true);
        }
      }
      setEvaluatingIndex(-1);
      saveCands([...newEvaluated, ...cands]);
      say(`Successfully screened ${newEvaluated.length} candidates!`);
      setBatchQueue([]);
      setPage("dashboard");
    };

    return wrap(h`<button class="back" onClick=${() => setPage("dashboard")}>← Back to dashboard</button>
      <div class="card form">
        <h2>Batch Screen Resumes for ${job.title}</h2>
        <p class="muted">Upload multiple resumes (.pdf, .docx, .txt). Names, emails, and phone numbers are parsed automatically.</p>
        <div class=${"drop " + (batchQueue.length ? "has" : "")}>
          <div class="ico">${batchQueue.length ? "📚" : "📁"}</div>
          <b>${batchQueue.length ? `${batchQueue.length} resumes ready to screen` : "Choose one or multiple resumes (.pdf, .docx, .txt)"}</b><br/>
          <input type="file" multiple accept=".pdf,.docx,.txt" style=${{ marginTop: 14 }} onChange=${onFiles} aria-label="Upload multiple resumes"/>
          ${parsing && h`<div class="hint">Parsing files & extracting contact details…</div>`}
        </div>

        ${evaluatingIndex >= 0 && h`<div>
          <div class="progress-bar"><i style=${{ width: `${((evaluatingIndex + 1) / batchQueue.length) * 100}%` }}></i></div>
          <div style=${{ fontSize: 13, color: "var(--mute)", textAlign: "center" }}>
            Evaluating ${evaluatingIndex + 1} of ${batchQueue.length} candidates with Jev…
          </div></div>`}

        ${batchQueue.length > 0 && evaluatingIndex < 0 && h`<div class="batch-queue">
          ${batchQueue.map((item, idx) => h`<div class="queue-item" key=${idx}>
            <div>
              <b>${item.name}</b> <small style=${{ color: "var(--mute)" }}>(${item.file.name})</small>
              <div class="contacts">
                ${item.email && h`<span class="contact-tag">✉️ ${item.email}</span>`}
                ${item.phone && h`<span class="contact-tag">📞 ${item.phone}</span>`}
              </div>
            </div>
            <span>${item.status === "ready" ? "✓ Ready" : "⚠️ Error"}</span></div>`)}
        </div>`}

        <div class="actions">
          <button type="button" class="btn ghost" disabled=${evaluatingIndex >= 0} onClick=${() => setPage("dashboard")}>Cancel</button>
          <button class="btn" disabled=${!batchQueue.length || parsing || evaluatingIndex >= 0} onClick=${runBatch}>
            ${evaluatingIndex >= 0 ? "Screening…" : `Screen all ${batchQueue.length} resumes`}
          </button>
        </div>
      </div>`);
  }

  if (page === "result" && sel) {
    const a = sel.evaluation.answers || {}, f = score(sel.job, a);
    const col = { SHORTLIST: "#4ade80", REVIEW: "#fbbf24", REJECT: "#f87171" }[f.label];
    const tag = (v) => h`<span class=${"tag t-" + v}>${v.replace(/_/g, " ")}</span>`;
    const skills = (title, list, p) => h`<div class="card"><h3>${title}</h3>${list.length ? list.map((s, i) => h`<div class="srow" key=${s}><span>${s}</span>${tag(choice(a[p + i], "missing"))}</div>`) : h`<p class="muted">None listed.</p>`}</div>`;
    return wrap(h`<button class="back" onClick=${() => setPage("dashboard")}>← Back to dashboard</button><div class="result">
      <div class="hero"><${Ring} pct=${f.percent} color=${col}/>
        <div>
          <h2>${sel.name}</h2>
          <p>${sel.jobTitle} · ${sel.fileName}</p>
          <div class="contacts" style=${{ marginBottom: 10 }}>
            ${sel.email && h`<span class="contact-tag" style=${{ background: "rgba(255,255,255,0.15)", color: "#fff" }}>✉️ ${sel.email}</span>`}
            ${sel.phone && h`<span class="contact-tag" style=${{ background: "rgba(255,255,255,0.15)", color: "#fff" }}>📞 ${sel.phone}</span>`}
          </div>
          <span class=${"badge " + f.cls}>${f.label}</span>
        </div>
      </div>
      <div class="bars">${f.parts.map(([l, v, m]) => h`<div class="bar" key=${l}><small>${l}</small><b>${v}/${m}</b><div class="track"><i style=${{ width: (v / m) * 100 + "%" }}></i></div></div>`)}</div>
      <div class="grid" style=${{ gridTemplateColumns: "1fr 1fr" }}>
        <div class="card"><h3>Experience</h3><div class="srow"><span>Needs ${sel.job.experience}+ years</span>${tag(choice(a.experience, "unclear"))}</div><div class="srow"><span>Project evidence</span>${tag(choice(a.evidence_quality, "moderate"))}</div></div>
        <div class="card"><h3>Thresholds</h3><div class="srow"><span>Shortlist</span><b>≥ ${sel.job.shortlistThreshold}%</b></div><div class="srow"><span>Review</span><b>≥ ${sel.job.reviewThreshold}%</b></div></div>
        ${skills("Required skills", split(sel.job.required), "req_")}${skills("Preferred skills", split(sel.job.preferred), "pref_")}</div>
      <details><summary>Raw Jev decision JSON</summary><pre>${JSON.stringify(sel.evaluation.raw, null, 2)}</pre></details></div>`);
  }

  // RECRUITER DASHBOARD
  const mine = cands.filter((c) => c.jobId === job?.id);
  const sorted = [...mine].sort((x, y) => score(job, y.evaluation.answers).percent - score(job, x.evaluation.answers).percent);
  const shown = sorted.filter((c) => filter === "ALL" || score(job, c.evaluation.answers).label === filter);
  const latest = mine[0] && score(job, mine[0].evaluation.answers);

  return wrap(h`<h1>Find the right candidate.</h1>
    <p class="lead">Screen individual or batch resumes against role requirements. Extract names, emails, and phone numbers with Jev decision intelligence.</p>
    <section class="grid">
      <div class="card"><div class="card-head"><h2>Jobs (${jobs.length})</h2><button class="btn sm" onClick=${() => setPage("create-job")}>+ New job</button></div>
        <p class="muted">Select a job to view ranked candidates and upload resumes.</p>
        <div class="jobs">${jobs.length === 0 ? h`<div class="empty">No jobs yet. Create one to start screening.</div>` : jobs.map((j) => h`<div key=${j.id} class=${"job " + (j.id === job?.id ? "on" : "")} onClick=${() => setSelId(j.id)}>
          <div class="job-top"><span class="job-title">${j.title}</span><span class="count">${cands.filter((c) => c.jobId === j.id).length} screened</span></div>
          <div class="chips"><span class="chip">${j.experience}+ yrs</span>${split(j.required).map((s) => h`<span class="chip" key=${s}>${s}</span>`)}</div>
          <div class="hint">Shortlist ≥${j.shortlistThreshold}% · Review ≥${j.reviewThreshold}%</div>
          <div class="row-actions"><button class="btn ghost sm" onClick=${(e) => { e.stopPropagation(); setEditing(j); setPage("edit-job"); }}>Edit</button>
            <button class="btn ghost sm danger" onClick=${(e) => { e.stopPropagation(); if (!confirm("Delete this job and its evaluations?")) return; const r = jobs.filter((x) => x.id !== j.id); saveJobs(r); saveCands(cands.filter((c) => c.jobId !== j.id)); if (selId === j.id) setSelId(r[0]?.id); }}>Delete</button></div></div>`)}</div></div>
      <div class="card">
        <div class="card-head">
          <h2>${job ? "Candidates: " + job.title : "No job selected"}</h2>
          ${sorted.length > 0 && h`<button class="btn ghost sm" title="Download CSV Report" onClick=${() => exportCSV(job, sorted)}>${Icon.csv} Export CSV</button>`}
        </div>
        <div class="stats">
          <div class="stat"><b>${mine.length}</b><span>Screened</span></div>
          <div class="stat"><b>${sorted.length ? score(job, sorted[0].evaluation.answers).percent + "%" : "–"}</b><span>Top match</span></div>
          <div class="stat"><b>${latest ? latest.percent + "%" : "–"}</b><span>Latest</span></div>
        </div>
        <button class="btn block" disabled=${!job} onClick=${() => { setBatchQueue([]); setPage("batch-upload"); }}>+ Upload & screen resumes (.pdf, .docx)</button>
        ${mine.length > 0 && h`<div class="tabs">${["ALL", "SHORTLIST", "REVIEW", "REJECT"].map((t) => h`<button key=${t} class=${"tab " + (filter === t ? "on" : "")} onClick=${() => setFilter(t)}>${t[0] + t.slice(1).toLowerCase()}</button>`)}</div>`}
        ${shown.length > 0 ? h`<div class="cands">${shown.map((c, rank) => {
          const f = score(job, c.evaluation.answers);
          return h`<button key=${c.id} class="cand" onClick=${() => { setSel(c); setPage("result"); }}>
            <div>
              <b>#${rank + 1} ${c.name}</b>
              <div class="contacts">
                ${c.email && h`<span class="contact-tag">✉️ ${c.email}</span>`}
                ${c.phone && h`<span class="contact-tag">📞 ${c.phone}</span>`}
              </div>
              <small style=${{ color: "var(--mute)" }}>${c.fileName} · ${c.date}</small>
            </div>
            <span class=${"badge " + f.cls}>${f.percent}% ${f.label.toLowerCase()}</span>
          </button>`;
        })}</div>`
          : h`<div class="empty">${mine.length ? "No candidates match this filter." : "No resumes screened yet for this position."}</div>`}</div>
    </section>`);
}

ReactDOM.createRoot(document.getElementById("root")).render(h`<${App}/>`);
})();