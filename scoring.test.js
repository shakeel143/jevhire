const test = require('node:test');
const assert = require('node:assert/strict');
const {score, scoreCandidateAudit, excerpt} = require('./scoring');
const job = {required:'SQL', preferred:'Python'};
const valid = {experience:'meets', evidence_quality:'strong', req_0:{choice:'match'}, pref_0:'missing'};
for (const [name,data] of Object.entries({
  empty:{}, partial:{...valid,pref_0:null}, malformed:{...valid,experience:42},
  invalid:{...valid,req_0:'perhaps'}
})) test(name, () => assert.throws(() => score(job,data), /Unscored/));
test('empty job', () => assert.throws(() => score({},{}), /required/));
test('empty audit', () => assert.throws(() => scoreCandidateAudit({}), /Unscored/));
test('complete audit', () => assert.equal(scoreCandidateAudit({
  experience_fit:'borderline',keywords_presence:'partial',action_priority:'highlight_projects'
}).pct,55));
test('omit absent category', () => assert.equal(score({required:'SQL'}, {...valid,req_0:'missing'}).percent,53));
test('thresholds inclusive', () => {
  assert.equal(score({...job,shortlistThreshold:85},valid).label,'HIGHER');
  assert.equal(score({...job,shortlistThreshold:86,reviewThreshold:85},valid).label,'REVIEW');
  assert.equal(score({...job,shortlistThreshold:90,reviewThreshold:86},valid).label,'LOWER');
});
test('literal snippet', () => {
  assert.equal(excerpt('Intro\nUsed SQL','sql'),'Used SQL');
  assert.match(excerpt('Intro','SQL'),/Check manually/);
});
test('comprehensive coverage avoids unsupported missing skill advice', () => {
  const result = scoreCandidateAudit({experience_fit:'meets', keywords_presence:'comprehensive', action_priority:'add_missing_skills'});
  assert.equal(result.pct,90);
  assert.equal(result.adviceKey,'highlight_projects');
});
test('incomplete coverage keeps the skills review', () => {
  const result = scoreCandidateAudit({experience_fit:'meets', keywords_presence:'partial', action_priority:'add_missing_skills'});
  assert.equal(result.adviceKey,'add_missing_skills');
});
