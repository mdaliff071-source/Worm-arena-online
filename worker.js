import { DurableObject } from "cloudflare:workers";

const WORLD = 10000;
const FOOD_TARGET = 520;
const FOOD_RADIUS = 700;
const FOOD_CAP = FOOD_TARGET + 180;
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const rand=(a,b)=>a+Math.random()*(b-a);
const colors=["#ffb347","#ff6b8a","#57d7e8","#b7ef56","#bd8cff","#ffe36e","#ff8b4b"];
const skins=["Ocean","Sunset","Violet"];
const angleDiff=(to,from)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));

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
  newFood(center=null){
    const x=center?clamp(center.x+rand(-FOOD_RADIUS,FOOD_RADIUS),150,WORLD-150):rand(150,WORLD-150);
    const y=center?clamp(center.y+rand(-FOOD_RADIUS,FOOD_RADIUS),150,WORLD-150):rand(150,WORLD-150);
    return {id:crypto.randomUUID(),x,y,value:Math.floor(rand(20,51)),color:colors[Math.floor(Math.random()*colors.length)]};
  }
  spawnFoodNear(center,count=1){
    for(let i=0;i<count&&this.foods.length<FOOD_CAP;i++)this.foods.push(this.newFood(center));
  }
  dropPlayerFood(p){
    const body=p.segments||[];
    const count=Math.min(100,Math.max(18,Math.floor((p.score||0)/22)+18));
    for(let i=0;i<count&&this.foods.length<FOOD_CAP+100;i++){
      const index=Math.min(Math.max(0,body.length-1),Math.floor(i*Math.max(1,body.length-1)/Math.max(1,count-1)));
      const seg=body[index]||p;
      this.foods.push(this.newFood({x:seg.x+rand(-35,35),y:seg.y+rand(-35,35)}));
    }
  }
  async fetch(request){
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.accept();
    const id=crypto.randomUUID(),player={id,name:"Player",skin:"Ocean",x:rand(1000,9000),y:rand(1000,9000),angle:rand(-Math.PI,Math.PI),targetAngle:0,score:0,boost:false,segments:[],socket:server,lastInput:0};
    player.targetAngle=player.angle;
    player.segments=Array.from({length:18},(_,i)=>({x:player.x-Math.cos(player.angle)*i*9,y:player.y-Math.sin(player.angle)*i*9}));
    if(this.players.size===0){this.foods=[];for(let i=0;i<FOOD_TARGET;i++)this.foods.push(this.newFood(player))}
    else this.spawnFoodNear(player,65);
    this.players.set(id,player);
    server.send(JSON.stringify({type:"welcome",id,player:this.publicPlayer(player)}));
    server.addEventListener("message",ev=>this.message(id,ev.data));
    const cleanup=()=>{if(this.players.has(id)){this.players.delete(id);this.broadcast()}};
    server.addEventListener("close",cleanup);server.addEventListener("error",cleanup);
    this.ensureLoop();
    return new Response(null,{status:101,webSocket:client});
  }
  publicPlayer(p){return {id:p.id,name:p.name,skin:p.skin,x:p.x,y:p.y,angle:p.angle,score:p.score,boost:p.boost,segments:p.segments}}
  message(id,data){
    const p=this.players.get(id);if(!p)return;let m;try{m=JSON.parse(data)}catch{return}
    if(m.type==="join"){
      p.name=String(m.name||"Player").replace(/[<>]/g,"").slice(0,18)||"Player";
      p.skin=skins.includes(m.skin)?m.skin:"Ocean";return;
    }
    if(m.type==="input"){
      const now=Date.now();if(now-p.lastInput<25)return;p.lastInput=now;
      if(Number.isFinite(m.angle))p.targetAngle=Math.atan2(Math.sin(m.angle),Math.cos(m.angle));
      p.boost=!!m.boost;
    }
  }
  ensureLoop(){if(this.timer)return;this.timer=setInterval(()=>this.tick(),50)}
  tick(){
    const now=Date.now(),dt=clamp((now-this.lastTick)/1000,0,.1);this.lastTick=now;
    for(const p of this.players.values()){
      // Server-side angular velocity keeps turns smooth instead of snapping between client packets.
      const turn=angleDiff(p.targetAngle,p.angle),maxTurn=5.8*dt;
      p.angle+=clamp(turn,-maxTurn,maxTurn);
      const speed=p.boost?295:190;
      p.x=clamp(p.x+Math.cos(p.angle)*speed*dt,20,WORLD-20);
      p.y=clamp(p.y+Math.sin(p.angle)*speed*dt,20,WORLD-20);
      p.segments.unshift({x:p.x,y:p.y});
      const target=18+Math.floor(p.score/32);if(p.segments.length>target)p.segments.length=target;
      for(let i=this.foods.length-1;i>=0;i--){
        const f=this.foods[i];if((f.x-p.x)**2+(f.y-p.y)**2<31**2){
          p.score+=f.value;this.foods.splice(i,1);this.spawnFoodNear(p,2);
        }
      }
      let dead=false;
      for(const other of this.players.values()){
        if(other.id===p.id)continue;
        for(let j=5;j<other.segments.length;j++){
          const s=other.segments[j];if((s.x-p.x)**2+(s.y-p.y)**2<19**2){dead=true;break}
        }
        if(dead)break;
      }
      if(dead){this.dropPlayerFood(p);try{p.socket.send(JSON.stringify({type:"dead",score:p.score}))}catch{};try{p.socket.close()}catch{};this.players.delete(p.id)}
    }
    if(now-this.lastBroadcast>=80){this.lastBroadcast=now;this.broadcast()}
    if(this.players.size===0){clearInterval(this.timer);this.timer=null}
  }
  broadcast(){
    const players=[...this.players.values()].map(p=>this.publicPlayer(p));
    const msg=JSON.stringify({type:"state",state:{players,foods:this.foods,online:players.length}});
    for(const p of this.players.values()){try{p.socket.send(msg)}catch{this.players.delete(p.id)}}
  }
}
