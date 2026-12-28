/* JevHire — developed by Shakeel Ahmed Sanjrani */
(() => {
const { useState } = React;
const h = htm.bind(React.createElement);
const PROXY = "https://square-dawn-54f7.shakeelahmedsanjrani.workers.dev/";
const LINKS = { hf: "https://huggingface.co/shakeel143", gh: "https://github.com/shakeel143", mail: "mailto:shakeelsanjrani143@gmail.com" };
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

// Never load legacy saved keys or resumes into this session.
const clearSession = () => {
  if (!confirm("Clear this session and any JevHire v1.0 data saved on this site?")) return;
  try {
    for (const k of ["jevhire_key","jevhire_provider","JEV_JOBS","JEV_CANDIDATES"]) localStorage.removeItem(k);
  } catch { alert("Browser storage unavailable. Clear site data in browser settings."); }
  location.reload();
};
const consent = provider => confirm("Send resume text and job criteria to " +
  (provider === "openrouter" ? "OpenRouter" : "TypeSafe through a Cloudflare Worker") +
  "? Use only authorized data. Remove sensitive details first. Long inputs may be truncated.");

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

function providerError(or, status) {
  const advice = {
    401: "Check the selected provider and API key.",
    402: "Check account credits and the key spending limit before retrying.",
    429: "Rate limit reached. Wait before retrying."
  };
  const error = new Error(`${or ? "OpenRouter" : "TypeSafe gateway"} (${status}). ${advice[status] || "Request failed. Check the provider before retrying."}`);
  error.status = status;
  return error;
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
    body: JSON.stringify({ model: or ? "~typesafe/jev-latest" : "jev-latest", questions: q, state: { job_title: job.title, minimum_years_required: job.experience, required_skills: req, preferred_skills: pref, resume_text: cand.text.slice(0, 10000) } })
  });
  if (!res.ok) throw providerError(or, res.status);
  const raw = await res.json();
  return { raw, answers: raw.answers || raw.choices?.[0]?.answers || {} };
}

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
        highlight_projects: "Choose one relevant project. Describe what you built, which tools you used and what changed.",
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
      state: { job_description: jobDesc.slice(0, 8000), resume_text: resumeText.slice(0, 8000) }
    })
  });
  if (!res.ok) throw providerError(or, res.status);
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

