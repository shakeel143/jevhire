# JevHire

Compare resumes with a job description or review your own application before submitting it. JevHire shows the criteria behind a score so you can check them against the original resume.

[Hugging Face Space](https://huggingface.co/spaces/shakeel143/JevHire) · [v1.1.0 source](https://github.com/shakeel143/jevhire/tree/v1.1.0) · [Changes since v1.0](https://github.com/shakeel143/jevhire/compare/v1.0-original...v1.1.0)

| Workflow | What you can do |
| --- | --- |
| Recruiter Mode | Define required and preferred skills, compare multiple resumes, inspect excerpts and export CSV. |
| Candidate Audit | Check keyword coverage and experience against a posting, then review a suggested edit. |

Built by [Shakeel Ahmed Sanjrani](https://github.com/shakeel143) using React, HTM and Jev. The browser parses documents with PDF.js and Mammoth. Jev returns structured choices and JavaScript applies the scoring rules.

## Quick start

```bash
git clone https://github.com/shakeel143/jevhire.git
cd jevhire
python -m http.server 8080 --bind 127.0.0.1
```

Open http://127.0.0.1:8080 and choose **Try sample**. Switch between the two fictional resumes and the Recruiter Mode and Candidate Audit tabs. The sample calculates scores from predefined answers without a key or inference calls. Page assets still require internet access.

Use Node 18+ for `node --test scoring.test.js`. No npm install is needed. The Space is deployed separately from GitHub. Git tag v1.0-original preserves the original snapshot. Only index.html, app.js, scoring.js and style.css are active application files.

## Live workflow

Connect an OpenRouter or TypeSafe key. Recruiters define a role and upload PDF, DOCX or TXT files. Candidates paste a description and upload one resume. Verify extracted text quality, particularly with scanned PDFs. The app asks before sending text. OpenRouter receives requests directly. TypeSafe requests pass through a Cloudflare Worker that receives the credential and request body. The worker implementation is external to this repository.

## Interpreting results

Required skills contribute 40 points, experience 30, preferred skills 15 and evidence depth 15. Without preferences the app divides by 85. For example, 45 points out of 85 rounds to 53%. The default bands start at 45 and 75. Candidate self-audits use a different rubric for keywords, experience and action priority. These scores are heuristic and do not estimate hiring probabilities. Literal text matches can miss synonyms or match unrelated words. Check the original resume. Never automate employment decisions with this prototype.

Incomplete scoring answers produce no score. Retry failed files separately. Editing a role clears its prior evaluations after confirmation.

## Privacy and limitations

Use fictional data. Resume text may contain personal details. Recruiter requests include up to 10,000 resume characters. Candidate audits include up to 8,000 characters each of the resume and description. Provider processing and retention are outside this app. Third-party scripts run on the page. Use restricted test keys.

Reloading discards current application state. Clear session & saved data also removes legacy JevHire storage on the current origin after confirmation. Other sites, exported CSVs and provider copies are separate. Do not commit resumes, exports or credentials. Live provider compatibility, accuracy and fairness require further evaluation.
