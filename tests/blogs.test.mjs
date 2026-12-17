import { metalArt } from "../src/metal-art.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { deal, count, advance } from "../src/rounds.js";
import leads from "../api/leads.js";
import { sign } from "../api/owner.js";

function server() {
  const store = new Map();
  const env = {
    OWNER_ACCESS_CODE: randomUUID(),
    LEADS: {
      get: async k => store.get(k)?.raw ?? null,
      put: async (name, raw, { metadata }) => store.set(name, { raw, metadata }),
      list: async ({ prefix }) => ({ list_complete:true, keys:[...store].filter(([name]) => name.startsWith(prefix)).map(([name,v]) => ({name,metadata:v.metadata})) })
    }
  };
  return async (body, owner = false, signed = owner) => {
    const req = { query:{view:owner ? "owner-questions" : "questions"}, method:body ? "POST" : "GET", body,
      headers:{"content-type":"application/json", "cf-connecting-ip":env.OWNER_ACCESS_CODE,
        cookie:signed ? "ag_owner=" + sign(Date.now()+60000,env) : ""} };
    const res = { setHeader(){}, status(code){this.code=code;return this;}, json(data){return {code:this.code,...data};} };
    return leads(req,res,{env});
  };
}

test("questions stay private until signed publication, edits replace the original", async () => {
  const call = server();
  assert.equal((await call({question:"Private original",status:"published",answer:"forged"})).code,200);
  assert.deepEqual((await call()).questions,[]);
  assert.equal((await call(null,true,false)).code,401);
  const [{id}] = (await call(null,true)).questions;
  const payload = {id,action:"publish",question:"What is 925?",answer:"Sterling silver."};
  assert.equal((await call(payload,true,false)).code,401);
  assert.equal((await call({...payload,answer:"   "},true)).code,400);
  assert.equal((await call(payload,true)).code,200);
  assert.deepEqual((await call()).questions,[{question:payload.question,answer:payload.answer}]);
  assert.deepEqual((await call(null,true)).questions,[]);
  assert.equal((await call(payload,true)).code,409);
});
test("trap, limits, dismissal and storage failures",async () => {
  const call = server();
  await call({company_url:"spam",question:"Bot submission"});
  assert.equal((await call({question:"x".repeat(301)})).code,400);
  assert.deepEqual((await call(null,true)).questions,[]);
  for(let i=0;i<4;i++) assert.equal((await call({question:"Can you test this?"})).code,i===3 ? 429 : 200);
  const [{id}] = (await call(null,true)).questions;
  assert.equal((await call({id,action:"dismiss"},true)).code,200);
  assert.equal((await call(null,true)).questions.length,2);
  assert.deepEqual((await call()).questions,[]);
  const res = {setHeader(){},status(n){return {json:()=>n};}};
  assert.equal(await leads({query:{view:"questions"},method:"GET"},res,{env:{}}),503);
});
test("all quiz rounds have local art, distinct choices and explanations", () => {
  for(let i=0;i<count;i++){
    const [,piece,mark,prompt,options,why] = deal(i);
    const svg = metalArt(piece, mark, "quiz");
    assert.match(svg, /<svg class="metal-art"/);
    assert.doesNotMatch(svg, /<image|\.webp/);
    if (piece !== "gold-scrap") {
      for (const label of mark.split(/\s+\/\s+/)) assert.ok(svg.includes(">"+label+"</text>"), mark);
    }
    assert.ok(prompt && why && options.length>1);
    assert.equal(new Set(options).size,options.length);
  }
  assert.match(deal(3)[3],/practice price/);
  assert.equal(deal(3,3110.34768)[4][0],"$600");
  assert.deepEqual(advance({played:2,score:2,streak:2,best:2,roundScore:2},false),{played:3,score:2,streak:0,best:2,roundScore:2});
  const html = readFileSync("dist/blogs/index.html","utf8");
  assert.equal(html.match(/class="note-art"/g)?.length, 3);
  assert.doesNotMatch(html, /<img id="piece"/);
  assert.match(html,/From the Refinery/);
  assert.match(html,/id="askForm"/);
  assert.match(readFileSync("dist/sitemap.xml","utf8"),/agrefining.com\/blogs/);
});
