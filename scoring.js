const split = (s) => (s || "").split(",").map((x) => x.trim()).filter(Boolean);
const cleanKey = (k) => (k || "").replace(/^bearer\s+/i, "").replace(/["'\s]/g, "");
const choice = (a, fb) => {
  if (!a) return fb;
  const v = a.choice !== undefined ? a.choice : a;
  const value = typeof v === "object" && v ? v.choice ?? v.label : v;
  return typeof value === "string" ? value.trim().toLowerCase() : fb;
};

function requireChoice(answer, allowed) {
  if (!allowed.includes(choice(answer, ""))) {
    throw new Error("Unscored. Incomplete provider response. Please retry.");
  }
}

function excerpt(text, skill) {
  const line = (text || "").split(/\r?\n/).find(x => x.toLowerCase().includes(skill.toLowerCase()));
  if (!line) return "No literal mention found. Check manually.";
  const start = Math.max(0, line.toLowerCase().indexOf(skill.toLowerCase()) - 65);
  return line.slice(start, start + 180);
}

function score(job, ans) {
  const S = Number(job.shortlistThreshold || 75), R = Number(job.reviewThreshold || 45);
  if (!split(job.required).length) throw new Error("Add a required skill.");
  requireChoice(ans?.experience, ["meets", "does_not_meet", "unclear"]);
  requireChoice(ans?.evidence_quality, ["strong", "moderate", "weak"]);
  for (const [field, prefix] of [["required","req_"], ["preferred","pref_"]]) {
    split(job[field]).forEach((_, i) => requireChoice(ans[prefix + i], ["match","partial","missing"]));
  }
  const exp = { meets: 30, does_not_meet: 5 }[choice(ans.experience, "unclear")] ?? 15;
  const evi = { strong: 15, weak: 4 }[choice(ans.evidence_quality, "moderate")] ?? 8;
  const part = (list, key, max) => {
    const pts = list.reduce((t, _, i) => t + ({ match: 10, partial: 5 }[choice(ans[key + i], "missing")] || 0), 0);
    return list.length ? Math.round((pts / (list.length * 10)) * max) : 0;
  };
  const req = part(split(job.required), "req_", 40), pref = part(split(job.preferred), "pref_", 15);
  const percent = Math.round(100 * (exp + evi + req + pref) / (split(job.preferred).length ? 100 : 85));
  const label = percent >= S ? "HIGHER" : percent >= R ? "REVIEW" : "LOWER";
  return { percent, label, cls: "b-" + label.toLowerCase(), parts: [["Required skills", req, 40], ["Experience", exp, 30], ...(split(job.preferred).length ? [["Preferred skills", pref, 15]] : []), ["Evidence depth", evi, 15]] };
}

// ---------- Candidate self-audit scoring ----------
function scoreCandidateAudit(ans) {
  requireChoice(ans?.experience_fit, ["meets", "borderline", "underqualified"]);
  requireChoice(ans?.keywords_presence, ["comprehensive", "partial", "sparse"]);
  requireChoice(ans?.action_priority, ["highlight_projects","add_missing_skills","clarify_timeline","ready_to_apply"]);
  const expVal = choice(ans.experience_fit, "borderline");
  const keyVal = choice(ans.keywords_presence, "partial");
  const actionKey = choice(ans.action_priority, "highlight_projects");
  const keyPoints = { comprehensive: 45, partial: 25, sparse: 10 }[keyVal] ?? 25;
  const expPoints = { meets: 35, borderline: 20, underqualified: 8 }[expVal] ?? 20;
  const actionPoints = actionKey === "ready_to_apply" ? 20 : 10;
  const total = Math.min(98, Math.max(10, keyPoints + expPoints + actionPoints));
  let label = "SIGNIFICANT GAPS", cls = "b-reject";
  if (total >= 75) { label = "READY TO APPLY"; cls = "b-shortlist"; }
  else if (total >= 45) { label = "NEEDS TAILORING"; cls = "b-review"; }
  // Resolve conflicting advice without changing the underlying rubric.
  let adviceKey = actionKey;
  if (actionKey === "add_missing_skills" && keyVal === "comprehensive") {
    adviceKey = "highlight_projects";
  }
  if (actionKey === "ready_to_apply" && (keyVal !== "comprehensive" || expVal !== "meets")) {
    adviceKey = expVal !== "meets" ? "clarify_timeline" : "add_missing_skills";
  }
  return { pct: total, label, cls, expVal, keyVal, adviceKey };
}

if (typeof module !== "undefined") module.exports = { score, scoreCandidateAudit, excerpt };
