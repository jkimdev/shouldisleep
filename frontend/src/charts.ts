import {colors,dashes,n,esc,codes} from './types'
export interface Series {id:string;name:string;data:number[];color?:string;dash?:string}
type ChartInstance={setOption:(opt:any)=>void;dispose:()=>void;resize:()=>void}
let factory:((el:HTMLElement)=>ChartInstance)|null=null
export function installECharts(f:typeof factory){factory=f}
export interface Graph {title:string;unit:string;axis?:string;labels:number[];series:Series[];format?:(v:number)=>string;min?:number;max?:number;target?:number;range?:boolean}
export function drawChart(host:HTMLElement,g:Graph){
 let lo=0, hi=g.labels.length-1
 const selected=new Set(g.series.map(s=>s.id))
 const format=g.format??((v)=>n(v,1))
 const axis=g.axis??'개월'
 host.innerHTML='<div class="chart-unit">'+esc(g.unit)+'</div><div class="plot" tabindex="0" role="group" aria-label="'+esc(g.title)+' 그래프. 방향키로 상세 값 보기"></div><div class="graph-tip" hidden></div><div class="legend">'+g.series.map((s,i)=>'<button type="button" aria-pressed="true" data-key="'+esc(s.id)+'"><svg width="22" height="10"><line x1="0" x2="22" y1="5" y2="5" stroke="'+(s.color??colors[i%6])+'" stroke-width="2" stroke-dasharray="'+(s.dash??dashes[i%6])+'"/></svg>'+esc(s.name)+'</button>').join('')+'</div>'
 if(g.range!==false&&hi>1)host.insertAdjacentHTML('beforeend','<details class="zoom"><summary>일부만 크게 보기</summary><div class="zoom-controls"><label>시작 <input type="range" min="0" max="'+hi+'" value="0"></label><label>끝 <input type="range" min="0" max="'+hi+'" value="'+hi+'"></label><output></output></div></details>')
 const plot=host.querySelector<HTMLElement>('.plot')!, tip=host.querySelector<HTMLElement>('.graph-tip')!
 let instance:ChartInstance|null=null
 let observer:ResizeObserver|undefined
 if(factory){instance=factory(plot);if(typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(()=>instance?.resize());observer.observe(plot)}}
 let cursor=0
 function describe(i:number){
  cursor=Math.max(lo,Math.min(hi,i));tip.hidden=false
  tip.textContent=n(g.labels[cursor],3)+axis+'  ·  '+g.series.filter(s=>selected.has(s.id)).map(s=>s.name+' '+format(s.data[cursor])).join('  /  ')
 }
 plot.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();describe(cursor+(e.key==='ArrowRight'?1:-1))}}
 plot.onpointermove=e=>{const box=plot.getBoundingClientRect();if(box.width)describe(Math.round(lo+Math.max(0,Math.min(1,((e.clientX-box.left)/box.width*720-52)/646))*(hi-lo)))}
 plot.onpointerleave=()=>{tip.hidden=true}
 const ranges=Array.from(host.querySelectorAll<HTMLInputElement>('input[type=range]'))
 function render(){
  const visible=g.series.filter(s=>selected.has(s.id))
  const values=visible.flatMap(s=>s.data.slice(lo,hi+1))
  const bottom=g.min??Math.min(0,...values),top=g.max??Math.max(bottom+1,...values)
  const label=(i:number)=>n(g.labels[i],2)+axis
  if(instance){
   instance.setOption({animation:false,backgroundColor:'transparent',textStyle:{color:'#bcbcbc'},grid:{top:12,right:18,left:8,bottom:8,containLabel:true},tooltip:{trigger:'axis',backgroundColor:'#242424',textStyle:{color:'#eee'},confine:true},xAxis:{type:'category',data:g.labels.slice(lo,hi+1).map((_,i)=>label(i+lo)),axisLabel:{color:'#aaa'},axisLine:{lineStyle:{color:'#474747'}}},yAxis:{type:'value',min:bottom,max:top,axisLabel:{color:'#aaa',formatter:format},splitLine:{lineStyle:{color:'#343434',type:'dashed'}}},series:g.series.map((s,i)=>({name:s.name,type:'line',symbol:'none',data:selected.has(s.id)?s.data.slice(lo,hi+1):[],lineStyle:{color:s.color??colors[i%6],width:2,type:(s.dash??dashes[i%6]).split(' ').filter(Boolean).map(Number)},markLine:i===0&&g.target!=null?{silent:true,symbol:'none',lineStyle:{color:'#777',type:'dashed'},label:{show:false},data:[{yAxis:g.target}]}:undefined}))})
  }else{
   const X=(i:number)=>52+646*(i-lo)/Math.max(1,hi-lo),Y=(v:number)=>190-170*(v-bottom)/(top-bottom)
   const grid=Array.from({length:5},(_,i)=>{const v=bottom+(top-bottom)*i/4,y=Y(v);return '<path class="gridline" d="M52 '+y+'H698"/><text x="43" y="'+(y+4)+'" text-anchor="end">'+esc(format(v))+'</text>'}).join('')
   const ticks=Array.from(new Set(Array.from({length:6},(_,i)=>Math.round(lo+(hi-lo)*i/5)))).map(i=>'<text x="'+X(i)+'" y="213" text-anchor="middle">'+esc(label(i))+'</text>').join('')
   const guide=g.target!=null&&g.target<=top&&g.target>=bottom?'<path stroke="#666" stroke-dasharray="3 5" d="M52 '+Y(g.target)+'H698"/>':''
   const curves=g.series.map((s,j)=>selected.has(s.id)?'<polyline vector-effect="non-scaling-stroke" fill="none" stroke="'+(s.color??colors[j%6])+'" stroke-width="2" stroke-linejoin="round" stroke-dasharray="'+(s.dash??dashes[j%6])+'" points="'+s.data.slice(lo,hi+1).map((v,k)=>X(k+lo).toFixed(2)+','+Y(v).toFixed(2)).join(' ')+'"/>':'').join('')
   plot.innerHTML='<svg viewBox="0 0 720 223" role="img" aria-label="'+esc(g.title)+'">'+grid+ticks+guide+curves+'</svg>'
  }
  const out=host.querySelector('output');if(out)out.textContent=label(lo)+' – '+label(hi)
 }
 ranges.forEach((r,i)=>r.oninput=()=>{if(i===0){lo=Math.min(+r.value,hi-1);r.value=String(lo)}else{hi=Math.max(+r.value,lo+1);r.value=String(hi)}render()})
 host.querySelectorAll<HTMLButtonElement>('.legend button').forEach(b=>b.onclick=()=>{const k=b.dataset.key!;if(selected.has(k)){if(selected.size===1)return;selected.delete(k)}else selected.add(k);b.setAttribute('aria-pressed',String(selected.has(k)));render()})
 render()
 return ()=>{observer?.disconnect();instance?.dispose()}
}
export function radar(values:number[],before:number[]){
 const pos=(i:number,v:number)=>{const a=i*2*Math.PI/5-Math.PI/2;return [140+Math.cos(a)*v*.82,105+Math.sin(a)*v*.82]}
 const ring=(v:number[])=>v.map((x,i)=>pos(i,x).join(',')).join(' ')
 const lines=[25,50,75,100].map(x=>'<polygon points="'+ring(Array(5).fill(x))+'" fill="none" stroke="#484848"/>').join('')
 const labels=codes.map((c,i)=>{const [x,y]=pos(i,119);return '<text x="'+x+'" y="'+(y+4)+'" text-anchor="middle">'+c+'</text>'}).join('')
 return '<svg class="radar" viewBox="0 0 280 210" role="img" aria-label="지금과 나중 실력 모양">'+lines+'<polygon points="'+ring(before)+'" fill="none" stroke="#999" stroke-dasharray="3 3"/><polygon points="'+ring(values)+'" fill="#ddd" fill-opacity=".12" stroke="#ddd" stroke-width="2"/>'+labels+'</svg>'
}
