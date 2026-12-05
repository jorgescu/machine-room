import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import {encode,decode,MachineError} from "../packages/machine-core/isa.ts";
import {assemble} from "../packages/machine-core/assembler.ts";
import {execute} from "../packages/machine-core/step.ts";
const cfg=JSON.parse(readFileSync(0,"utf8"));
const canonical = new Set([0xf000]);
for(let r=0;r<4;r++) {
 for(let n=0;n<256;n++)for(const op of [1,2,3])canonical.add((op<<12)|(r<<10)|n);
 for(let n=0;n<4;n++){
  for(const op of [2,3])canonical.add((op<<12)|(r<<10)|512|n);
  for(const op of [4,5,6])canonical.add((op<<12)|(r<<10)|(n<<8));
 }
}
for(const op of [7,8])for(let n=0;n<256;n++)canonical.add((op<<12)|n);
let accepted=0,rejected=0;
for(let word=0;word<65536;word++){
 let valid=false;
 try{const instruction=decode(word);if(encode(instruction)!==word)throw Error("roundtrip");valid=true;}
 catch(e){if(!(e instanceof MachineError))throw e;}
 if(valid!==canonical.has(word))throw Error("Word classification differs from independent opcode masks: "+word);
 if(valid)accepted++;else rejected++;
}
const golden=JSON.parse(readFileSync("fixtures/golden.json"));
const programs=Object.entries(golden).map(([id,g])=>{
 const assembled=assemble(readFileSync("fixtures/"+id+".asm","utf8")).words;
 if(JSON.stringify(assembled)!==JSON.stringify(g.words.map(x=>parseInt(x,16))))throw Error("assembler mismatch "+id);
 return {id,words:assembled};
});
const code=assemble(readFileSync("fixtures/triangle.asm","utf8")).words;
function batch(){for(let j=0;j<cfg.batch;j++)execute(code);}
for(let i=0;i<cfg.warmup;i++)batch();
const measurements=[];
for(let i=0;i<cfg.blocks;i++){const start=performance.now();batch();measurements.push((performance.now()-start)/cfg.batch);}
console.log(JSON.stringify({version:process.version,accepted,rejected,programs,measurements}));
