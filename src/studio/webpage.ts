/** A board as one web page, to look at in any browser: a picture of each canvas, with its folders and links still there to click. */
export interface Sheet { id: string; name: string; up: string | null; w: number; h: number; src: string; spots: { x: number; y: number; w: number; h: number; to?: string; url?: string; name: string }[] }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function webPage(name: string, sheets: Sheet[], look: { paper: string; panel: string; ink: string; soft: string }): string {
  const data = JSON.stringify(sheets).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${esc(name)}</title>
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:${look.paper};color:${look.ink};font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,system-ui,sans-serif}
#stage{position:fixed;inset:0;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}#stage.on{cursor:grabbing}
#world{position:absolute;left:0;top:0;transform-origin:0 0}#world img{display:block;width:100%;height:100%;pointer-events:none}
#world a{position:absolute;border-radius:8px;cursor:pointer}#world a:hover,#world a:focus-visible{outline:2px solid ${look.ink};outline-offset:3px}
.bar{position:fixed;display:flex;align-items:center;gap:2px;padding:4px;border-radius:99px;background:${look.panel};box-shadow:0 0 0 1px color-mix(in srgb,${look.ink} 9%,transparent),0 6px 20px rgb(0 0 0/.22)}
#path{left:16px;top:16px;max-width:calc(100vw - 32px)}#zoom{right:16px;bottom:16px}
button{font:inherit;color:${look.soft};background:none;border:0;border-radius:99px;height:32px;min-width:32px;padding:0 12px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
button:hover{background:color-mix(in srgb,${look.ink} 9%,transparent);color:${look.ink}}button:focus-visible{outline:2px solid ${look.ink};outline-offset:1px}button[aria-current]{color:${look.ink};font-weight:600}
#zoom button{padding:0 8px;font-variant-numeric:tabular-nums}
</style></head><body>
<div id="stage"><div id="world"></div></div><nav id="path" class="bar" aria-label="Where you are"></nav>
<div id="zoom" class="bar"><button aria-label="Zoom out" data-by=".8">−</button><button id="pct" title="Fit it all on screen">100%</button><button aria-label="Zoom in" data-by="1.25">+</button></div>
<script>
const S=${data},by=Object.fromEntries(S.map(s=>[s.id,s])),$=i=>document.getElementById(i),stage=$('stage'),world=$('world'),seen={};
let s,c;const put=()=>{world.style.transform='translate('+c.x+'px,'+c.y+'px) scale('+c.k+')';$('pct').textContent=Math.round(c.k*100)+'%'};
const fit=()=>{const k=Math.min(innerWidth/s.w,(innerHeight-60)/s.h,1);c={k,x:(innerWidth-s.w*k)/2,y:(innerHeight+40-s.h*k)/2};put()};
const zoom=(f,x=innerWidth/2,y=innerHeight/2)=>{const k=Math.min(4,Math.max(.05,c.k*f));c={k,x:x-(x-c.x)*k/c.k,y:y-(y-c.y)*k/c.k};put()};
function go(id){if(s)seen[s.id]=c;s=by[id];if(!s)return;world.style.width=s.w+'px';world.style.height=s.h+'px';const im=new Image;im.src=s.src;im.alt=s.name;im.draggable=false;
world.replaceChildren(im,...s.spots.map(p=>{const a=document.createElement('a');a.href=p.url||'#';a.title=p.url||'Open '+p.name;a.setAttribute('aria-label',p.name);a.draggable=false;a.style.cssText='left:'+p.x+'px;top:'+p.y+'px;width:'+p.w+'px;height:'+p.h+'px';
if(p.url){a.target='_blank';a.rel='noopener noreferrer'}a.onclick=e=>{if(far){e.preventDefault();return}if(p.to){e.preventDefault();go(p.to)}};return a}));
const trail=[];for(let t=s;t;t=by[t.up])trail.unshift(t);$('path').replaceChildren(...trail.map(t=>{const b=document.createElement('button');b.textContent=t.name;if(t===s)b.setAttribute('aria-current','page');b.onclick=()=>go(t.id);return b}));
if(seen[id]){c=seen[id];put()}else fit()}
const at=new Map;let far=false;
stage.onpointerdown=e=>{if(!at.size)far=false;at.set(e.pointerId,[e.clientX,e.clientY])};
addEventListener('pointermove',e=>{const was=at.get(e.pointerId);if(!was)return;const now=[e.clientX,e.clientY];if(at.size===1){const dx=now[0]-was[0],dy=now[1]-was[1];if(!far&&Math.hypot(dx,dy)<4)return;far=true;stage.className='on';c.x+=dx;c.y+=dy;put()}
else{const o=[...at].find(([i])=>i!==e.pointerId)[1],d=p=>Math.hypot(p[0]-o[0],p[1]-o[1])||1;far=true;zoom(d(now)/d(was),(now[0]+o[0])/2,(now[1]+o[1])/2)}at.set(e.pointerId,now)});
for(const t of['pointerup','pointercancel'])addEventListener(t,e=>{at.delete(e.pointerId);if(!at.size)stage.className=''});
stage.addEventListener('wheel',e=>{e.preventDefault();if(e.ctrlKey||e.metaKey)zoom(Math.exp(-e.deltaY*.01),e.clientX,e.clientY);else{c.x-=e.deltaX;c.y-=e.deltaY;put()}},{passive:false});
document.querySelectorAll('[data-by]').forEach(b=>b.onclick=()=>zoom(+b.dataset.by));$('pct').onclick=fit;
addEventListener('keydown',e=>{if(e.key==='+'||e.key==='=')zoom(1.25);if(e.key==='-')zoom(.8);if(e.key==='0')fit();if(e.key==='Escape'&&s.up)go(s.up)});addEventListener('resize',fit);
go(S[0].id);
</script></body></html>`;
}
