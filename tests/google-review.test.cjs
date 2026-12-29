const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const src = require('node:fs').readFileSync('lib/business/google-review.ts','utf8');
const api = {};
new Function('exports', ts.transpile(src,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(api);
test('review buttons open the listing-specific composer when an ID is available', () => {
  const base = 'https://search.google.com/local/writereview?placeid=';
  assert.equal(api.googleReviewLink('https://www.google.com/search?q=rony+salon#lrd=0x14f5c50fa9df72a3:0x152740620f3f5a2b,3,,,,'),base+'ChIJo3LfqQ_F9RQRK1o_D2JAJxU');
  assert.equal(api.googleReviewLink('https://www.google.com/maps/search/?api=1&query_place_id=ChIJMRcdFyChHBURUes_Ly18mfo'),base+'ChIJMRcdFyChHBURUes_Ly18mfo');
  for (const url of ['https://g.page/r/example/review','https://www.google.com/search?q=salon','https://maps.app.goo.gl/example']) assert.equal(api.googleReviewLink(url),url);
});
