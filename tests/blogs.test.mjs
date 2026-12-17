import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { review } from "../src/owner/question-privacy.mjs";
import { deal, count, advance } from "../src/rounds.js";
import leads from "../api/leads.js";
import { sign } from "../api/owner.js";

function server(rows = []) {
  const store = new Map(rows.map((row, at) => ["question:" + row.id, {
    raw: JSON.stringify(row), metadata: {status:row.status, at}
  }]));
  const env = {
    OWNER_ACCESS_CODE: randomUUID(),
    LEADS: {
      get: async k => store.get(k)?.raw ?? null,
      put: async (name, raw, { metadata }) => store.set(name, { raw, metadata }),
      list: async ({ prefix }) => ({ list_complete:true, keys:[...store].filter(([name]) => name.startsWith(prefix)).map(([name,v]) => ({name,metadata:v.metadata})) })
    }
  };
  return async (body, owner = false, signed = owner, query = {}) => {
    const req = { query:{...query, view:owner ? "owner-questions" : "questions"}, method:body ? "POST" : "GET", body,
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
    const [,piece,,prompt,options,why] = deal(i);
    assert.ok(existsSync("dist/owner/pieces/"+piece+"-still.webp"));
    assert.ok(prompt && why && options.length>1);
    assert.equal(new Set(options).size,options.length);
  }
  assert.match(deal(3)[3],/practice price/);
  assert.equal(deal(3,3110.34768)[4][0],"$600");
  assert.deepEqual(advance({played:2,score:2,streak:2,best:2,roundScore:2},false),{played:3,score:2,streak:0,best:2,roundScore:2});
  const html = readFileSync("dist/blogs/index.html","utf8");
  assert.match(html,/From the Refinery/);
  assert.match(html,/id="askForm"/);
  assert.match(readFileSync("dist/sitemap.xml","utf8"),/agrefining.com\/blogs/);
});

test("clean drafts and require review again if either field changes to include private details", async () => {
  const call = server();
  const question = "Do you buy 14K gold?";
  await call({question: question + " Call me at 713-555-0142, Maria"});
  const [draft] = (await call(null,true)).questions;
  assert.equal(draft.question, question);
  assert.equal(draft.removed, true);
  const payload = {id:draft.id, action:"publish", question, answer:"Yes."};
  for (const detail of ["+1 (713) 555-0142", "maria+ring@example.org", "123 West Main St., Apt 2, Houston TX 77001", "Call me at 713-555-0142. Maria",
    "123 Main St, Suite B-1", "Thanks, Maria Jones", "\u2014 María López", "Gracias, José", "Calle Mayor 123", "\nMaria"]) {
    const result = await call({...payload, question:question+" "+detail, answer:"Yes. "+detail},true);
    assert.equal(result.code,422,detail);
    assert.equal(result.question,question,detail);
    assert.equal(result.answer,"Yes.",detail);
    assert.deepEqual((await call()).questions,[]);
  }
  assert.equal((await call(payload,true)).code,200);
});

test("legacy records are filtered at read time and duplicates outside the first page are blocked", async () => {
  const rows = Array.from({length:31}, (_,i) => ({id:randomUUID(),status:"published",question:"Price for "+i+" grams?",answer:"Ask us."}));
  rows[30].question = "¿Compran oro? Llámame al 713.555.0142, María";
  rows[30].answer = "Sí. maria@example.com";
  const call = server(rows);
  assert.deepEqual((await call()).questions[0],{question:"¿Compran oro?",answer:"Sí."});
  const page = await call(null,true,true,{list:"published",offset:30});
  assert.equal(page.questions[0].id,rows[0].id);
  const edit = {id:rows[30].id,action:"edit",question:" PRICE for 0 grams! ",answer:"Yes."};
  assert.equal((await call(edit,true)).duplicate,true);
  assert.equal((await call({...edit,question:"Do you buy silver?"},true,false)).code,401);
  assert.equal((await call({...edit,question:"Do you buy silver?"},true)).code,200);
  assert.equal((await call({...edit,question:"Do you buy silver?",answer:"Yes, we do."},true)).code,200);
  await call({question:"Do you buy silver?"});
  const [{id}] = (await call(null,true)).questions;
  const publish = {id,action:"publish",question:"do you buy silver",answer:"Yes."};
  assert.equal((await call(publish,true)).code,409);
  assert.equal((await call({id:edit.id,action:"unpublish"},true)).code,200);
  assert.equal((await call(publish,true)).code,200);
});

