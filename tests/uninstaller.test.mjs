import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,mkdir,writeFile,readFile,access,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { uninstall } from "../scripts/uninstall.mjs";
const fake=`import {readFile,writeFile,rm}from'node:fs/promises';import path from'node:path';const home=process.env.CODEX_HOME||"unused",args=process.argv.slice(2),file=path.join(home,'market.json');if(args[0]==='--version'){console.log('codex-cli test');}else if(args[2]==='list'){let markets=[];try{markets=JSON.parse(await readFile(file,'utf8'));}catch{}console.log(JSON.stringify({marketplaces:markets}));}else if(args[1]==='remove'){let n=0;try{n=Number(await readFile(path.join(home,'locked-count'),'utf8'));}catch{}if(n>0){await writeFile(path.join(home,'locked-count'),String(n-1));console.error('os error 32');process.exit(1);}await rm(path.join(home,'plugins/cache/agentus-local/agentus-trace'),{recursive:true,force:true});console.log('{}');}else if(args[2]==='remove'){await writeFile(file,'[]');console.log('{}');}else process.exitCode=1;`;
for(const scenario of ["normal","foreign","locked"]) { const foreign=scenario==="foreign"; test(`卸载限定自身范围；其他插件市场${foreign?'拒绝移除':'与聊天数据保留'}`,async t=>{
 const home=await mkdtemp(path.join(tmpdir(),'agentus-uninstall-test-'));t.after(async()=>{assert.equal(path.dirname(home),path.resolve(tmpdir()));assert.ok(path.basename(home).startsWith('agentus-uninstall-test-'));await rm(home,{recursive:true,force:true});});
 const own=path.join(home,'agentus-trace'),market=path.join(own,'marketplace'),plugin=path.join(market,'plugins/agentus-trace/.codex-plugin');
 await mkdir(path.join(market,'.agents/plugins'),{recursive:true});await mkdir(plugin,{recursive:true});
 await writeFile(path.join(plugin,'plugin.json'),JSON.stringify({name:'agentus-trace'}));
 await writeFile(path.join(market,'.agents/plugins/marketplace.json'),JSON.stringify({name:'agentus-local',plugins:[{name:'agentus-trace'},...(foreign?[{name:'other'}]:[])]}));
 await writeFile(path.join(home,'market.json'),JSON.stringify([{name:'agentus-local',root:market}]));
 const cache=path.join(home,'plugins/cache/agentus-local/agentus-trace/0.1.7');await mkdir(cache,{recursive:true});await writeFile(path.join(cache,'sentinel'),'runtime');
 await mkdir(path.join(home,'sessions'));await writeFile(path.join(home,'sessions','synthetic.txt'),'keep chat');
 const cli=path.join(home,'fake-cli.mjs');await writeFile(cli,fake); if(scenario==='locked')await writeFile(path.join(home,'locked-count'),'1');
 if(foreign){await assert.rejects(uninstall({home,codex:cli}),/其他来源/);await access(own);await access(cache);}
 else{await uninstall({home,codex:cli,waitMs:1000,retryDelayMs:10});await assert.rejects(access(own));await assert.rejects(access(cache));await uninstall({home,codex:cli});}
 assert.equal(await readFile(path.join(home,'sessions','synthetic.txt'),'utf8'),'keep chat');
});
}
