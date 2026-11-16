import { LMU_ORIGINAL_EXPERIENCE_ID } from "@/lib/experiences/lmu/original-journey";
import { getModuleProgress, saveModuleProgress } from "@/lib/experiences/lmu/storage";
import { xFactorQuestionById } from "./curriculum";
import type { XFactorResponse } from "./types";
const MODULE_ID = "x-factor";
export const emptyXFactorResponse = (): XFactorResponse => ({ responsesByQuestion: {}, questionIndex: 0, localRankingQuestionIndex: 0, localDrafts: {}, localRankings: {}, globalGroups: [], globalRankings: [], globalDrafts: {}, derivedRelationships: [], activeStackHeads: [], eliminatedFromTopFour: [], eliminatedFromTopEight: [], algorithmicTopFour: [], algorithmicTopEight: [], finalTopFour: [], finalTopEight: [], participantInteractions: 0, resumeScreen: "introduction" });
export const allXFactorItems = (response: XFactorResponse) => Object.entries(response.responsesByQuestion).filter(([id])=>xFactorQuestionById.has(id)).flatMap(([questionId,items])=>items.filter((item)=>item.questionId===questionId&&Boolean(item.label.trim())));
export function normalizeXFactorResponse(stored?:Partial<XFactorResponse>):XFactorResponse {
 const response={...emptyXFactorResponse(),...stored};
 const responsesByQuestion=Object.fromEntries(Object.entries(response.responsesByQuestion).filter(([id])=>xFactorQuestionById.has(id)).map(([questionId,items])=>[questionId,items.filter(item=>item.questionId===questionId)]));
 const ids=new Set(Object.values(responsesByQuestion).flat().filter(item=>item.label.trim()).map(item=>item.id));
 const cleanOrders=(orders:Record<string,string[]>)=>Object.fromEntries(Object.entries(orders).filter(([id])=>xFactorQuestionById.has(id)).map(([questionId,order])=>[questionId,[...new Set(order)].filter(id=>ids.has(id)&&(responsesByQuestion[questionId]??[]).some(item=>item.id===id))]));
 const globalGroups=response.globalGroups.map(group=>({...group,itemIds:group.itemIds.filter(id=>ids.has(id))})).filter(group=>group.itemIds.length>1);
 const groups=new Map(globalGroups.map(group=>[group.id,group.itemIds]));
 const localCount=Object.values(responsesByQuestion).filter(items=>items.filter(item=>item.label.trim()).length>1).length;
 const finalTopFour=[...new Set(response.finalTopFour.filter(id=>ids.has(id)))];
 let resumeScreen=response.resumeScreen;
 if(resumeScreen==="local-ranking"&&!localCount)resumeScreen=ids.size>=4?"collection":"questions";
 if(["final","top-eight"].includes(resumeScreen)&&finalTopFour.length!==4)resumeScreen=ids.size>=4?"collection":"questions";
 if(["global-ranking","close-review"].includes(resumeScreen)&&!globalGroups.length)resumeScreen=ids.size>=4?"collection":"questions";

 const globalRankings=response.globalRankings.filter(rank=>groups.has(rank.groupId)&&rank.orderedItemIds.length===groups.get(rank.groupId)!.length&&rank.orderedItemIds.every(id=>groups.get(rank.groupId)!.includes(id)));
 return {...response,responsesByQuestion,resumeScreen,localRankingQuestionIndex:Math.max(0,Math.min(Math.max(0,localCount-1),response.localRankingQuestionIndex)),questionIndex:Math.max(0,Math.min(7,response.questionIndex)),localDrafts:cleanOrders(response.localDrafts),localRankings:cleanOrders(response.localRankings),globalGroups,globalRankings,globalDrafts:Object.fromEntries(Object.entries(response.globalDrafts).filter(([group])=>groups.has(group)).map(([group,order])=>[group,order.filter(id=>groups.get(group)!.includes(id))])),finalTopFour,finalTopEight:response.finalTopEight.filter(id=>ids.has(id))};
}
export function saveXFactorResponse(response: XFactorResponse, complete = false) {
  const existing = getModuleProgress(LMU_ORIGINAL_EXPERIENCE_ID, MODULE_ID); const items = allXFactorItems(response); const byId = new Map(items.map((item) => [item.id, item]));
  const valid = response.finalTopFour.length === 4 && new Set(response.finalTopFour).size === 4 && response.finalTopFour.every((id)=>byId.has(id)) && Boolean(response.finalizedAt); const status = complete && valid ? "completed" : existing?.status === "completed" && valid ? "completed" : "in-progress";
  const completedAt = status === "completed" ? existing?.completedAt ?? new Date().toISOString() : undefined;
  const structured = response.finalTopEight.flatMap((id, index) => { const item = byId.get(id); return item ? [{ ...item, localRank: (response.localRankings[item.questionId]?.indexOf(id) ?? -1) + 1 || undefined, sourceQuestion: xFactorQuestionById.get(item.questionId)?.title, algorithmicGlobalRank: response.algorithmicTopEight.indexOf(id) + 1 || undefined, finalRank: index + 1, originalStack: response.localRankings[item.questionId] ?? [] }] : []; });
  saveModuleProgress(LMU_ORIGINAL_EXPERIENCE_ID, { moduleId: MODULE_ID, status, startedAt: existing?.startedAt ?? new Date().toISOString(), completedAt, responses: response as unknown as Record<string, unknown>, derivedResults: { algorithmicTopFour: response.algorithmicTopFour, algorithmicTopEight: response.algorithmicTopEight, finalTopFour: response.finalTopFour, finalTopEight: response.finalTopEight, relationships: response.derivedRelationships }, result: status === "completed" ? { moduleId: MODULE_ID, completedAt, highlights: response.finalTopFour.map((id) => byId.get(id)?.label ?? id), rankedItems: response.finalTopFour.map((id, index) => ({ id, label: byId.get(id)?.label ?? id, rank: index + 1 })), structuredData: { xFactors: structured, localRankings: response.localRankings, relationships: response.derivedRelationships } } : existing?.result });
}
export function completeXFactor(response: XFactorResponse) { saveXFactorResponse(response, true); }
