import type { LMUModuleResult, ParticipantModuleProgress } from './types';
import type { LMUSectionKey } from './server/constants';
import { transferableSkillCategories } from '@/modules/lmu/transferable-skills/curriculum';
import { calculateTransferableSkillEvidence, buildTransferableSkillCandidatePool } from '@/modules/lmu/transferable-skills/logic';
import { lmuValueById } from '@/modules/lmu/values/curriculum';
import { growthCurriculumById } from '@/modules/lmu/growth/curriculum';
import { xFactorQuestionById } from '@/modules/lmu/x-factor/curriculum';
import { teammatePainPointById } from '@/modules/lmu/teammates/curriculum';
import { supervisorPainPointById } from '@/modules/lmu/supervisor/curriculum';
import { motivatorDefinitions } from '@/modules/lmu/current-motivator-rankings/curriculum';
import { motivatorIds } from '@/modules/lmu/current-motivator-rankings/types';
import { currencyByCode } from '@/lib/currency/currencies';
import { generateSalaryTradeoffs, compensationPerspective } from '@/modules/lmu/salary/tradeoffs';
import type { SalaryResponse } from '@/modules/lmu/salary/types';
import type { TransferableSkillsResponse } from '@/modules/lmu/transferable-skills/types';

type Row=Record<string,unknown>;
export class LMUAnswerError extends Error {}
function check(value:unknown,message:string):asserts value {if(!value)throw new LMUAnswerError(message);}
function row(value:unknown):Row {check(value&&typeof value==='object'&&!Array.isArray(value),'Answers must be an object.');return value as Row;}
function rows(value:unknown):Row[]{check(Array.isArray(value),'An answer list is missing.');return value.map(row);}
function strings(value:unknown):string[]{check(Array.isArray(value)&&value.every(v=>typeof v==='string'),'An answer selection is invalid.');return value as string[];}
function text(value:unknown,max=4000){check(typeof value==='string'&&value.trim()&&value.length<=max,'A required answer is missing or too long.');return value as string;}
function unique(ids:string[],count?:number){check(new Set(ids).size===ids.length&&(count===undefined||ids.length===count),'Selections must have the required number of distinct IDs.');return ids;}
const moduleIds:Record<LMUSectionKey,string>={success_stories:'success-stories',transferable_skills:'transferable-skills',teammates:'teammates',supervisor:'supervisor',values:'values',growth:'growth',location:'location',x_factor:'x-factor',salary:'salary',motivator_rankings:'current-motivator-rankings'};

