import { DurableObject } from "cloudflare:workers";

const WORLD = 10000;
const FOOD_TARGET = 320;
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const rand=(a,b)=>a+Math.random()*(b-a);
const colors=["#ffb347","#ff6b8a","#57d7e8","#b7ef56","#bd8cff","#ffe36e","#ff8b4b"];

export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if(url.pathname==="/health") return Response.json({ok:true,service:"worm-arena",time:Date.now()});
    if(url.pathname==="/ws"){
      if(request.headers.get("Upgrade")!=="websocket") return new Response("WebSocket upgrade required",{status:426});
      const region=(url.searchParams.get("region")||"asia").slice(0,24);
      const id=env.GAME_ROOMS.idFromName("public-room-"+region);
      return env.GAME_ROOMS.get(id).fetch(request);
    }
    return env.ASSETS.fetch(request);
  }
};

export class GameRoom extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.ctx=ctx;this.env=env;this.players=new Map();this.foods=[];this.lastTick=Date.now();this.lastBroadcast=0;this.timer=null;this.seedFood()}
  seedFood(){while(this.foods.length<FOOD_TARGET)this.foods.push(this.newFood())}
  newFood(){return {id:crypto.randomUUID(),x:rand(150,WORLD-150),y:rand(150,WORLD-150),value:Math.floor(rand(20,51)),color:colors[Math.floor(Math.random()*colors.length)]}}
  async fetch(request){
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.accept();
    const id=crypto.randomUUID(),url=new URL(request.url);
    const player={id,name:"Player",skin:"Ocean",x:rand(1000,9000),y:rand(1000,9000),angle:0,score:0,boost:false,segments:[],socket:server,lastInput:0};
    player.segments=Array.from({length:18},(_,i)=>({x:player.x-i*10,y:player.y}));
    this.players.set(id,player);
    server.send(JSON.stringify({type:"welcome",id,player:this.publicPlayer(player)}));
    server.addEventListener("message",ev=>this.message(id,ev.data));
    const cleanup=()=>{this.players.delete(id);this.broadcast()};
    server.addEventListener("close",cleanup);server.addEventListener("error",cleanup);
    this.ensureLoop();
    return new Response(null,{status:101,webSocket:client});
  }
  publicPlayer(p){return {id:p.id,name:p.name,skin:p.skin,x:p.x,y:p.y,angle:p.angle,score:p.score,boost:p.boost,segments:p.segments}}
  message(id,data){let p=this.players.get(id);if(!p)return;let m;try{m=JSON.parse(data)}catch{return}
    if(m.type==="join"){p.name=String(m.name||"Player").replace(/[<>]/g,"").slice(0,18)||"Player";p.skin=["Ocean","Sunset","Violet","Lime","Snow"].includes(m.skin)?m.skin:"Ocean";return}
    if(m.type==="input"){let now=Date.now();if(now-p.lastInput<25)return;p.lastInput=now;p.angle=Number.isFinite(m.angle)?clamp(m.angle,-Math.PI*100,Math.PI*100):p.angle;p.boost=!!m.boost}
  }
  ensureLoop(){if(this.timer)return;this.timer=setInterval(()=>this.tick(),50)}
  tick(){
    const now=Date.now(),dt=clamp((now-this.lastTick)/1000,0,.1);this.lastTick=now;
    for(const p of this.players.values()){
      const speed=p.boost?250:155,old={x:p.x,y:p.y};p.x=clamp(p.x+Math.cos(p.angle)*speed*dt,20,WORLD-20);p.y=clamp(p.y+Math.sin(p.angle)*speed*dt,20,WORLD-20);
      p.segments.unshift({x:p.x,y:p.y});let target=18+Math.floor(p.score/35);if(p.segments.length>target)p.segments.length=target;
      for(let i=this.foods.length-1;i>=0;i--){let f=this.foods[i];if((f.x-p.x)**2+(f.y-p.y)**2<27**2){p.score+=f.value;this.foods.splice(i,1);this.foods.push(this.newFood())}}
      // Server-side head-to-body collision. The owning worm's first few segments are ignored.
      let dead=false;for(const other of this.players.values()){if(other.id===p.id)continue;for(let j=5;j<other.segments.length;j++){let s=other.segments[j];if((s.x-p.x)**2+(s.y-p.y)**2<18**2){dead=true;break}}if(dead)break}
      if(dead){try{p.socket.send(JSON.stringify({type:"dead",score:p.score}))}catch{};try{p.socket.close()}catch{};this.players.delete(p.id)}
    }
    // Simulate at 20 Hz, but send snapshots at 10 Hz to reduce mobile network and CPU load.
    if(now-this.lastBroadcast>=100){this.lastBroadcast=now;this.broadcast()}
    if(this.players.size===0){clearInterval(this.timer);this.timer=null}
  }
  broadcast(){const players=[...this.players.values()].map(p=>this.publicPlayer(p));const msg=JSON.stringify({type:"state",state:{players,foods:this.foods,online:players.length}});for(const p of this.players.values()){try{p.socket.send(msg)}catch{this.players.delete(p.id)}}}
}
