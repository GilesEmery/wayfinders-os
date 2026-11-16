import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
registerHooks({resolve(s,c,next){let p;if(s.startsWith('@/'))p=resolve(root,s.slice(2));else if(s.startsWith('.')&&c.parentURL?.startsWith('file:'))p=resolve(dirname(fileURLToPath(c.parentURL)),s);if(p&&!existsSync(p)&&existsSync(p+'.ts'))p+='.ts';if(p&&existsSync(p))return{url:pathToFileURL(p).href,shortCircuit:true};return next(s,c)},load(url,c,next){if(url.endsWith('.ts'))return{format:'module',source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText,shortCircuit:true};return next(url,c)}});
const {rebuildLMUResult,LMUAnswerError}=await import('../../lib/experiences/lmu/result-rebuild.ts');
const sections={ 'success-stories':'success_stories','transferable-skills':'transferable_skills',teammates:'teammates',supervisor:'supervisor',values:'values',growth:'growth',location:'location','x-factor':'x_factor',salary:'salary','current-motivator-rankings':'motivator_rankings'};
for(const fixture of ['completed-stay','completed-relocation']){
 const data=JSON.parse(readFileSync(resolve(root,'scripts/performance/fixtures/lmu/'+fixture+'.json'),'utf8'));
 const progress=data.experiences['life-mapping-u-original'].moduleProgress;
 const topStoryIds=progress.find(p=>p.moduleId==='success-stories').responses.topThreeSelection.finalStoryIds;
 for(const p of progress)test(`${fixture}: rebuilds ${p.moduleId} from validated answers`,()=>{const rebuilt=rebuildLMUResult(sections[p.moduleId],p.responses,'2026-11-16T12:00:00Z',{topStoryIds,progress});assert.equal(rebuilt.result.moduleId,p.moduleId);assert.ok(rebuilt.result.highlights.length);assert.equal(rebuilt.result.completedAt,'2026-11-16T12:00:00Z');if(p.moduleId==='location')assert.equal(rebuilt.result.rankedItems.length,fixture.endsWith('stay')?1:3);});
 test(`${fixture}: rejects forged skill links, duplicate values, deleted X-Factors and altered salary options`,()=>{
  const get=id=>structuredClone(progress.find(p=>p.moduleId===id).responses);
  const skills=get('transferable-skills');skills.storyIds[0]='another-attempt';assert.throws(()=>rebuildLMUResult('transferable_skills',skills,'now',{topStoryIds,progress}),LMUAnswerError);
  const values=get('values');values.selectedValueIds[1]=values.selectedValueIds[0];assert.throws(()=>rebuildLMUResult('values',values,'now'),LMUAnswerError);
  const x=get('x-factor');x.finalTopFour[0]='deleted';assert.throws(()=>rebuildLMUResult('x_factor',x,'now'),LMUAnswerError);
  const salary=get('salary');salary.tradeoffScenarios[0].optionA.amount=1;assert.throws(()=>rebuildLMUResult('salary',salary,'now',{progress}),LMUAnswerError);
 });
}
for(const section of Object.values(sections))test(`${section}: blank final answers cannot become a completed result`,()=>assert.throws(()=>rebuildLMUResult(section,{},'now'),LMUAnswerError));