// ---------- Icons (inline SVG, inherit currentColor) ----------
const P = {
  building: ["M3 21h18", "M5 21V7l8-4v18", "M19 21V11l-6-4", "M9 9v.01", "M9 12v.01", "M9 15v.01", "M9 18v.01"],
  user: ["M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
  users: ["M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M23 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
  mail: ["M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z", "m3 7 9 6 9-6"],
  phone: ["M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"],
  upload: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "M17 8l-5-5-5 5", "M12 3v12"],
  download: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "M7 10l5 5 5-5", "M12 15V3"],
  file: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6", "M8 13h8", "M8 17h8"],
  files: ["M15 2H8a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V6z", "M15 2v4h4", "M3 7v14a2 2 0 0 0 2 2h10"],
  check: ["M20 6L9 17l-5-5"],
  alert: ["M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z", "M12 9v4", "M12 17h.01"],
  bulb: ["M9 18h6", "M10 22h4", "M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"],
  zap: ["M13 2L3 14h9l-1 8 10-12h-9l1-8z"],
  plus: ["M12 5v14", "M5 12h14"],
  eye: ["M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
  eyeoff: ["M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94", "M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19", "M1 1l22 22"],
  target: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z", "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"],
  shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"],
  gh: ["M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z"]
};
const ico = (name, size = 18, filled) => h`<svg class="ico-svg" width=${size} height=${size} viewBox="0 0 24 24" fill=${filled ? "currentColor" : "none"} stroke=${filled ? "none" : "currentColor"} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name].map((d, i) => h`<path key=${i} d=${d}/>`)}</svg>`;

const Spinner = ({ lg }) => h`<span class=${"spinner " + (lg ? "lg" : "")} aria-hidden="true"></span>`;

const Avatar = ({ name }) => {
  const n = name || "?";
  const initials = n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
  const hue = [...n].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return h`<span class="avatar" style=${{ background: `linear-gradient(135deg,hsl(${hue} 70% 52%),hsl(${(hue + 40) % 360} 70% 42%))` }}>${initials}</span>`;
};

const Contact = ({ icon, text, dark }) => h`<span class=${"contact-tag " + (dark ? "on-dark" : "")}>${ico(icon, 12)}${text}</span>`;

const Dropzone = ({ has, multiple, accept, icon, title, onFiles, busy, ok, label }) => {
  const [drag, setDrag] = useState(false);
  return h`<div class=${"drop " + (has ? "has " : "") + (drag ? "drag" : "")}
      onDragOver=${(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave=${() => setDrag(false)}
      onDrop=${(e) => { e.preventDefault(); setDrag(false); const fl = Array.from(e.dataTransfer.files || []); if (fl.length) onFiles(multiple ? fl : fl.slice(0, 1)); }}>
    <div class="ico">${icon}</div>
    <b>${title}</b>
    <div class="hint">or drag & drop here</div>
    <input type="file" multiple=${!!multiple} accept=${accept} aria-label=${label} onChange=${(e) => onFiles(Array.from(e.target.files || []))}/>
    ${busy && h`<div class="hint busy-line"><${Spinner}/> ${busy}</div>`}
    ${ok && h`<div class="hint ok-line">${ico("check", 14)} ${ok}</div>`}
  </div>`;
};

const Empty = ({ icon, children }) => h`<div class="empty"><div class="empty-ico">${ico(icon, 26)}</div><div>${children}</div></div>`;

const Footer = () => h`<footer>
  <div>Developed by <strong>Shakeel Ahmed Sanjrani</strong><br/>JevHire · Powered by the Jev decision engine</div>
  <div class="social"><span>Business / support</span>
    <a href=${LINKS.hf} target="_blank" rel="noopener" aria-label="Hugging Face profile" title="Hugging Face">🤗</a>
    <a href=${LINKS.gh} target="_blank" rel="noopener" aria-label="GitHub profile" title="GitHub">${ico("gh", 18, true)}</a>
    <a href=${LINKS.mail} aria-label="Email Shakeel" title="shakeelsanjrani143@gmail.com">${ico("mail", 18)}</a>
  </div></footer>`;

const KeyGuide = ({ p, first }) => h`<details class="guide" open=${first}>
  <summary>${ico("bulb", 15)} Don't have a key? Get one in 2 minutes</summary>
  ${p === "openrouter" ? h`<ol>
    <li>Open <a href="https://openrouter.ai/keys" target="_blank" rel="noopener">openrouter.ai/keys</a> (opens in a new tab).</li>
    <li>Sign in, or create a free account. "Continue with Google" works.</li>
    <li>Click <b>Create Key</b>, type any name (for example <i>JevHire</i>), then confirm.</li>
    <li>Copy the key. It starts with <code>sk-or-v1-</code> and is shown only once, so copy it right away.</li>
    <li>Paste it in the box above and press <b>${first ? "Connect" : "Connect"}</b>.</li>
  </ol>
  <p class="guide-note">If screening fails with a credits message, add a small balance in your OpenRouter account under <b>Credits</b>, then try again.</p>`
  : h`<ol>
    <li>Use the TypeSafe key given to you by the person or team who set up your access.</li>
    <li>Copy the whole key. Do not add spaces or quotation marks.</li>
    <li>Paste it in the box above and press <b>${first ? "Connect" : "Connect"}</b>.</li>
  </ol>
  <p class="guide-note">Don't have one? <a href=${LINKS.mail}>Email us</a> or choose <b>OpenRouter</b> above, which anyone can sign up for.</p>`}
  <p class="guide-note">${ico("shield", 13)} Session only. OpenRouter receives its key directly. TypeSafe requests, including your key, pass through a Cloudflare Worker.</p>
</details>`;

const KeyForm = ({ provider, keyVal, onSave, onCancel, onClear, first }) => {
  const [p, setP] = useState(provider), [k, setK] = useState(keyVal), [show, setShow] = useState(false);
  const save = () => { const c = cleanKey(k); if (c) onSave(c, c.startsWith("sk-or-") ? "openrouter" : p); };
  return h`<div>
    <div class="field"><label for="prov">Provider</label>
      <select id="prov" value=${p} onChange=${(e) => setP(e.target.value)}>
        <option value="openrouter">OpenRouter (~typesafe/jev-latest)</option>
        <option value="typesafe">TypeSafe direct</option></select></div>
    <div class="field"><label for="key">${p === "openrouter" ? "OpenRouter API key" : "TypeSafe API key"}</label>
      <div class="pw">
        <input id="key" type=${show ? "text" : "password"} autocomplete="off" placeholder=${p === "openrouter" ? "sk-or-v1-…" : "Paste your TypeSafe key"} value=${k} onChange=${(e) => setK(e.target.value)} onInput=${(e) => setK(e.target.value)}/>
        <button type="button" class="pw-btn" aria-label=${show ? "Hide key" : "Show key"} onClick=${() => setShow(!show)}>${ico(show ? "eyeoff" : "eye", 18)}</button>
      </div>
      <div class="hint">Reload to forget this key.</div></div>
    <${KeyGuide} p=${p} first=${first}/>
    <div class="actions">
      ${!first && h`<button class="btn ghost danger" onClick=${onClear}>Disconnect</button>`}
      ${!first && h`<button class="btn ghost" onClick=${onCancel}>Cancel</button>`}
      <button class=${"btn " + (first ? "block" : "")} disabled=${!cleanKey(k)} onClick=${save}>${first ? "Connect" : "Connect"}</button></div></div>`;
};

const JobForm = ({ job, onSave, onCancel }) => {
  const [err, setErr] = useState("");
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target), s = Number(f.get("s")), r = Number(f.get("r"));
    if (!split(f.get("req")).length) return setErr("Enter a required skill.");
    if (r >= s) return setErr("The review threshold must be lower than the higher fit threshold.");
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
      <div class="two"><div><input type="number" name="s" min="2" max="100" defaultValue=${job?.shortlistThreshold || 75} required/><div class="hint">Higher fit at or above (%)</div></div>
      <div><input type="number" name="r" min="1" max="99" defaultValue=${job?.reviewThreshold || 45} required/><div class="hint">Review at or above (%). Below indicates lower fit.</div></div></div>
      ${err && h`<div class="hint" style=${{ color: "var(--bad)" }}>${err}</div>`}</div>
    <div class="actions"><button type="button" class="btn ghost" onClick=${onCancel}>Cancel</button><button class="btn">${job ? "Save changes" : "Create job"}</button></div></form>`;
};

