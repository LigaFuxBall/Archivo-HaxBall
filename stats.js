function analizar(API,data){return new Promise((ok,mal)=>{try{
  const juegos=[];let g=null,r,toques=[],tiro=null,peligro=null,remate=null,ultimoPalo=-1e9;
  // a velocidad máxima getTime() se atrasa: el momento exacto sale del número de cuadro
  const ms=()=>r.getCurrentFrameNo()*1000/60;
  // camiseta que tiene puesta un equipo (las de fábrica, roja y azul lisas, no cuentan)
  const camiseta=team=>{const t=r.state.teamColors?.[team];if(!t?.inner?.length)return null;
    const c={angle:t.angle||0,text:t.text??0xffffff,inner:[...t.inner]};
    return c.inner.length===1&&c.inner[0]===(team===1?0xE56E56:0x5689E5)?null:c};
  const fin=()=>{if(g&&g.ticks){g.jug=Object.values(g.map).sort((a,b)=>a.team-b.team);juegos.push(g)}g=null};
  const nuevo=()=>{fin();const s=r.state.stadium;g={jugadas:[],cam:[{},{}],score:[0,0],pos:[0,0],tercios:[0,0,0],goles:[],map:{},ticks:0,w:s.width||420,h:s.height||200};toques=[];tiro=null;peligro=null;remate=null;ultimoPalo=-1e9;g.inicio=ms()};
  const jug=id=>{const p=r.state.players.find(p=>p.id===id);if(!p||!p.team.id)return null;
    return g.map[p.name+p.team.id]??={name:p.name,team:p.team.id,goles:0,asist:0,contra:0,kicks:0,pases:0,tiros:0,mapa:[]}};
  const reloj=()=>{const t=Math.floor(r.state.gameState.timeElapsed);return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')};
  const jugada=(tipo,p)=>g.jugadas.push({tipo,marca:ms(),min:reloj(),team:p.team,autor:p.name});
  const toca=id=>{if(!g)return;const p=jug(id);if(!p)return;
    // atajada: la pelota iba al arco y la toca un rival bastante cerca de su propio arco
    if(peligro){const x=r.state.gameState.physicsState.discs[0].pos.x;
      if(p.team!==peligro.team&&ms()-peligro.marca<2000&&Math.abs(peligro.x-x)<g.w*.6)jugada('atajada',p);
      peligro=null}
    if(toques[0]===p)return;
    if(toques[0]&&toques[0].team===p.team)toques[0].pases++;toques=[p,...toques].slice(0,2)};
  r=API.Replay.read(data,{
    onGameStart:nuevo,
    onGameStop:fin,
    onPositionsReset:()=>{toques=[];tiro=null;peligro=null;remate=null},
    onPlayerBallKick:id=>{if(!g)return;toca(id);const p=jug(id);if(p){p.kicks++;tiro=p;remate={p,x:r.state.gameState.physicsState.discs[0].pos.x}}},
    onCollisionDiscVsDisc:(a,pa,b,pb)=>{if(a===0&&pb!=null)toca(pb);else if(b===0&&pa!=null)toca(pa);
      // palo: la pelota pega en un poste del arco rival
      else if(g&&(a===0||b===0)&&toques[0]&&ms()-ultimoPalo>1000){
        const d=r.state.gameState.physicsState.discs[a===0?b:a];
        if(d&&r.state.stadium.goals.some(q=>q.team.id!==toques[0].team&&[q.p0,q.p1].some(e=>Math.hypot(e.x-d.pos.x,e.y-d.pos.y)<3))){ultimoPalo=ms();peligro=null;jugada('palo',toques[0])}}},
    onTeamGoal:team=>{if(!g)return;
      // team es el equipo que hace el gol
      const u=toques[0];if(!u)return;
      const contra=u.team!==team,as=!contra&&toques[1]&&toques[1].team===team?toques[1]:null;
      if(contra)u.contra++;else u.goles++;if(as)as.asist++;
      const goal=r.state.stadium.goals.find(q=>q.team.id!==team);
      const lejos=!contra&&remate?.p===u&&!!goal&&Math.abs(goal.p0.x-remate.x)>g.w*.8;
      // si terminó en gol, lo que pareció una atajada no lo fue
      g.jugadas=g.jugadas.filter(j=>!(j.tipo==='atajada'&&j.team!==team&&ms()-j.marca<1500));
      peligro=null;
      g.goles.push({lejos,marca:ms(),team,autor:u.name,contra,asist:as&&as.name,min:reloj()});
    },
    onGameTick:()=>{
      const s=r.state.gameState;if(!g||!s)return;
      g.score=[s.redScore,s.blueScore];
      const ball=s.physicsState.discs[0],x=ball.pos.x;
      if(tiro){const rival=r.state.stadium.goals.find(a=>a.team.id!==tiro.team);
        if(rival&&ball.speed.x){const t=(rival.p0.x-x)/ball.speed.x,y=ball.pos.y+ball.speed.y*t;
          if(t>0&&y>Math.min(rival.p0.y,rival.p1.y)&&y<Math.max(rival.p0.y,rival.p1.y)){tiro.tiros++;
            // solo es peligro si llega: la pelota se va frenando
            if(t<90)peligro={team:tiro.team,x:rival.p0.x,marca:ms()}}}
        tiro=null}
      if(s.state!==1)return;
      // se mira una vez por segundo, por si cambian de camiseta durante el partido
      if(g.ticks%60===0)for(const i of [0,1]){const c=camiseta(i+1);if(c)g.cam[i][c.angle+'|'+c.text+'|'+c.inner]=c}
      g.ticks++;
      if(toques[0])g.pos[toques[0].team-1]++;
      g.tercios[x<-g.w/3?0:x>g.w/3?2:1]++;
      if(g.ticks%15===0)for(const p of r.state.players)if(p.disc&&p.team.id){const j=jug(p.id);j.mapa.push([p.disc.pos.x,p.disc.pos.y])}
    }
  },{});
  // si la grabación empezó con el partido ya puesto, onGameStart nunca llega
  if(!g&&r.state.gameState)nuevo();
  // se reproduce a velocidad máxima (saltar de cuadro no dispara los eventos)
  r.onEnd=()=>{fin();r.destroy();ok(juegos)};
  r.setSpeed(1000);
}catch(e){mal(e)}})}
