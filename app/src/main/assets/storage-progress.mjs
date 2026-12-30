import {keepFor} from './barcache.mjs';
// Same capped bar counts as the interval rows; cache presence is not completion.
export function storageProgress(targets,intervals,counts,level){
 let have=0,want=0,entries=0,full=0;
 for(const t of targets)for(const iv of intervals){
  const limit=keepFor(iv,level),key=t.provider+':'+t.symbol+':'+iv;
  const n=Math.max(0,Math.min(limit,Number(counts.get(key))||0));
  have+=n;want+=limit;if(n>0)entries++;if(n===limit)full++;
 }
 return {have,want,entries,full,total:targets.length*intervals.length,percent:want?100*have/want:0};
}