test("shop details survive submission, publication and legacy public reads", async () => {
  const address = "9125 Airport Blvd., Suite B-1, Houston, TX 77061";
  for (const detail of [address, address + ". (281) 898-2719", "9125 Airport Blvd, Suite B-1", "9125 Airport Blvd", "9125 Airport Boulevard",
    "(281) 898-2719", "two eight one eight nine eight two seven one nine", "2818982719", "281.898.2719", "+1 281 898 2719", "1-281-898-2719",
    "agrefining.com", "dennis@agrefining.com"]) {
    const question = "Is this correct? " + detail;
    const answer = "You can reach us here: " + detail;
    const call = server();
    await call({question});
    const [draft] = (await call(null,true)).questions;
    assert.deepEqual(draft,{id:draft.id,question,answer:"",removed:false});
    assert.equal((await call({id:draft.id,action:"publish",question,answer},true)).code,200);
    assert.deepEqual((await call()).questions,[{question,answer}]);
  }
  const answer = "We buy at our shop at 9125 Airport Blvd.";
  const question = "Do you buy silver?";
  const legacy = server([{id:randomUUID(),status:"published",question,answer}]);
  assert.deepEqual((await legacy()).questions,[{question,answer}]);
  const mixed = "Call (281) 898-2719 or email dennis@agrefining.com.";
  assert.equal(review(mixed + " Call me at 713-555-0142, Maria").text,mixed);
  for (const other of ["281-898-2718", "maria@agrefining.com", "dennis@agrefining.com.example.org", "9126 Airport Blvd"]) {
    assert.equal(review(other).text,"",other);
  }
});

test("an answer-only edit can repair either member of an old duplicate pair", async () => {
  const rows = ["Do you buy gold?", "DO YOU BUY GOLD!", "Do you buy coins?"].map(question =>
    ({id:randomUUID(),status:"published",question,answer:"Old answer."}));
  const call = server(rows);
  for (const row of rows.slice(0,2)) {
    const edit = {...row,action:"edit",answer:"New answer."};
    assert.equal((await call(edit,true)).code,200);
    assert.equal((await call({...edit,question:rows[2].question},true)).duplicate,true);
  }
  const saved = (await call(null,true,true,{list:"published"})).questions;
  assert.equal(saved.filter(q => q.answer === "New answer.").length,2);
});

test("introductions keep the surrounding English and Spanish sentences", () => {
  for (const [prefix,person,rest,marker] of [
    ["My name is","John Smith","and I have silver.","[name removed]"],
    ["This is","Maria","with a question.","[name removed]"],
    ["I'm","John","and my chain is 14K.","[name removed]"],
    ["Me llamo","Juan","y tengo oro.","[nombre omitido]"],
    ["Soy","Juan","y quiero vender plata.","[nombre omitido]"]
  ]) {
    const draft = review("Hi! " + prefix + " " + person + " " + rest);
    assert.deepEqual(draft,{removed:true,text:"Hi! " + prefix + " " + marker + " " + rest});
    assert.equal(review(draft.text).removed,false);
  }
  assert.equal(review("Buy rings? thanks maria lopez").text,"Buy rings?");
  assert.equal(review("I'm looking for a quote.").removed,false);
});

test("plain closings are not signatures", () => {
  for (const ending of ["Thanks!", "Gracias.", "Sincerely"]) {
    for (const text of [ending,"Do you buy gold? " + ending]) assert.deepEqual(review(text),{text,removed:false});
  }
});

test("spoken details, leftover words and empty visitor submissions", async () => {
  assert.equal(review("Buy coins? Call me at five five five one two three four").text,"Buy coins?");
  assert.equal(review("Buy coins? Email me at maria at gmail dot com").text,"Buy coins?");
  assert.equal(review("Can I go to 123 Main St to sell?").text,"Can I go to sell?");
  assert.equal(review("We buy at our shop at 123 Main St.").text,"We buy at our shop");
  assert.equal(review("Do you buy coins?, maria@example.org").text,"Do you buy coins?");
  const call = server();
  for (const question of ["Call me at 713-555-0142, Maria","maria at gmail dot com","five five five one two three four"]) {
    assert.deepEqual(await call({question}),{code:400,ok:false,empty:true});
  }
  assert.deepEqual((await call(null,true)).questions,[]);
});