const Ring = ({ pct, color }) => {
  const r = 56, c = 2 * Math.PI * r;
  return h`<div class="ring"><svg width="132" height="132"><circle cx="66" cy="66" r=${r} fill="none" stroke="rgba(255,255,255,.15)" stroke-width="10"/><circle cx="66" cy="66" r=${r} fill="none" stroke=${color} stroke-width="10" stroke-linecap="round" stroke-dasharray=${c} stroke-dashoffset=${c * (1 - pct / 100)}/></svg><b>${pct}%</b></div>`;
};

function Sample({mode, exit}) {
  const [index, select] = useState(0);
  const samples = [
    {name: "Sample A", text: "Three years building Python services.\nOptimized SQL reports for weekly sales.\nCompleted a Docker workshop.",
      skills: ["match","match","partial"], experience: "meets", evidence: "strong",
      keywords: "comprehensive", fit: "meets", action: "ready_to_apply"},
    {name: "Sample B", text: "Studied Python in a short course.\nCreated a spreadsheet dashboard.",
      skills: ["partial","missing","missing"], experience: "unclear", evidence: "moderate",
      keywords: "sparse", fit: "borderline", action: "highlight_projects"}
  ];
  const x = samples[index];
  const recruiter = mode === "recruiter";
  const result = score({required:"Python, SQL", preferred:"Docker"}, {
    experience:x.experience, evidence_quality:x.evidence,
    req_0:x.skills[0], req_1:x.skills[1], pref_0:x.skills[2]
  });
  const audit = scoreCandidateAudit({experience_fit:x.fit, keywords_presence:x.keywords, action_priority:x.action});
  return h`<section class="card sample">
    <button class="back" onClick=${exit}>← Exit demo</button>
    <p class="hint">SYNTHETIC DEMO · Predefined answers · No AI request</p>
    <h2>Backend developer</h2>
    <p>2 years of experience · Python and SQL required · Docker preferred</p>
    <div class="actions">${samples.map((row,i) => h`<button key=${i} class=${i === index ? "btn" : "btn ghost"} onClick=${() => select(i)}>${row.name}</button>`)}</div>
    <p>${x.text}</p>
    <h3 aria-live="polite">${recruiter ? "Role fit · " + result.percent + "/100" : "Self-audit · " + audit.pct + "/100 · " + audit.label}</h3>
    ${recruiter ? result.parts.map(([name,n,max]) => h`<div key=${name} class="srow">${name}<strong>${n} / ${max}</strong></div>`) :
      h`<p>${index ? "Describe a project with specific tools and outcomes. Only add skills you can demonstrate." : "Check the role requirements before applying."}</p>`}
    <h3>Resume excerpts</h3>
    ${["Python","SQL","Docker"].map((s,i) => h`<div key=${s} class="srow"><span>${s}<small class="example">${excerpt(x.text,s)}</small></span>${x.skills[i]}</div>`)}
  </section>`;
}