/** Rebuild a completed artifact from validated answers. Never trust a client-supplied result. */
export function rebuildLMUResult(section:LMUSectionKey,raw:unknown,completedAt:string,context:{topStoryIds?:string[];progress?:ParticipantModuleProgress[]}={}){
 const answer=row(raw),moduleId=moduleIds[section];
 const selected=(key:string,count:number)=>unique(strings(answer[key]),count);
 const finished=()=>text(answer.finalizedAt,80);
 let ranked:Array<{id:string;label:string;rank:number}>=[],highlights:string[]=[],structured:Row={};
 const rank=(items:Array<{id:string;label:string}>)=>items.map((item,index)=>({...item,rank:index+1}));
 if(section==='success_stories'){
  const stories=rows(answer.stories);check(stories.length>=5&&stories.length<=15,'Capture 5 to 15 Success Stories.');unique(stories.map(s=>text(s.id,100)));
  for(const story of stories){text(story.title,300);text(story.story,50000);}
  const selection=row(answer.topThreeSelection),ids=unique(strings(selection.finalStoryIds),3);text(selection.finalizedAt,80);
  ranked=rank(ids.map(id=>{const story=stories.find(s=>s.id===id);check(story,'A selected story is unavailable.');return {id,label:text(story.title,300)};}));structured={stories,finalStoryIds:ids};
 }else if(section==='transferable_skills'){
  finished();const ids=selected('storyIds',3);check(context.topStoryIds&&ids.join('|')===context.topStoryIds.join('|'),'Skills must use your finalized Top 3 stories.');
  const categories=unique(strings(answer.visitedCategoryIds),6);check(transferableSkillCategories.every(c=>categories.includes(c.id)),'Visit all six skill categories.');
  const selections=row(answer.categorySelections);
  for(const [categoryId,rawSkills] of Object.entries(selections)){const category=transferableSkillCategories.find(c=>c.id===categoryId);check(category,'Unknown skill category.');for(const [skillId,storyIds] of Object.entries(row(rawSkills))){check(category.skills.some(s=>s.id===skillId),'Unknown skill.');check(unique(strings(storyIds)).every(id=>ids.includes(id)),'A skill refers to a different story.');}}
  const evidence=calculateTransferableSkillEvidence(ids,selections as TransferableSkillsResponse['categorySelections']),pool=buildTransferableSkillCandidatePool(evidence);const final=selected('finalTopFiveSkillIds',5);check(final.every(id=>pool.includes(id)),'Choose five skills supported by your stories.');
  const order=unique(strings(row(answer.ranking).finalTopTen));check(order.length>=5&&order.length<=10&&order.slice(0,5).join('|')===final.join('|')&&order.every(id=>pool.includes(id)),'The final skill ranking is invalid.');ranked=rank(order.map(id=>({id,label:evidence.find(e=>e.canonicalKey===id)!.label})));structured={evidenceBySkill:evidence,finalTopFive:final,finalTopTen:order};
 }else if(section==='teammates'||section==='supervisor'){
  finished();const pain=rows(answer.selectedPainPoints);check(pain.length===5,'Select five pain points.');const painIds=unique(pain.map(p=>text(p.id,100)),5);const custom=rows(answer.customPainPoints);const curriculum=section==='teammates'?teammatePainPointById:supervisorPainPointById;
  for(const p of pain){check(p.type==='curriculum'?curriculum.has(text(p.id,100)):p.type==='custom'&&custom.some(c=>c.id===p.id&&typeof c.label==='string'&&c.label.trim()),'A pain point is invalid.');}
  const attributes=rows(answer.attributes),ids=selected('finalizedAttributeIds',5);unique(attributes.map(a=>text(a.id,100)));const ordered=ids.map(id=>{const a=attributes.find(a=>a.id===id);check(a&&painIds.includes(text(a.sourcePainPointId,100)),'An attribute must refer to a selected pain point.');text(a.positiveAttribute,1000);return a;});unique(ordered.map(a=>a.sourcePainPointId as string),5);ranked=rank(ordered.map(a=>({id:a.id as string,label:a.positiveAttribute as string})));structured={attributes:ordered};
 }else if(section==='values'){
  finished();const ids=selected('selectedValueIds',5);ranked=rank(ids.map(id=>{const value=lmuValueById.get(id);check(value,'Unknown value.');return {id,label:value.displayLabel};}));const carried=rows(answer.pathwayUValues);check(carried.length<=2,'At most two PathwayU values may be carried over.');for(const value of carried)text(value.label,100);structured={selectedValues:ranked,pathwayUValues:carried};
 }else if(section==='growth'){
  finished();const ids=selected('finalTopFiveIds',5),selectedIds=unique(strings(answer.selectedCandidateIds)),custom=rows(answer.customCandidates),details=row(answer.candidateDetails),edges=row(answer.growthEdges);unique(custom.map(c=>text(c.id,100)));
  const priorities=ids.map(id=>{check(selectedIds.includes(id),'A growth priority was not selected.');const item=growthCurriculumById.get(id)??custom.find(c=>c.id===id);check(item,'Unknown growth idea.');const edge=row(edges[id]);check(['familiar','develop','stretch','experiment','leap'].includes(String(edge.level)),'Choose a Growth Edge for each priority.');const label=typeof details[id]==='string'&&details[id].trim()?text(details[id],160):text(item.displayLabel,120);return {id,label,growthEdge:edge.level,why:edge.why};});ranked=rank(priorities);structured={priorities};
 }else if(section==='location'){
  finished();check(['stay','regional','right-opportunity','very-open'].includes(String(answer.relocationOpenness)),'Choose relocation openness.');const ordered=rows(answer.locations).sort((a,b)=>Number(a.order)-Number(b.order)),active=ordered.slice(0,answer.relocationOpenness==='stay'?1:3);check(active.length===(answer.relocationOpenness==='stay'?1:3),'Complete the active locations.');unique(active.map(a=>text(a.id,100)));
  for(const place of active){text(place.label,300);const reasons=rows(place.prioritizedReasons);check(reasons.length>=1&&reasons.length<=3,'Choose location reasons.');for(const reason of reasons){text(reason.id,100);text(reason.id==='other'?reason.customLabel:reason.label,300);}}
  const primary=answer.relocationOpenness==='stay'?active[0].id:answer.primaryLocationId;check(active.some(p=>p.id===primary),'Choose your primary location.');if(answer.relocationOpenness==='stay')text(answer.stayReason,2000);
  ranked=rank([...active.filter(p=>p.id===primary),...active.filter(p=>p.id!==primary)].map(p=>({id:p.id as string,label:p.label as string})));structured={...answer,locations:active,primaryLocationId:primary};
 }else if(section==='x_factor'){
  finished();const groups=row(answer.responsesByQuestion),items:Row[]=[];for(const [questionId,value] of Object.entries(groups)){check(xFactorQuestionById.has(questionId),'Unknown X-Factor area.');const group=rows(value);check(group.length<=4,'Use at most four responses per X-Factor area.');for(const item of group){check(item.questionId===questionId,'An X-Factor belongs to a different area.');text(item.id,100);text(item.label,120);items.push(item);}}
  unique(items.map(i=>i.id as string));const ids=selected('finalTopFour',4),eight=unique(strings(answer.finalTopEight));check(eight.length>=4&&eight.length<=8&&eight.slice(0,4).join('|')===ids.join('|')&&eight.every(id=>items.some(i=>i.id===id)),'The final X-Factor ranking is invalid.');ranked=rank(ids.map(id=>({id,label:items.find(i=>i.id===id)!.label as string})));structured={xFactors:eight.map(id=>items.find(i=>i.id===id)),finalTopFour:ids};
 }else if(section==='salary'){
  finished();check(currencyByCode.has(String(answer.currency))&&['annual','hourly'].includes(String(answer.compensationPeriod)),'Choose a valid currency and compensation period.');for(const field of ['financialFloor','fiveYearGoal'])check(typeof answer[field]==='number'&&Number.isFinite(answer[field])&&(answer[field] as number)>0,'Compensation amounts must be positive finite numbers.');check(['yes','unsure','no'].includes(String(answer.significantChange))&&['current','past','none','prefer-not'].includes(String(answer.advisorRelationship)),'Complete the financial change and support questions.');
  let canonicalScenarios: SalaryResponse['tradeoffScenarios'];
  if(answer.tradeoffVersion!==undefined){check(answer.tradeoffVersion===1,'Unknown compensation comparison version.');const expected=generateSalaryTradeoffs(answer as unknown as SalaryResponse,context.progress??[]),given=rows(answer.tradeoffScenarios);check(expected.length>0&&expected.length===given.length,'Compensation comparisons must match completed source modules.');for(const scenario of expected){const choice=given.find(s=>s.id===scenario.id);check(choice&&['a','b'].includes(String(choice.choice))&&['easy','somewhat','very'].includes(String(choice.difficulty)),'Complete each compensation comparison.');check(JSON.stringify(row(choice.optionA))===JSON.stringify(scenario.optionA)&&JSON.stringify(row(choice.optionB))===JSON.stringify(scenario.optionB),'Compensation comparison amounts or context changed.');}canonicalScenarios=expected.map(scenario=>{const choice=given.find(value=>value.id===scenario.id)!;return {...scenario,choice:choice.choice as 'a'|'b',difficulty:choice.difficulty as 'easy'|'somewhat'|'very',why:typeof choice.why==='string'?choice.why.slice(0,400):undefined};});}
  if(answer.compensationReflection!==undefined)check(typeof answer.compensationReflection==='string'&&answer.compensationReflection.length<=2000,'The compensation reflection is too long.');
  highlights=[`${answer.currency} ${answer.financialFloor}`,`${answer.currency} ${answer.fiveYearGoal}`];structured={...answer,tradeoffScenarios:canonicalScenarios??[],compensationPerspective:compensationPerspective(canonicalScenarios??[])};
 }else{
  const ids=selected('orderedMotivatorIds',8);check(motivatorIds.every(id=>ids.includes(id)),'Confirm all eight motivators.');if(answer.topPriorityReflection!==undefined)check(typeof answer.topPriorityReflection==='string'&&answer.topPriorityReflection.length<=700,'Your reflection must be at most 700 characters.');ranked=rank(ids.map(id=>({id,label:motivatorDefinitions.find(m=>m.id===id)!.label})));structured={orderedMotivatorIds:ids,topPriorityReflection:answer.topPriorityReflection??''};
 }
 if(!highlights.length)highlights=ranked.map(item=>item.label);
 const result:LMUModuleResult={moduleId,completedAt,highlights,rankedItems:ranked,structuredData:structured};
 return {result,derivedResults:structured};
}
