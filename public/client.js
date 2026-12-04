(() => {
const $=id=>document.getElementById(id), canvas=$("game"), ctx=canvas.getContext("2d"), mapCanvas=$("map"), map=mapCanvas?.getContext("2d");
const skins=[
 {name:"Ocean",a:"#18c7d5",b:"#d9ffff",dark:"#087f9b"},
 {name:"Sunset",a:"#ff665b",b:"#ffe0b0",dark:"#a92f55"},
 {name:"Violet",a:"#a66cff",b:"#f5d8ff",dark:"#5937ad"}
];
const assetImages={bg:new Image(),head:skins.map(()=>new Image()),body:skins.map(()=>new Image())};
assetImages.bg.src="/assets/arena-background.svg";
skins.forEach((s,i)=>{assetImages.head[i].src=`/assets/head-${s.name.toLowerCase()}.svg`;assetImages.body[i].src=`/assets/body-${s.name.toLowerCase()}.svg`});
let bgPattern=null,skin=0,socket=null,playerId=null,state={players:[],foods:[],online:0},playing=false,pointer=null,joyOrigin=null,boost=false,lastFrame=0,lastInputAt=0,camera={x:0,y:0},visualPlayers=new Map(),local={x:5000,y:5000,angle:0,score:0,segments:[],name:"Player"};
const WORLD=10000;
const qualityModes={high:{dpr:1.5,glow:1,detail:1,bodyStep:1},medium:{dpr:1.25,glow:.45,detail:.65,bodyStep:2},low:{dpr:1,glow:0,detail:.2,bodyStep:3}};
let quality="high";
function resize(){const q=qualityModes[quality]||qualityModes.high,dpr=Math.min(devicePixelRatio||1,q.dpr);canvas.width=Math.max(1,Math.floor(innerWidth*dpr));canvas.height=Math.max(1,Math.floor(innerHeight*dpr));ctx.setTransform(dpr,0,0,dpr,0,0);if(bgPattern===null&&assetImages.bg.complete&&assetImages.bg.naturalWidth)bgPattern=ctx.createPattern(assetImages.bg,"repeat")}
addEventListener("resize",resize);
function loadSettings(){try{const s=JSON.parse(localStorage.wormSettings||"{}");quality=["high","medium","low"].includes(s.quality)?s.quality:"high";$("quality").value=quality;$("joySize").value=s.joySize||110;$("sensitivity").value=s.sensitivity||100;$("sound").value=s.sound??35}catch{quality="high";$("quality").value="high"}resize()}
function saveSettings(){localStorage.wormSettings=JSON.stringify({quality:$("quality").value,joySize:$("joySize").value,sensitivity:$("sensitivity").value,sound:$("sound").value})}
loadSettings();
function skinUpdate(){const s=skins[skin];$("skinPreview").style.background=`repeating-linear-gradient(90deg,${s.a} 0 14px,${s.b} 14px 19px)`;$("skinName").textContent=s.name}
$("skinPrev").onclick=()=>{skin=(skin+skins.length-1)%skins.length;skinUpdate()};$("skinNext").onclick=()=>{skin=(skin+1)%skins.length;skinUpdate()};skinUpdate();
$("settings").onclick=()=>$("settingsPanel").classList.remove("hidden");$("closeSettings").onclick=()=>{$("settingsPanel").classList.add("hidden");saveSettings()};
["quality","joySize","sensitivity","sound"].forEach(id=>$(id).oninput=()=>{if(id==="quality"){quality=$("quality").value;resize()}if(id==="joySize")applyJoySize();saveSettings()});
function applyJoySize(){const n=Number($("joySize").value)||110;$("joystick").style.width=n+"px";$("joystick").style.height=n+"px";$("joystick").style.margin=`-${n/2}px 0 0 -${n/2}px`}
applyJoySize();
$("fullscreen").onclick=()=>{if(!document.fullscreenElement)document.documentElement.requestFullscreen?.();else document.exitFullscreen?.()};
$("leaders").onclick=()=>{$("menuMessage").textContent="Live leaderboard appears in the arena after connecting."};
function endpoint(){const region=$("region").value,endpoints=window.WORM_SERVER_ENDPOINTS||{};return endpoints[region]||""}
function setStatus(msg,ok=false){$("serverStatus").textContent=msg;$("statusDot").parentElement.classList.toggle("connected",ok)}
function connect(){
 const url=endpoint();if(!url){setStatus("Server not deployed");$("menuMessage").textContent="Deploy the Cloudflare Worker and set this region's WebSocket endpoint in server-config.js.";return false}
 try{socket=new WebSocket(url)}catch(e){setStatus("Connection failed");return false}
 setStatus("Connecting…");
 socket.onopen=()=>{setStatus("Connected",true);$("menuMessage").textContent="Connected to game server.";socket.send(JSON.stringify({type:"join",name:$("nickname").value.trim()||"Player",skin:skins[skin].name}))};
 socket.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}if(m.type==="welcome"){playerId=m.id;local=m.player;playing=true;camera={x:local.x,y:local.y};visualPlayers.clear();$("menu").classList.add("hidden");$("gameHud").classList.remove("hidden");$("gameOver").classList.add("hidden")}else if(m.type==="state"){state=m.state;const me=state.players.find(p=>p.id===playerId);if(me){local={...local,...me};$("score").textContent=Math.floor(me.score)}}else if(m.type==="dead"){playing=false;$("finalScore").textContent=Math.floor(m.score||local.score);$("gameOver").classList.remove("hidden");$("gameHud").classList.add("hidden")}else if(m.type==="error"){setStatus(m.message||"Server error")}};
 socket.onclose=()=>{setStatus("Disconnected");if(playing){setStatus("Reconnecting…");setTimeout(()=>{if(playing)connect()},1800)}};socket.onerror=()=>setStatus("Connection error");return true;
}
function start(){local.name=$("nickname").value.trim()||"Player";$("profileName").textContent=local.name;connect()}
$("play").onclick=start;$("again").onclick=()=>{if(socket)socket.close();playing=false;start()};$("backMenu").onclick=()=>{if(socket)socket.close();playing=false;$("gameOver").classList.add("hidden");$("menu").classList.remove("hidden")};$("exit").onclick=()=>{if(socket)socket.close();playing=false;$("gameHud").classList.add("hidden");$("menu").classList.remove("hidden")};
function sendInput(force=false){const now=performance.now();if(!force&&now-lastInputAt<35)return;lastInputAt=now;if(socket&&socket.readyState===1&&playerId)socket.send(JSON.stringify({type:"input",angle:local.angle,boost}))}
function steerFromDelta(dx,dy){if(Math.hypot(dx,dy)<3)return;let target=Math.atan2(dy,dx);const sens=Number($("sensitivity").value||100),factor=Math.min(1,Math.max(.5,sens/100));let diff=Math.atan2(Math.sin(target-local.angle),Math.cos(target-local.angle));local.angle+=Math.max(-Math.PI,Math.min(Math.PI,diff*factor));sendInput()}
function moveJoystick(x,y){if(!joyOrigin)return;const dx=x-joyOrigin.x,dy=y-joyOrigin.y,radius=(Number($("joySize").value)||110)*.38,len=Math.hypot(dx,dy)||1,k=Math.min(1,radius/len);$("joystick").querySelector(".joy-thumb").style.transform=`translate(${dx*k}px,${dy*k}px)`;steerFromDelta(dx,dy)}
canvas.addEventListener("pointerdown",e=>{if(!playing||e.pointerType==="mouse")return;e.preventDefault();pointer=e.pointerId;canvas.setPointerCapture(pointer);joyOrigin={x:e.clientX,y:e.clientY};const joy=$("joystick");joy.classList.remove("hidden");joy.style.left=e.clientX+"px";joy.style.top=e.clientY+"px";moveJoystick(e.clientX,e.clientY)});
canvas.addEventListener("pointermove",e=>{if(pointer===e.pointerId){e.preventDefault();moveJoystick(e.clientX,e.clientY)}});
function endJoystick(e){if(pointer===e.pointerId){pointer=null;joyOrigin=null;$("joystick").classList.add("hidden");$("joystick").querySelector(".joy-thumb").style.transform="translate(0,0)"}}
canvas.addEventListener("pointerup",endJoystick);canvas.addEventListener("pointercancel",endJoystick);
canvas.addEventListener("mousemove",e=>{if(playing){const r=canvas.getBoundingClientRect();steerFromDelta(e.clientX-r.width/2,e.clientY-r.height/2)}});
addEventListener("keydown",e=>{if(e.code==="Space"&&playing){e.preventDefault();boost=true;sendInput(true)}});addEventListener("keyup",e=>{if(e.code==="Space"){boost=false;sendInput(true)}});
$("boost").onpointerdown=e=>{e.preventDefault();boost=true;sendInput(true)};["pointerup","pointercancel","pointerleave"].forEach(ev=>$("boost").addEventListener(ev,()=>{boost=false;sendInput(true)}));
function worldToScreen(p){return {x:p.x-camera.x+innerWidth/2,y:p.y-camera.y+innerHeight/2}}
function smoothPlayer(p,dt){
 const k=1-Math.exp(-dt*27);let v=visualPlayers.get(p.id);
 if(!v){v={x:p.x,y:p.y,angle:p.angle||0,segments:(p.segments||[]).map(s=>({x:s.x,y:s.y}))};visualPlayers.set(p.id,v)}
 v.x+=(p.x-v.x)*k;v.y+=(p.y-v.y)*k;const da=Math.atan2(Math.sin((p.angle||0)-v.angle),Math.cos((p.angle||0)-v.angle));v.angle+=da*k;
 const src=p.segments||[];if(v.segments.length!==src.length)v.segments.length=src.length;
 for(let i=0;i<src.length;i++){if(!v.segments[i])v.segments[i]={x:src[i].x,y:src[i].y};else{v.segments[i].x+=(src[i].x-v.segments[i].x)*k;v.segments[i].y+=(src[i].y-v.segments[i].y)*k}}
 return {...p,x:v.x,y:v.y,angle:v.angle,segments:v.segments};
}
function drawWorm(p){
 const si=Math.max(0,skins.findIndex(s=>s.name===p.skin)),s=skins[si],q=qualityModes[quality],pts=(p.segments||[]).map(worldToScreen);if(!pts.length)pts.push(worldToScreen(p));
 const radius=Math.min(25,10+Math.sqrt(p.score||0)*.14);
 ctx.save();ctx.lineCap="round";ctx.lineJoin="round";ctx.beginPath();pts.forEach((v,i)=>i?ctx.lineTo(v.x,v.y):ctx.moveTo(v.x,v.y));ctx.strokeStyle=s.dark;ctx.lineWidth=radius*2.05;ctx.stroke();
 ctx.beginPath();pts.forEach((v,i)=>i?ctx.lineTo(v.x,v.y):ctx.moveTo(v.x,v.y));ctx.strokeStyle=s.a;ctx.lineWidth=radius*1.72;if(q.glow&&p.boost){ctx.shadowColor=s.a;ctx.shadowBlur=18*q.glow}ctx.stroke();ctx.shadowBlur=0;
 const body=assetImages.body[si];if(body.complete&&body.naturalWidth){for(let i=2;i<pts.length-1;i+=q.bodyStep){const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],v=pts[i],angle=Math.atan2(b.y-a.y,b.x-a.x);ctx.save();ctx.translate(v.x,v.y);ctx.rotate(angle);ctx.globalAlpha=.92;ctx.drawImage(body,-radius*1.15,-radius*.78,radius*2.3,radius*1.56);ctx.restore()}}
 const head=pts[0],headImg=assetImages.head[si];ctx.save();ctx.translate(head.x,head.y);ctx.rotate(p.angle||0);if(q.glow&&p.boost){ctx.shadowColor=s.a;ctx.shadowBlur=20*q.glow}if(headImg.complete&&headImg.naturalWidth)ctx.drawImage(headImg,-radius*1.55,-radius*1.35,radius*3.1,radius*2.7);else{ctx.fillStyle=s.a;ctx.beginPath();ctx.ellipse(0,0,radius*1.2,radius,0,0,Math.PI*2);ctx.fill()}ctx.restore();ctx.restore();
}
function drawFood(f){const v=worldToScreen(f);if(v.x<-14||v.y<-14||v.x>innerWidth+14||v.y>innerHeight+14)return;const q=qualityModes[quality];ctx.save();ctx.fillStyle=f.color;if(q.glow){ctx.shadowColor=f.color;ctx.shadowBlur=8*q.glow}ctx.beginPath();ctx.arc(v.x,v.y,Math.max(3,Math.min(7,3+f.value/18)),0,Math.PI*2);ctx.fill();ctx.restore()}
function drawBackground(){ctx.fillStyle="#101b2b";ctx.fillRect(0,0,innerWidth,innerHeight);if(!bgPattern&&assetImages.bg.complete&&assetImages.bg.naturalWidth)bgPattern=ctx.createPattern(assetImages.bg,"repeat");if(bgPattern){ctx.save();ctx.globalAlpha=quality==="high"?.95:quality==="medium"?.62:.25;ctx.fillStyle=bgPattern;ctx.fillRect(0,0,innerWidth,innerHeight);ctx.restore()}}
function drawMap(){if(!map)return;const w=150,h=150;map.clearRect(0,0,w,h);map.fillStyle="#09121d";map.fillRect(0,0,w,h);map.strokeStyle="#39576b";map.beginPath();map.arc(75,75,69,0,Math.PI*2);map.stroke();for(const p of state.players||[]){const x=p.x/WORLD*w,y=p.y/WORLD*h;map.fillStyle=p.id===playerId?"#fff":"#43dce3";map.beginPath();map.arc(x,y,p.id===playerId?4:Math.max(2,Math.min(6,2+Math.sqrt(p.score||0)/15)),0,Math.PI*2);map.fill()}}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function render(t){const dt=Math.min(.05,(t-lastFrame)/1000||0);lastFrame=t;ctx.clearRect(0,0,innerWidth,innerHeight);drawBackground();
 if(playing){const raw=state.players||[],renderPlayers=raw.map(p=>smoothPlayer(p,dt)),me=renderPlayers.find(p=>p.id===playerId);if(me){camera.x+=(me.x-camera.x)*(1-Math.exp(-dt*13));camera.y+=(me.y-camera.y)*(1-Math.exp(-dt*13))}for(const f of state.foods||[])drawFood(f);for(const p of renderPlayers)drawWorm(p);drawMap();const sorted=[...raw].sort((a,b)=>b.score-a.score).slice(0,10);$("leaderList").innerHTML=sorted.map(p=>`<li><span>${escapeHtml(p.name)}</span><span>${Math.floor(p.score)}</span></li>`).join("");$("onlineCount").textContent=(state.online||sorted.length)+" online";$("serverPlayers").textContent=(state.online||0)+" online";const score=me?.score||0;["m2","m5","m10"].forEach((id,i)=>$(id).classList.toggle("active",score>=[500,2500,10000][i]))}
 requestAnimationFrame(render)}
resize();requestAnimationFrame(render);
})();