function App() {
  const [demo, setDemo] = useState(false);
  const [mode, setMode] = useState("recruiter");
  const [page, setPage] = useState("dashboard");
  const [provider, setProvider] = useState("openrouter");
  const [key, setKey] = useState("");
  const [keyModal, setKeyModal] = useState(false);
  const [jobs, setJobs] = useState([{ id: 1, title: "Android Developer", experience: "2", required: "Kotlin, Git", preferred: "Jetpack Compose, Firebase, Java", shortlistThreshold: 75, reviewThreshold: 45 }]);
  const [selId, setSelId] = useState(jobs[0]?.id);
  const [editing, setEditing] = useState(null);
  const [cands, setCands] = useState([]);
  const [sel, setSel] = useState(null);
  const [filter, setFilter] = useState("ALL");
  const [batchQueue, setBatchQueue] = useState([]);
  const [parsing, setParsing] = useState(false);
  const [evaluatingIndex, setEvaluatingIndex] = useState(-1);
  const [toast, setToast] = useState(null);

  // Candidate self-audit state
  const [auditJobText, setAuditJobText] = useState("");
  const [auditFile, setAuditFile] = useState(null);
  const [auditResumeText, setAuditResumeText] = useState("");
  const [auditCandidateName, setAuditCandidateName] = useState("");
  const [auditResult, setAuditResult] = useState(null);
  const [auditError, setAuditError] = useState("");
  const [isAuditing, setIsAuditing] = useState(false);

  const say = (msg, err) => { setToast({ msg, err }); setTimeout(() => setToast(null), 4000); };
  const saveJobs = (v) => { setJobs(v); };
  const saveCands = (v) => { setCands(v); };
  const saveKey = (k, p) => { setKey(k); setProvider(p); setKeyModal(false); say("Key set for this session"); };
  const clearKey = () => { clearSession(); };

  const header = h`<header class="topbar">
    <button class="brand" onClick=${() => { setPage("dashboard"); setAuditResult(null); }}>
      <span class="logo">J</span>
      <span><span class="brand-name">JevHire</span><span class="brand-sub">${provider === "openrouter" ? "via OpenRouter" : "via TypeSafe"}</span></span>
    </button>
    <div class="mode-switch" role="tablist">
      <button role="tab" aria-selected=${mode === "recruiter"} class=${"mode-btn " + (mode === "recruiter" ? "on" : "")} onClick=${() => { setMode("recruiter"); setPage("dashboard"); }}>${ico("building", 15)} Recruiter Mode</button>
      <button role="tab" aria-selected=${mode === "candidate"} class=${"mode-btn " + (mode === "candidate" ? "on" : "")} onClick=${() => { setMode("candidate"); setAuditResult(null); }}>${ico("user", 15)} Candidate Audit</button>
    </div>
    ${key && h`<button class="pill" onClick=${() => setKeyModal(true)}><span class="dot"></span>${provider === "openrouter" ? "OpenRouter" : "TypeSafe"} key set</button>`}
  </header>`;

  const wrap = (body) => h`<div class="app">${header}<main class="main"><div class="notice"><span>v1.1 · Human review required. AI scores can be wrong. Use sample data. Live analysis sends text to the selected service.</span><button class="btn ghost sm" onClick=${clearSession}>Clear session & saved data</button></div>${body}</main><${Footer}/>
    ${keyModal && h`<div class="overlay" onClick=${() => setKeyModal(false)}><div class="modal" onClick=${(e) => e.stopPropagation()}><h2>API settings</h2><${KeyForm} provider=${provider} keyVal=${key} onSave=${saveKey} onCancel=${() => setKeyModal(false)} onClear=${clearKey}/></div></div>`}
    ${toast && h`<div class=${"toast " + (toast.err ? "err" : "")} role="status">${toast.msg}</div>`}</div>`;

  if (demo) return wrap(h`<${Sample} mode=${mode} exit=${() => setDemo(false)}/>`);
  if (!key) return wrap(h`<div class="card welcome">
    <div class="welcome-logo"><span class="logo">J</span></div>
    <h1 style=${{ fontSize: 34 }}>Explore JevHire</h1>
    <button class="btn" onClick=${() => setDemo(true)}>Try sample · no key required</button>
    <p class="lead">JevHire has no shared key. Connect your OpenRouter or TypeSafe key to screen resumes.</p>
    <${KeyForm} provider=${provider} keyVal="" first onSave=${saveKey}/></div>`);

  const job = jobs.find((j) => j.id === selId) || jobs[0];

  // ==========================================
  // CANDIDATE AUDIT MODE
  // ==========================================
  if (mode === "candidate") {
    const handleAuditFile = async (fl) => {
      const f = fl[0]; if (!f) return;
      setAuditFile(f); setParsing(true);
      try {
        const t = await readFile(f);
        setAuditResumeText(t);
        setAuditCandidateName(guessName(t, f));
      } catch (err) { say("Could not read resume: " + err.message, true); setAuditFile(null); setAuditResumeText(""); }
      setParsing(false);
    };

    const runCandidateAudit = async (e) => {
      e.preventDefault();
      if (!auditJobText.trim()) return say("Please paste a target Job Description first.", true);
      if (!auditResumeText.trim()) return say("Please upload your resume file.", true);
      if (!consent(provider)) return;
      setAuditError("");
      setIsAuditing(true);
      try {
        const ev = await evaluateCandidateAudit(provider, key, auditJobText, auditResumeText, auditCandidateName);
        scoreCandidateAudit(ev.answers);
        setAuditResult({ evaluation: ev, jobText: auditJobText, fileName: auditFile?.name, name: auditCandidateName });
      } catch (err) { setAuditError(err.message); }
      setIsAuditing(false);
    };

    if (auditResult) {
      const ans = auditResult.evaluation.answers || {};
      const { pct, label, cls, expVal, keyVal, adviceKey } = scoreCandidateAudit(ans);

      const col = pct >= 75 ? "#4ade80" : pct >= 45 ? "#fbbf24" : "#f87171";

      const actionTextMap = {
        highlight_projects: "Choose one relevant project. Describe what you built, which tools you used and what changed.",
        add_missing_skills: "Compare the posting with your project examples. Mention relevant tools only where you used them.",
        clarify_timeline: "Clarify employment dates and career progression timeline to satisfy tenure expectations.",
        ready_to_apply: "Your resume aligns strongly with the core requirements. Ready for submission!"
      };
      const note = (good, goodTxt, badTxt) => h`<p class=${"note " + (good ? "good" : "warn")}>${ico(good ? "check" : "alert", 16)}<span>${good ? goodTxt : badTxt}</span></p>`;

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
            <h3 class="advice-title"><span class="advice-ico">${ico("bulb", 18)}</span> Primary Recommendation Before Applying</h3>
            <p style=${{ margin: 0, fontSize: 15, fontWeight: 500 }}>${actionTextMap[adviceKey] || actionTextMap.highlight_projects}</p>
          </div>

          <div class="grid" style=${{ gridTemplateColumns: "1fr 1fr", marginTop: 20 }}>
            <div class="card">
              <h3>Keyword & Skills Alignment</h3>
              <div class="srow"><span>Core Technologies Presence</span><span class=${"tag t-" + keyVal}>${keyVal}</span></div>
              ${note(keyVal === "comprehensive", "Strong alignment with tools and frameworks in posting.", "Ensure missing libraries and tools from the job post are explicitly listed.")}
            </div>
            <div class="card">
              <h3>Experience & Seniority Fit</h3>
              <div class="srow"><span>Tenure Match</span><span class=${"tag t-" + expVal}>${expVal}</span></div>
              ${note(expVal === "meets", "Experience level matches or exceeds the job's stated seniority.", "Reframe past achievements to demonstrate leadership and depth.")}
            </div>
          </div>

          <div class="card" style=${{ marginTop: 20 }}>
            <h3>Tailoring Checklist Before Submitting</h3>
            <div class="checklist">
              ${["Check that your summary accurately describes your experience.", "Verify all bullet points start with strong action verbs and include metrics (e.g. reduced load time, shipped X features).", "Ensure tools mentioned in the job description appear within project descriptions, not just a standalone skills list."].map((t) => h`<div class="check-item" key=${t}><span class="check-ico">${ico("check", 14)}</span><span>${t}</span></div>`)}
            </div>
          </div>

          <details><summary>Raw Jev Decision JSON</summary><pre>${JSON.stringify(auditResult.evaluation.raw, null, 2)}</pre></details>
        </div>`);
    }

    return wrap(h`<div>
      <h1>Audit Your Resume Fit</h1>
      <p class="lead">Paste any job description from LinkedIn, Indeed, or a careers site and upload your CV. Jev evaluates your match and points out missing keywords before you apply.</p>

      <form class="card form" style=${{ maxWidth: 960, marginTop: 28, position: "relative" }} onSubmit=${runCandidateAudit}>
        ${isAuditing && h`<div class="busy"><${Spinner} lg=${true}/><b>Jev is analyzing your resume…</b><small>Comparing skills, seniority and keywords against the job posting.</small></div>`}
        <div class="audit-grid">
          <div>
            <div class="label-row">
              <label style=${{ margin: 0 }}>Target Job Description</label>
              ${jobs.length > 0 && h`<select class="mini-select" onChange=${(e) => {
                const j = jobs.find((x) => x.id === Number(e.target.value));
                if (j) setAuditJobText(`Position: ${j.title}\nRequired Skills: ${j.required}\nPreferred Skills: ${j.preferred}\nExperience: ${j.experience}+ years`);
              }}>
                <option value="">Paste or choose existing job…</option>
                ${jobs.map((j) => h`<option key=${j.id} value=${j.id}>${j.title}</option>`)}
              </select>`}
            </div>
            <textarea
              placeholder="Paste full job description, responsibilities, and required qualifications here…"
              value=${auditJobText}
              onInput=${(e) => setAuditJobText(e.target.value)}
              required
            ></textarea>
            <div class="hint">${auditJobText.length ? auditJobText.length + " characters · " : ""}Include requirements, tech stack, and responsibilities.</div>
          </div>

          <div>
            <label>Upload Your Resume</label>
            <${Dropzone}
              has=${!!auditFile}
              accept=".pdf,.docx,.txt"
              label="Upload your resume"
              icon=${ico(auditFile ? "file" : "upload", 34)}
              title=${auditFile ? auditFile.name : "Select your resume (.pdf, .docx, .txt)"}
              onFiles=${handleAuditFile}
              busy=${parsing ? "Reading resume text…" : ""}
              ok=${auditResumeText && !parsing ? `Extracted ${auditResumeText.length.toLocaleString()} characters` : ""}
            />
            ${auditFile && h`<div class="field" style=${{ marginTop: 12 }}>
              <label>Detected Name</label>
              <input value=${auditCandidateName} onInput=${(e) => setAuditCandidateName(e.target.value)}/>
            </div>`}
          </div>
        </div>

        <div class="actions">
          ${auditError && h`<p role="alert" class="note warn">${auditError}</p>`}
          <button class="btn block" style=${{ marginTop: 8 }} disabled=${isAuditing || parsing || !auditFile || !auditJobText.trim()}>
            ${isAuditing ? h`<${Spinner}/> Auditing Resume with Jev…` : h`${ico("zap", 16)} Audit Resume Fit & Get Suggestions`}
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
    if (cands.some(c => c.jobId === j.id) && !confirm("Editing removes prior evaluations for this job. Continue?")) return;
    saveJobs(jobs.map((x) => (x.id === j.id ? j : x)));
    saveCands(cands.filter(c => c.jobId !== j.id));
    setPage("dashboard");
  }}/>`);

  if (page === "batch-upload") {
    const onFiles = async (fl) => {
      if (!fl.length) return;
      setParsing(true);
      const queue = [];
      for (const f of fl) {
        try {
          const t = await readFile(f);
          queue.push({ file: f, name: guessName(t, f), email: extractEmail(t), phone: extractPhone(t), text: t, status: "ready" });
        } catch (err) {
          queue.push({ file: f, name: f.name, email: "", phone: "", text: "", status: "error", err: err.message });
        }
      }
      setBatchQueue(queue);
      setParsing(false);
    };

    const validCount = batchQueue.filter((q) => q.status === "ready" && q.text).length;

    const runBatch = async () => {
      if (!batchQueue.length) return;
      const valid = batchQueue.filter((q) => q.status === "ready" && q.text);
      if (!valid.length) return say("No valid readable resumes found in queue.", true);
      if (!consent(provider)) return;
      const failed = [];
      const newEvaluated = [];
      for (let i = 0; i < valid.length; i++) {
        setEvaluatingIndex(i);
        const item = valid[i];
        try {
          const ev = await evaluate(provider, key, job, { name: item.name, text: item.text });
          score(job, ev.answers);
          newEvaluated.push({
            source: item.text.slice(0, 10000),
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
          });
        } catch (err) {
          failed.push({...item, reason: err.message});
          if ([401, 402, 429].includes(err.status)) {
            for (const rest of valid.slice(i + 1)) {
              failed.push({...rest, reason: "Paused after provider error. Not sent."});
            }
            break;
          }
        }
      }
      setEvaluatingIndex(-1);
      saveCands([...newEvaluated, ...cands]);
      if (failed.length) { setBatchQueue(failed); return say(failed.length + " unscored. See details below.", true); }
      say(`Successfully screened ${newEvaluated.length} candidates!`);
      setBatchQueue([]);
      setPage("dashboard");
    };

    const running = evaluatingIndex >= 0;

    return wrap(h`<button class="back" onClick=${() => setPage("dashboard")}>← Back to dashboard</button>
      <div class="card form">
        <h2>Batch Screen Resumes for ${job.title}</h2>
        <p class="muted">Upload multiple resumes (.pdf, .docx, .txt). Names, emails, and phone numbers are parsed automatically.</p>
        <${Dropzone}
          has=${batchQueue.length > 0}
          multiple=${true}
          accept=".pdf,.docx,.txt"
          label="Upload multiple resumes"
          icon=${ico(batchQueue.length ? "files" : "upload", 36)}
          title=${batchQueue.length ? `${batchQueue.length} resumes ready to screen` : "Choose one or multiple resumes (.pdf, .docx, .txt)"}
          onFiles=${onFiles}
          busy=${parsing ? "Parsing files & extracting contact details…" : ""}
        />

        ${running && h`<div>
          <div class="progress-bar"><i style=${{ width: `${((evaluatingIndex + 1) / validCount) * 100}%` }}></i></div>
          <div class="progress-text"><${Spinner}/> Evaluating ${evaluatingIndex + 1} of ${validCount} candidates with Jev…</div></div>`}

        ${batchQueue.length > 0 && h`<div class="batch-queue">
          ${batchQueue.map((item, idx) => {
            const active = running && batchQueue.filter((q) => q.status === "ready" && q.text).indexOf(item) === evaluatingIndex;
            return h`<div class=${"queue-item " + (active ? "active" : "")} key=${idx}>
              <div class="cand-l"><${Avatar} name=${item.name}/>
                <div>
                  <b>${item.name}</b> <small style=${{ color: "var(--mute)" }}>(${item.file.name})</small>
                  <div class="contacts">
                    ${item.email && h`<${Contact} icon="mail" text=${item.email}/>`}
                    ${item.phone && h`<${Contact} icon="phone" text=${item.phone}/>`}
                  </div>
                </div></div>
              ${item.reason && !running && h`<p class="note warn" role="alert">${item.reason}</p>`}
              <span class=${"q-status " + (item.status === "ready" && !item.reason ? "ok" : "bad")}>${active ? h`<${Spinner}/>` : item.status === "ready" && !item.reason ? ico("check", 14) : ico("alert", 14)} ${active ? "Scoring" : item.reason ? "Unscored" : item.status === "ready" ? "Ready" : "Error"}</span></div>`;
          })}
        </div>`}

        <div class="actions">
          <button type="button" class="btn ghost" disabled=${running} onClick=${() => setPage("dashboard")}>Cancel</button>
          <button class="btn" disabled=${!batchQueue.length || parsing || running} onClick=${runBatch}>
            ${running ? h`<${Spinner}/> Screening…` : `Screen all ${batchQueue.length} resumes`}
          </button>
        </div>
      </div>`);
  }

  if (page === "result" && sel) {
    const a = sel.evaluation.answers || {}, f = score(sel.job, a);
    const col = { HIGHER: "#4ade80", REVIEW: "#fbbf24", LOWER: "#f87171" }[f.label];
    const tag = (v) => h`<span class=${"tag t-" + v}>${v.replace(/_/g, " ")}</span>`;
    const skills = (title, list, p) => h`<div class="card"><h3>${title}</h3>${list.length ? list.map((s, i) => h`<div class="srow" key=${s}><span>${s}<small class="example">${excerpt(sel.source, s)}</small></span>${tag(choice(a[p + i], "missing"))}</div>`) : h`<p class="muted">None listed.</p>`}</div>`;
    return wrap(h`<button class="back" onClick=${() => setPage("dashboard")}>← Back to dashboard</button><div class="result">
      <div class="hero"><${Ring} pct=${f.percent} color=${col}/>
        <div>
          <h2>${sel.name}</h2>
          <p>${sel.jobTitle} · ${sel.fileName}</p>
          <div class="contacts" style=${{ marginBottom: 10 }}>
            ${sel.email && h`<${Contact} icon="mail" text=${sel.email} dark=${true}/>`}
            ${sel.phone && h`<${Contact} icon="phone" text=${sel.phone} dark=${true}/>`}
          </div>
          <span class=${"badge " + f.cls}>${f.label}</span>
        </div>
      </div>
      <div class="bars">${f.parts.map(([l, v, m]) => h`<div class="bar" key=${l}><small>${l}</small><b>${v}/${m}</b><div class="track"><i style=${{ width: (v / m) * 100 + "%" }}></i></div></div>`)}</div>
      <div class="grid" style=${{ gridTemplateColumns: "1fr 1fr" }}>
        <div class="card"><h3>Experience</h3><div class="srow"><span>Needs ${sel.job.experience}+ years</span>${tag(choice(a.experience, "unclear"))}</div><div class="srow"><span>Project evidence</span>${tag(choice(a.evidence_quality, "moderate"))}</div></div>
        <div class="card"><h3>Thresholds</h3><div class="srow"><span>Higher fit</span><b>≥ ${sel.job.shortlistThreshold}%</b></div><div class="srow"><span>Review</span><b>≥ ${sel.job.reviewThreshold}%</b></div></div>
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
    <div class="features">
      <span class="feature">${ico("zap", 15)} Batch screening</span>
      <span class="feature">${ico("target", 15)} Ranked by fit score</span>
      <span class="feature">${ico("shield", 15)} AI requests send resume text externally</span>
    </div>
    <section class="grid">
      <div class="card"><div class="card-head"><h2>Jobs (${jobs.length})</h2><button class="btn sm" onClick=${() => setPage("create-job")}>${ico("plus", 14)} New job</button></div>
        <p class="muted">Select a job to view ranked candidates and upload resumes.</p>
        <div class="jobs">${jobs.length === 0 ? h`<${Empty} icon="building">No jobs yet. Create one to start screening.<//>` : jobs.map((j) => h`<div key=${j.id} class=${"job " + (j.id === job?.id ? "on" : "")} onClick=${() => setSelId(j.id)}>
          <div class="job-top"><span class="job-title">${j.title}</span><span class="count">${cands.filter((c) => c.jobId === j.id).length} screened</span></div>
          <div class="chips"><span class="chip">${j.experience}+ yrs</span>${split(j.required).map((s) => h`<span class="chip" key=${s}>${s}</span>`)}</div>
          <div class="hint">Higher fit ≥${j.shortlistThreshold}% · Review ≥${j.reviewThreshold}%</div>
          <div class="row-actions"><button class="btn ghost sm" onClick=${(e) => { e.stopPropagation(); setEditing(j); setPage("edit-job"); }}>Edit</button>
            <button class="btn ghost sm danger" onClick=${(e) => { e.stopPropagation(); if (!confirm("Delete this job and its evaluations?")) return; const r = jobs.filter((x) => x.id !== j.id); saveJobs(r); saveCands(cands.filter((c) => c.jobId !== j.id)); if (selId === j.id) setSelId(r[0]?.id); }}>Delete</button></div></div>`)}</div></div>
      <div class="card">
        <div class="card-head">
          <h2>${job ? "Candidates: " + job.title : "No job selected"}</h2>
          ${sorted.length > 0 && h`<button class="btn ghost sm" title="Download CSV Report" onClick=${() => exportCSV(job, sorted)}>${ico("download", 14)} Export CSV</button>`}
        </div>
        <div class="stats">
          <div class="stat"><b>${mine.length}</b><span>Screened</span></div>
          <div class="stat"><b>${sorted.length ? score(job, sorted[0].evaluation.answers).percent + "%" : "–"}</b><span>Top match</span></div>
          <div class="stat"><b>${latest ? latest.percent + "%" : "–"}</b><span>Latest</span></div>
        </div>
        <button class="btn block" disabled=${!job} onClick=${() => { setBatchQueue([]); setPage("batch-upload"); }}>${ico("upload", 16)} Upload & screen resumes (.pdf, .docx, .txt)</button>
        ${mine.length > 0 && h`<div class="tabs">${["ALL", "HIGHER", "REVIEW", "LOWER"].map((t) => h`<button key=${t} class=${"tab " + (filter === t ? "on" : "")} onClick=${() => setFilter(t)}>${t[0] + t.slice(1).toLowerCase()}</button>`)}</div>`}
        ${shown.length > 0 ? h`<div class="cands">${shown.map((c, rank) => {
          const f = score(job, c.evaluation.answers);
          return h`<button key=${c.id} class="cand" onClick=${() => { setSel(c); setPage("result"); }}>
            <div class="cand-l">
              <${Avatar} name=${c.name}/>
              <div>
                <b><span class="rank">#${rank + 1}</span> ${c.name}</b>
                <div class="contacts">
                  ${c.email && h`<${Contact} icon="mail" text=${c.email}/>`}
                  ${c.phone && h`<${Contact} icon="phone" text=${c.phone}/>`}
                </div>
                <small style=${{ color: "var(--mute)" }}>${c.fileName} · ${c.date}</small>
              </div>
            </div>
            <span class=${"badge " + f.cls}>${f.percent}/100 · ${f.label === "REVIEW" ? "Review" : f.label === "HIGHER" ? "Higher fit" : "Lower fit"}</span>
          </button>`;
        })}</div>`
          : h`<${Empty} icon="users">${mine.length ? "No candidates match this filter." : "No resumes screened yet for this position."}<//>`}</div>
    </section>`);
}

ReactDOM.createRoot(document.getElementById("root")).render(h`<${App}/>`);
})();