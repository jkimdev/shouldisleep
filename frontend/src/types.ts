export interface Config{
 occupation:string; model:'improved'|'original'; weights:number[]; initial:number[]; difficulty:number[]; beta:number[]; alpha:number[]; forget:number[]; gamma:number[]
 rate:number; hours:number; years:number; substeps:number; wait:number; target:number; floor:number; custom:number[]; starts:number[]; annual:number[][]
 income:number;goal:number;cost:number;opportunity:number;discount:number;ai_cost:number;alternative:number;seed:number;runs:number
}
export interface Point {month:number; score:number; skills:number[]; ai:number; hours:number; unused:number; utility:number; allocation:number[]}
export interface Strategy {id:string; expert:number|null; breakeven:number|null; roi:number|null; points:Point[]}
export interface Simulation {strategies:Strategy[]; recommended:string; priority:number[]; delegate:number[]; diagnostics:{step_months:number;max_score_difference:number;candidates:number;method:string}}
export interface Sensitivity {grid:{rate:number;hours:number;winner:string;utility:number}[];waits:{wait:number;utility:number}[];replacement:{factor:number;strategies:{id:string;utility:number}[]}[];marginal:number[];impacts:{key:string;change:number}[]}
export interface Monte {runs:number;seed:number;strategies:{id:string;median:number|null;p05:number|null;p95:number|null;win:number;success:number}[]}
export interface Occupation {name:string;weights:number[]}
export const names:Record<string,string>={A:'지금 바로 공부',B:'푹 자고 공부',C:'반만 자고 공부',D:'최단 전문가 코스',E:'내 맘대로 계획',F:'최고 실력 코스'}
export const skills=['전공 지식','논리·문제 해결','실무 경험','판단력','도구 활용']
export const codes=['K','L','E','J','T']
export const colors=['#e8e8e8','#e0915f','#c7b35a','#6fa8dc','#b392d9','#6cc39a']
export const dashes=['','8 5','2 4','12 3 2 3','4 4','15 7']
export const end=(s:Strategy)=>s.points[s.points.length-1]
export const n=(x:number,d=1)=>x.toLocaleString('ko-KR',{maximumFractionDigits:d})
export const won=(x:number)=>Math.abs(x)>=1e8?n(x/1e8,2)+'억 원':Math.abs(x)>=1e4?n(x/1e4,1)+'만 원':n(x,0)+'원'
export const month=(v:number|null)=>v===null?'기간 안엔 못 돼요':v===0?'처음부터':n(v,1)+'개월'
export const pct=(x:number|null)=>x===null?'산정 불가':n(x*100,1)+'%'
export const esc=(x:unknown)=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
export function table(head:string[],rows:string[][]){return '<div class="table-scroll"><table><thead><tr>'+head.map(v=>'<th scope="col">'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>i?'<td>'+v+'</td>':'<th scope="row">'+v+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>'}
export const icons:Record<string,string>={
 play:'<path d="m8 5 10 7-10 7z"/>',pause:'<path d="M8 5v14M16 5v14"/>',arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
 settings:'<path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
 bookmark:'<path d="M6 3h12v18l-6-4-6 4z"/>',close:'<path d="m5 5 14 14m0-14L5 19"/>',
 chart:'<path d="M3 3v17h18M6 15l4-6 4 3 6-8"/>',layers:'<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
 focus:'<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/>'
}
export const icon=(id:string)=>'<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">'+icons[id]+'</svg>'
export const logo='<svg class="mark" aria-hidden="true" viewBox="0 0 44 36" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M2 28C10 28 11 7 21 7s11 21 21 21" stroke="#6fa8dc"/><path d="M2 28c10 0 11-13 19-13s10 13 21 13" stroke="#b8b8b8"/><path d="M2 28c11 0 14-6 20-6s10 6 20 6"/></svg>'
