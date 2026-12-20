import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import worker from "./dist/server/index.js";
const sqlite=new DatabaseSync(":memory:");
sqlite.exec(readFileSync("drizzle/0000_workspace.sql","utf8"));
const DB={prepare(sql){const stmt=sqlite.prepare(sql);return {bind(...args){return {all:()=>({results:stmt.all(...args)}),first:()=>stmt.get(...args),run:()=>({meta:stmt.run(...args)})}}}},batch:writes=>writes.map(w=>w.run())};
const files=new Map();
const BUCKET={get:k=>({body:files.get(k)}),put:(k,v)=>files.set(k,v),delete:k=>files.delete(k)};
const serve=req=>worker.fetch(req,{DB,BUCKET});
const server=createServer(async(req,res)=>{
const data=[];for await(const chunk of req)data.push(chunk);
const request=new Request("http://"+req.headers.host+req.url,{method:req.method,headers:{...req.headers,"oai-authenticated-user-id":"local-test"},body:data.length?Buffer.concat(data):undefined});
const r=await serve(request);
res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const root="http://127.0.0.1:"+server.address().port;
const call=(path,body,owner="local-test",method=body?"POST":"GET")=>serve(new Request(root+"/api/"+path,{method,headers:{"oai-authenticated-user-id":owner,origin:root,"content-type":"application/json"},body:JSON.stringify(body)}));
try{
assert.equal((await call("state",undefined,"")).status,401);
assert.equal((await call("state")).status,200);
const project=await (await call("items",{kind:"Projects",title:"Launch"})).json();
const task={kind:"Tasks",title:"Prep",status:"To do",project:project._id};
assert.equal((await call("items",task,"other")).status,400);
assert.equal((await call("items",task)).status,200);
assert.equal((await call("items/"+project._id,undefined,"other","DELETE")).status,404);
assert.equal((await call("items/"+project._id,undefined,"local-test","DELETE")).status,200);
assert.equal((await (await call("state")).json()).items[0].project,undefined);
const row={date:"2025-01-01",amount:35.67,status:"Expense",title:"Tools"};
assert.equal((await (await call("import",{rows:[row,row]})).json()).added,1);
const doc=await (await call("items",{kind:"Documents",title:"proof.txt",mime:"text/plain",file:btoa("proof")})).json();
assert.equal(await (await call("files/"+doc._id)).text(),"proof");
assert.equal((await call("files/"+doc._id,undefined,"other")).status,404);
assert.equal((await (await call("state",undefined,"other")).json()).items.length,0);
await call("items/"+doc._id,undefined,"local-test","DELETE");
assert.equal(files.size,0);
console.log("API, isolation, tasks, CSV and document checks passed");
const b=await chromium.launch({channel:"chrome"});
try{
 const p=await b.newPage({reducedMotion:"reduce",viewport:{width:1366,height:920}});
 p.setDefaultTimeout(6500);
 const errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 p.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,120))});
 await p.goto(root);
 await p.getByRole("button",{name:"Open workspace",exact:true}).first().click();
 await p.getByText(/Welcome( back)?,/).waitFor();
 await p.locator('aside').getByText('Settings').click();
 await p.locator("[name=business]").fill("Private test");
 await p.getByText("Save settings").click();
 await p.getByText("Saved",{exact:true}).waitFor();
 await p.reload();
 assert.equal(await p.locator("[name=business]").inputValue(),"Private test");
 await p.setViewportSize({width:390,height:850});
 await p.getByLabel("Toggle sidebar").click();
 await p.locator("aside").getByText("Tasks",{exact:true}).click();
 await p.getByText("Prep",{exact:true}).waitFor();
 await p.goto(root+"/demo/overview");
 await p.getByText(/Welcome( back)?,/).waitFor();
 assert.deepEqual(errors,[]);
 console.log("Chrome landing, saved workspace, mobile tasks, demo and reload passed");
}finally{await b.close()}
}finally{server.close();sqlite.close()}

