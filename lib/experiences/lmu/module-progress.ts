import type {SalaryResponse,SalaryScreen} from '@/modules/lmu/salary/types';
import type {XFactorResponse} from '@/modules/lmu/x-factor/types';
export function salaryStepsFor(response:SalaryResponse):SalaryScreen[]{
 const steps:SalaryScreen[]=['introduction','context','goal','range','realities'];
 if((response.fiveYearGoal??0)<(response.financialFloor??0))steps.push('floor-check');
 steps.push('tradeoff-intro');
 // Reserve the personalized comparisons before they are generated, so the denominator stays stable.
 if(!response.tradeoffVersion||(response.tradeoffScenarios?.length??0)>0)steps.push('tradeoff');
 steps.push('perspective','change','support','review','final');return steps;
}
export function xFactorProgress(response:XFactorResponse){
 const screen=response.resumeScreen;
 const step=screen==='introduction'?1:screen==='questions'?2+Math.min(7,Math.max(0,response.questionIndex)):screen==='local-ranking'?10:screen==='collection'?11:screen==='global-ranking'?12:screen==='close-review'?13:screen==='top-eight'?14:15;
 return {step,total:15};
}

/** Capture editor/collection are alternate views of one task, not sequential stages. */
export function successStoryPreviousScreen(screen:import('@/modules/lmu/success-stories/types').SuccessStoriesScreen,hasStories:boolean):import('@/modules/lmu/success-stories/types').SuccessStoriesScreen {
 if(screen==='editor')return hasStories?'collection':'introduction';
 if(screen==='top-three-intro')return 'collection';
 if(screen==='comparison'||screen==='top-three-review')return 'top-three-intro';
 return 'introduction';
}

/** Back/Continue must resume existing narrowing instead of reusing completed group IDs in a new run. */
export function xFactorNarrowingDestination(response:XFactorResponse):'top-eight'|'close-review'|'global-ranking'|undefined {
 if(response.finalTopFour.length===4)return 'top-eight';
 const pending=response.globalGroups.find(group=>!response.globalRankings.some(rank=>rank.groupId===group.id));
 return pending?(pending.phase==='close'?'close-review':'global-ranking'):undefined;
}
