import { metalArt } from "../src/metal-art.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  for (const detail of [address, "9125 Airport Blvd, Suite B-1", "9125 Airport Blvd", "9125 Airport Boulevard",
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
  assert.equal(review(mixed + " Call me at 713-555-0142, Maria",{answer:true}).text,mixed);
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
  for (const [input, text] of [
    ["My name is John Smith and I have a ring", "I have a ring"],
    ["I have a ring and my name is John Smith", "I have a ring"],
    ["My name is Rose and I have a ring.", "I have a ring."],
    ["my name is john smith and I have silver.", "I have silver."],
    ["Hi! This is Maria, can you test a ring?", "Hi! Can you test a ring?"],
    ["Do you buy gold? This is Maria", "Do you buy gold?"],
    ["I'm John and my chain is 14K.", "My chain is 14K."],
    ["I'm John, do you test silver?", "Do you test silver?"],
    ["Me llamo Juan y tengo oro.", "Tengo oro."],
    ["Soy Juan y quiero vender plata.", "Quiero vender plata."],
    ["This is Maria", ""], ["I'm John", ""]
  ]) {
    assert.deepEqual(review(input),{removed:true,text},input);
    assert.equal(review(text).removed,false);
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

test("placeholders cannot be published or saved in either field, even by a signed owner", async () => {
  const call = server();
  await call({question:"My name is John Smith and I have a ring"});
  const [draft] = (await call(null,true)).questions;
  assert.equal(draft.question,"I have a ring");
  const fields = {id:draft.id,question:draft.question,answer:"Bring it in."};
  for (const action of ["publish","edit"]) {
    for (const field of ["question","answer"]) {
      for (const marker of ["[name removed]","[nombre omitido]","[NAME  REMOVED]"]) {
        const response = await call({...fields,action,[field]:fields[field]+" "+marker},true);
        assert.equal(response.code,422);
        assert.doesNotMatch(JSON.stringify(response),/removed|omitido/i);
      }
    }
    if (action === "publish") {
      assert.deepEqual((await call()).questions,[]);
      assert.equal((await call({...fields,action},true)).code,200);
    }
  }
  assert.deepEqual((await call()).questions,[{question:fields.question,answer:fields.answer}]);
});

test("legacy introductions are cleaned and marker-only fields do not produce public cards", async () => {
  const rows = [
    ["My name is [name removed] and I have a ring","Soy [nombre omitido] y compro oro."],
    ["[name removed]", "Yes."], ["Buy coins?", "[nombre omitido]"]
  ].map(([question,answer]) => ({id:randomUUID(),status:"published",question,answer}));
  assert.deepEqual((await server(rows)()).questions,[{question:"I have a ring",answer:"Compro oro."}]);
});

test("capitalization alone does not make ordinary words into names", () => {
  for (const text of ["This is American gold?", "This is Canadian silver?", "This is Mexican gold?",
    "I'm Ready to sell", "This is Ok?", "This is It, right?", "I'm Happy with cash",
    "This is Sterling", "This is Gold", "This is Silver", "This is Beautiful jewelry.",
    "I'm Looking for a quote.", "This is British", "Thanks, AG Refining", "Yes. Thanks, AG Refining"]) {
    assert.deepEqual(review(text),{text,removed:false},text);
  }
});

test("only answers keep the shop phone, including on legacy reads", async () => {
  assert.equal(review("Thanks, Maria Lopez. Call me at 281-898-2719",{answer:true}).text,"Call me at 281-898-2719");
  for (const number of ["(281) 898-2719", "two eight one eight nine eight two seven one nine",
    "2818982719", "281.898.2719", "+1 281 898 2719", "1-281-898-2719"]) {
    const question = "Buy coins? Thanks, Maria Lopez. Call me at " + number;
    const answer = "9125 Airport Blvd., Suite B-1, Houston, TX 77061. " + number;
    const call = server();
    await call({question});
    const [draft] = (await call(null,true)).questions;
    assert.equal(draft.question,"Buy coins?");
    assert.equal((await call({id:draft.id,action:"publish",question,answer},true)).code,422);
    assert.equal((await call({id:draft.id,action:"publish",question:draft.question,answer},true)).code,200);
    const expected = [{question:draft.question,answer}];
    assert.deepEqual((await call()).questions,expected);
    assert.deepEqual((await server([{id:draft.id,status:"published",question,answer}])()).questions,expected);
  }
});

test("remove bracketed email and leftover contact phrases", () => {
  assert.equal(review("Do you buy? 713-555-0142 is my number. Thanks!").text,"Do you buy? Thanks!");
  assert.equal(review("I live at 123 Main St. Can you pick up?").text,"Can you pick up?");
  for (const tail of ["maria [at] example [dot] com", "713-555-0142 is my number.",
    "I live at 123 Main St.", "Thanks, Maria Lopez. Call me at 713-555-0142"]) {
    assert.deepEqual(review("Buy coins? " + tail),{text:"Buy coins?",removed:true},tail);
  }
});

test("shop phone and address survive together in either order through publish, edit and public reads", async () => {
  const question = "How do I visit the shop?";
  const call = server();
  await call({question});
  const [{id}] = (await call(null,true)).questions;
  let action = "publish";
  for (const phone of ["(281) 898-2719", "281-898-2719", "281 898 2719", "+1 281.898.2719"]) {
    for (const answer of [
      "Call us at " + phone + " or visit 9125 Airport Blvd.",
      "Call us at " + phone + " and visit 9125 Airport Blvd.",
      "Call us at " + phone + " or come to 9125 Airport Blvd, Suite B-1",
      "Visit 9125 Airport Blvd. or call us at " + phone + "."
    ]) {
      assert.deepEqual(review(answer,{answer:true}),{text:answer,removed:false});
      assert.equal((await call({id,action,question,answer},true)).code,200,answer);
      assert.deepEqual((await call()).questions,[{question,answer}]);
      action = "edit";
    }
  }
  const privateText = "Call me at 713-555-0142 or visit 123 Main St.";
  assert.doesNotMatch(review(privateText,{answer:true}).text,/713|555|0142|123|Main/);
});

test("ordinary descriptions after ambiguous introductions survive commas and sentence endings", async () => {
  for (const text of ["This is Cool", "This is Nice", "This is Awesome", "I'm Good, thanks",
    "This is Weird, right?", "This is Fine, but is it real?", "This is Urgent", "I'm Sorry",
    "This is Heavy", "This is Broken", "This is Great", "This is Mine", "This is Beautiful",
    "I'm Excited, can I visit?"]) {
    assert.deepEqual(review(text),{text,removed:false},text);
    const call = server();
    assert.equal((await call({question:text})).code,200);
    assert.equal((await call(null,true)).questions[0].question,text);
  }
});

test("describing where a name appears is not an introduction", () => {
  for (const text of ["My name is on the back of the ring, is that a hallmark?",
    "My name is engraved on it, is that bad?", "My name is on it",
    "My name is written inside.", "My name is stamped on the clasp.",
    "My name is etched in the metal.", "My name is inscribed on the band."]) {
    assert.deepEqual(review(text),{text,removed:false},text);
  }
});

test("greetings and contact cleanup keep the remaining words in both languages", () => {
  for (const [input,text] of [
    ["Hi Dennis, this is Carlos. Do you buy gold chains?", "Hi Dennis, do you buy gold chains?"],
    ["Hola, me llamo juan y tengo plata", "Hola, tengo plata"],
    ["Email me at maria(at)example(dot)com about my coins", "Email me about my coins"],
    ["Do you buy? Call me at 713-555-0142 or email me at maria(at)example(dot)com", "Do you buy?"],
    ["Buy rings? Call me at 713-555-0142 or maria@example.com", "Buy rings?"],
    ["Buy coins? maria(at)example(dot)com", "Buy coins?"]
  ]) {
    assert.deepEqual(review(input),{text,removed:true},input);
    assert.deepEqual(review(text),{text,removed:false});
  }
});

test("additional name labels, lowercase introductions and hometown phrases are removed", () => {
  for (const intro of ["My name's John", "Name: John Smith", "John Smith here", "this is maria",
    "I'm john", "soy maria", "this is John Smith from Pasadena"]) {
    assert.deepEqual(review(intro),{text:"",removed:true},intro);
    assert.equal(review(intro + ". Do you buy gold?").text,"Do you buy gold?",intro);
  }
});
