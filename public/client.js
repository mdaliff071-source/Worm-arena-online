(() => {
const $=id=>document.getElementById(id), canvas=$("game"), ctx=canvas.getContext("2d"), map=$("map").getContext("2d");
const skins=[{name:"Ocean",a:"#18c7d5",b:"#d9ffff"},{name:"Sunset",a:"#ff665b",b:"#ffe0b0"},{name:"Violet",a:"#a66cff",b:"#f5d8ff"},{name:"Lime",a:"#9be34d",b:"#efffc9"},{name:"Snow",a:"#f5f7fb",b:"#cbd8e7"}];
let skin=0, socket=null, playerId=null, state={players:[],foods:[],online:0}, playing=false, pointer=null, joyOrigin=null, boost=false, lastFrame=0, lastInputAt=0, camera={x:0,y:0}, visualPlayers=new Map(), local={x:5000,y:5000,angle:0,score:0,segments:[],name:"Player"};
const WORLD=10000;
function resize(){const dpr=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.max(1,Math.floor(innerWidth*dpr));canvas.height=Math.max(1,Math.floor(innerHeight*dpr));ctx.setTransform(dpr,0,0,dpr,0,0)}
addEventListener("resize",resize);resize();
function loadSettings(){try{let s=JSON.parse(localStorage.wormSettings||"{}");$("quality").value=s.quality||"high";$("joySize").value=s.joySize||110;$("sensitivity").value=s.sensitivity||100;$("sound").value=s.sound??35}catch{}}
function saveSettings(){localStorage.wormSettings=JSON.stringify({quality:$("quality").value,joySize:$("joySize").value,sensitivity:$("sensitivity").value,sound:$("sound").value})}
loadSettings();
function skinUpdate(){let s=skins[skin];$("skinPreview").style.background=`repeating-linear-gradient(90deg,${s.a} 0 14px,${s.b} 14px 19px)`;$("skinName").textContent=s.name}
$("skinPrev").onclick=()=>{skin=(skin+skins.length-1)%skins.length;skinUpdate()};$("skinNext").onclick=()=>{skin=(skin+1)%skins.length;skinUpdate()};skinUpdate();
$("settings").onclick=()=>$("settingsPanel").classList.remove("hidden");$("closeSettings").onclick=()=>{$("settingsPanel").classList.add("hidden");saveSettings()};["quality","joySize","sensitivity","sound"].forEach(id=>$(id).onchange=saveSettings);
$("fullscreen").onclick=()=>{if(!document.fullscreenElement)document.documentElement.requestFullscreen?.();else document.exitFullscreen?.()};
$("leaders").onclick=()=>{$("menuMessage").textContent="Live leaderboard appears in the arena after connecting."};
function endpoint(){let region=$("region").value;let endpoints=window.WORM_SERVER_ENDPOINTS||{};return endpoints[region]||""}
function setStatus(msg,ok=false){$("serverStatus").textContent=msg;$("statusDot").parentElement.classList.toggle("connected",ok)}
function connect(){
  const url=endpoint();
  if(!url){setStatus("Server not deployed");$("menuMessage").textContent="Deploy the Cloudflare Worker and set this region's WebSocket endpoint in server-config.js.";return false}
  try{socket=new WebSocket(url)}catch(e){setStatus("Connection failed");return false}
  setStatus("Connecting…");
  socket.onopen=()=>{setStatus("Connected",true);$("menuMessage").textContent="Connected to game server.";socket.send(JSON.stringify({type:"join",name:$("nickname").value.trim()||"Player",skin:skins[skin].name}))};
  socket.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}if(m.type==="welcome"){playerId=m.id;local=m.player;playing=true;$("menu").classList.add("hidden");$("gameHud").classList.remove("hidden");$("gameOver").classList.add("hidden")}else if(m.type==="state"){state=m.state;let me=state.players.find(p=>p.id===playerId);if(me){local={...local,...me};$("score").textContent=Math.floor(me.score)}}else if(m.type==="dead"){playing=false;$("finalScore").textContent=Math.floor(m.score||local.score);$("gameOver").classList.remove("hidden");$("gameHud").classList.add("hidden")}else if(m.type==="error"){setStatus(m.message||"Server error")}};
  socket.onclose=()=>{setStatus("Disconnected");if(playing){setStatus("Reconnecting…");setTimeout(()=>{if(playing)connect()},1800)}};
  socket.onerror=()=>setStatus("Connection error");
  return true
}
function start(){local.name=$("nickname").value.trim()||"Player";$("profileName").textContent=local.name;connect()}
$("play").onclick=start;$("again").onclick=()=>{if(socket)socket.close();playing=false;start()};$("backMenu").onclick=()=>{if(socket)socket.close();playing=false;$("gameOver").classList.add("hidden");$("menu").classList.remove("hidden")};$("exit").onclick=()=>{if(socket)socket.close();playing=false;$("gameHud").classList.add("hidden");$("menu").classList.remove("hidden")};
function sendInput(force=false){const now=performance.now();if(!force&&now-lastInputAt<45)return;lastInputAt=now;if(socket&&socket.readyState===1&&playerId)socket.send(JSON.stringify({type:"input",angle:local.angle,boost}))}
function steerFromDelta(dx,dy){if(Math.hypot(dx,dy)<7)return;const sens=Number($("sensitivity").value)/100;const target=Math.atan2(dy,dx);let diff=Math.atan2(Math.sin(target-local.angle),Math.cos(target-local.angle));const turn=Math.max(-.28,Math.min(.28,diff*Math.max(.25,Math.min(1,sens))));local.angle+=turn;sendInput()}
function moveJoystick(clientX,clientY){if(!joyOrigin)return;const dx=clientX-joyOrigin.x,dy=clientY-joyOrigin.y,radius=42,len=Math.hypot(dx,dy)||1,k=Math.min(1,radius/len);const thumb=$("joystick").querySelector(".joy-thumb");thumb.style.transform=`translate(${dx*k}px,${dy*k}px)`;steerFromDelta(dx,dy)}
canvas.addEventListener("pointerdown",e=>{if(!playing||e.pointerType==="mouse")return;e.preventDefault();pointer=e.pointerId;canvas.setPointerCapture(pointer);joyOrigin={x:e.clientX,y:e.clientY};const joy=$("joystick");joy.classList.remove("hidden");joy.style.left=e.clientX+"px";joy.style.top=e.clientY+"px";moveJoystick(e.clientX,e.clientY)});
canvas.addEventListener("pointermove",e=>{if(pointer===e.pointerId){e.preventDefault();moveJoystick(e.clientX,e.clientY)}});
function endJoystick(e){if(pointer===e.pointerId){pointer=null;joyOrigin=null;$("joystick").classList.add("hidden");$("joystick").querySelector(".joy-thumb").style.transform="translate(0,0)"}}
canvas.addEventListener("pointerup",endJoystick);canvas.addEventListener("pointercancel",endJoystick);
canvas.addEventListener("mousemove",e=>{if(playing){let r=canvas.getBoundingClientRect();steerFromDelta(e.clientX-r.width/2,e.clientY-r.height/2)}});
addEventListener("keydown",e=>{if(e.code==="Space"&&playing){e.preventDefault();boost=true;sendInput()}});addEventListener("keyup",e=>{if(e.code==="Space"){boost=false;sendInput()}});
$("boost").onpointerdown=e=>{e.preventDefault();boost=true;sendInput()};["pointerup","pointercancel","pointerleave"].forEach(ev=>$("boost").addEventListener(ev,()=>{boost=false;sendInput()}));
function roundedPath(points){ctx.beginPath();for(let i=0;i<points.length;i++){let p=points[i];if(!i)ctx.moveTo(p.x,p.y);else{let prev=points[i-1];ctx.quadraticCurveTo(prev.x,prev.y,(prev.x+p.x)/2,(prev.y+p.y)/2)}}}
function drawWorm(p){let pts=(p.segments||[]).map(v=>({x:v.x-camera.x+innerWidth/2,y:v.y-camera.y+innerHeight/2}));if(!pts.length)pts=[{x:p.x-camera.x+innerWidth/2,y:p.y-camera.y+innerHeight/2}];let s=skins[Math.max(0,skins.findIndex(x=>x.name===p.skin))]||skins[0],radius= Math.min(26,9+Math.sqrt(p.score||0)*.16);
 ctx.save();ctx.lineCap="round";ctx.lineJoin="round";roundedPath(pts);ctx.strokeStyle=s.a;ctx.lineWidth=radius*2;ctx.shadowColor=s.a;ctx.shadowBlur=p.boost?18:7;ctx.stroke();ctx.shadowBlur=0;roundedPath(pts);ctx.strokeStyle=s.b;ctx.lineWidth=radius*.35;ctx.setLineDash([radius*.7,radius*.8]);ctx.stroke();ctx.setLineDash([]);
 let head=pts[0],a=p.angle||0;ctx.translate(head.x,head.y);ctx.rotate(a);ctx.fillStyle=s.a;ctx.beginPath();ctx.ellipse(0,0,radius*1.1,radius*.95,0,0,Math.PI*2);ctx.fill();ctx.fillStyle="#fff";for(let side of [-1,1]){ctx.beginPath();ctx.ellipse(radius*.25,side*radius*.48,radius*.42,radius*.48,0,0,Math.PI*2);ctx.fill();ctx.fillStyle="#18202a";ctx.beginPath();ctx.arc(radius*.38,side*radius*.48,radius*.19,0,Math.PI*2);ctx.fill();ctx.fillStyle="#fff"}ctx.restore()
}
function drawFood(f){let x=f.x-camera.x+innerWidth/2,y=f.y-camera.y+innerHeight/2;if(x<-12||y<-12||x>innerWidth+12||y>innerHeight+12)return;ctx.fillStyle=f.color;ctx.beginPath();ctx.arc(x,y,Math.max(3,Math.min(7,3+f.value/18)),0,Math.PI*2);ctx.fill()}
function drawMap(){let w=150,h=150;map.clearRect(0,0,w,h);map.fillStyle="#09121d";map.fillRect(0,0,w,h);map.strokeStyle="#273c4b";map.beginPath();map.arc(75,75,69,0,Math.PI*2);map.stroke();for(let p of state.players||[]){let x=p.x/WORLD*w,y=p.y/WORLD*h;map.fillStyle=p.id===playerId?"#fff":"#43dce3";map.beginPath();map.arc(x,y,p.id===playerId?4:Math.max(2,Math.min(6,2+Math.sqrt(p.score||0)/15)),0,Math.PI*2);map.fill()}}
function smoothPlayer(p,dt){
 const k=1-Math.exp(-dt*20);let v=visualPlayers.get(p.id);
 if(!v){v={x:p.x,y:p.y,angle:p.angle||0,segments:(p.segments||[]).map(s=>({x:s.x,y:s.y}))};visualPlayers.set(p.id,v)}
 v.x+=(p.x-v.x)*k;v.y+=(p.y-v.y)*k;
 const da=Math.atan2(Math.sin((p.angle||0)-v.angle),Math.cos((p.angle||0)-v.angle));v.angle+=da*k;
 const src=p.segments||[];if(v.segments.length!==src.length)v.segments.length=src.length;
 for(let i=0;i<src.length;i++){if(!v.segments[i])v.segments[i]={x:src[i].x,y:src[i].y};else{v.segments[i].x+=(src[i].x-v.segments[i].x)*k;v.segments[i].y+=(src[i].y-v.segments[i].y)*k}}
 return {...p,x:v.x,y:v.y,angle:v.angle,segments:v.segments};
}
function render(t){let dt=Math.min(.05,(t-lastFrame)/1000||0);lastFrame=t;ctx.clearRect(0,0,innerWidth,innerHeight);ctx.fillStyle="#171c27";ctx.fillRect(0,0,innerWidth,innerHeight);
 let cell=48,ox=(-camera.x+innerWidth/2)%cell,oy=(-camera.y+innerHeight/2)%cell;ctx.strokeStyle="#39434b";ctx.lineWidth=1;for(let y=oy-60;y<innerHeight+60;y+=cell*.866){for(let x=ox-60;x<innerWidth+60;x+=cell){let xx=x+((Math.round((y-oy)/(cell*.866))%2)*cell/2);ctx.beginPath();for(let i=0;i<6;i++){let a=Math.PI/3*i;let px=xx+Math.cos(a)*cell/2,py=y+Math.sin(a)*cell/2;if(!i)ctx.moveTo(px,py);else ctx.lineTo(px,py)}ctx.closePath();ctx.stroke()}}
 if(playing){const raw=state.players||[],renderPlayers=raw.map(p=>smoothPlayer(p,dt));const me=renderPlayers.find(p=>p.id===playerId);if(me){camera.x+=(me.x-camera.x)*Math.min(1,dt*10);camera.y+=(me.y-camera.y)*Math.min(1,dt*10)}for(let f of state.foods||[])drawFood(f);for(let p of renderPlayers)drawWorm(p);drawMap();let sorted=[...raw].sort((a,b)=>b.score-a.score).slice(0,10);$("leaderList").innerHTML=sorted.map(p=>`<li><span>${escapeHtml(p.name)}</span><span>${Math.floor(p.score)}</span></li>`).join("");$("onlineCount").textContent=(state.online||sorted.length)+" online";$("serverPlayers").textContent=(state.online||0)+" online";let score=me?.score||0;["m2","m5","m10"].forEach((id,i)=>$(id).classList.toggle("active",score>=[500,2500,10000][i]))}
 requestAnimationFrame(render)}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
requestAnimationFrame(render);
})();
