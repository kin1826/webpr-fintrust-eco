import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { ArrowDownToLine, ArrowLeft, ArrowRight, Banknote, Building2, ChevronDown, Database, GitBranch,
  Maximize, Minimize, Minus, MonitorPlay, Pause, Play, Plus, Radio, RotateCcw, Scan, ShieldCheck,
  Sparkles, Smartphone, X } from 'lucide-react';
import { getAssessmentApplication } from '../../../services/assessmentRemakeClient';
import { adminLookupClient, type LookupRequest } from '../../../services/adminLookupClient';
import type { AssessmentDetail, AssessmentEvent } from '../../../types/assessmentRemake';
import { buildStellarExplorerUrl } from '../../../components/StellarProofSection';
import { formatDateTime, formatVnd } from '../../../utils/format';
import { actors, buildWorkflow, isFailed, isWaiting, stages, statusLabel, type Actor, type Datum, type Stage, type WorkflowNode } from './workflowModel';
import './workflow-visualizer.css';

const icons = { borrower: Smartphone, backend: GitBranch, database: Database, bank: Building2,
  contract: ShieldCheck, stellar: Scan, ai: Sparkles, reviewer: Banknote };
const colors: Record<Actor, string> = { borrower:'#245dc4',backend:'#20324a',database:'#485d75',bank:'#087b95',
  contract:'#08775a',stellar:'#075c47',ai:'#6f3cbe',reviewer:'#a64f15' };
const nodeWidth = 292;
const canvasWidth = 750;
const lineHeight = 99;
const heightOf = (nodes: WorkflowNode[]) => Math.max(350, nodes.length * lineHeight + 36);
const xOf = (node: WorkflowNode) => node.lane === -1 ? 36 : node.lane === 1 ? 422 : 229;
const yOf = (index: number) => index * lineHeight + 21;

function connections(nodes: WorkflowNode[]) {
  const byId = new Map(nodes.map((node, index)=>[node.id,{node,index}]));
  return nodes.flatMap((node, index) => {
    const inferred = index > 0 ? [nodes[index-1].id] : [];
    const candidates = node.parentIds?.filter(parent=>byId.has(parent)) ?? [];
    return (candidates.length ? candidates : inferred).flatMap(parent=>{
      const source=byId.get(parent);
      if (!source || source.index>=index) return [];
      const x=xOf(source.node)+nodeWidth/2, y=yOf(source.index)+77, nx=xOf(node)+nodeWidth/2, ny=yOf(index);
      // Longer links use a gutter so they do not cross intervening cards.
      const gutter=source.index+1===index ? null : x<canvasWidth/2 ? 18 : canvasWidth-18;
      const path=gutter===null ? `M ${x} ${y} V ${ny-12} H ${nx} V ${ny-3}`
        : `M ${x} ${y} V ${y+6} H ${gutter} V ${ny-10} H ${nx} V ${ny-3}`;
      return [{id:parent+'>'+node.id,parent,target:node.id,path,x,y,nx,ny,gutter}];
    });
  });
}

function exportWorkflow(nodes: WorkflowNode[], applicationId: string, status: string, expanded: boolean) {
  const step=expanded ? 122 : lineHeight;
  const offset=124;
  const image=document.createElement('canvas');
  const height=offset+Math.max(120,nodes.length*step)+28;
  const scale=Math.min(2,16000/height);
  image.width=Math.ceil(canvasWidth*scale);
  image.height=Math.ceil(height*scale);
  const ctx=image.getContext('2d');
  if(!ctx) return;
  ctx.scale(scale,scale); ctx.fillStyle='#f3f6f8'; ctx.fillRect(0,0,canvasWidth,height);
  ctx.fillStyle='#00785b'; ctx.font='bold 20px system-ui'; ctx.fillText('FinTrust',24,34);
  ctx.fillStyle='#12243a'; ctx.font='bold 23px system-ui'; ctx.fillText('Workflow Visualizer',24,65);
  const code=applicationId.slice(0,8).toUpperCase();
  ctx.font='14px system-ui'; ctx.fillText(`FT-${code} · ${statusLabel(status)} · ${formatDateTime(new Date().toISOString())}`,24,92,700);
  for(const edge of connections(nodes)){
    const from=nodes.findIndex(node=>node.id===edge.parent), dest=nodes.findIndex(node=>node.id===edge.target);
    const y=offset+from*step+(expanded?94:70), ny=offset+dest*step;
    ctx.strokeStyle='#7891a8'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.moveTo(edge.x,y);
    if(edge.gutter!==null){ctx.lineTo(edge.x,y+6);ctx.lineTo(edge.gutter,y+6);ctx.lineTo(edge.gutter,ny-9)}
    else ctx.lineTo(edge.x,ny-9);
    ctx.lineTo(edge.nx,ny-9);ctx.lineTo(edge.nx,ny);ctx.stroke();
    ctx.beginPath();ctx.moveTo(edge.nx-4,ny-6);ctx.lineTo(edge.nx,ny);ctx.lineTo(edge.nx+4,ny-6);ctx.stroke();
  }
  for(const [index,node] of nodes.entries()){
    const x=xOf(node),y=offset+index*step;
    ctx.fillStyle='#fff';ctx.strokeStyle=colors[node.actor];ctx.lineWidth=1.4;ctx.beginPath();
    ctx.roundRect(x,y,nodeWidth,expanded?94:70,10);ctx.fill();ctx.stroke();
    ctx.font='bold 15px system-ui';ctx.fillStyle=colors[node.actor];
    // Export only fixed labels and status. Names, loan amounts and payload never enter the image.
    const privateTitle=node.id==='linked-bank'||node.id==='lookup-created';
    ctx.fillText(privateTitle ? actors[node.actor] : node.title,x+13,y+23,nodeWidth-26);
    ctx.fillStyle='#24354a';ctx.font='13px system-ui';ctx.fillText(statusLabel(node.status),x+13,y+46,nodeWidth-26);
    if(expanded){ctx.font='12px system-ui';ctx.fillText(actors[node.actor]+' · '+stages[node.stage],x+13,y+66,nodeWidth-26);
      if(node.at) ctx.fillText(formatDateTime(node.at),x+13,y+83,nodeWidth-26);}
  }
  image.toBlob(blob=>{
    if(!blob)return;
    const url=URL.createObjectURL(blob), link=document.createElement('a');
    link.href=url;link.download=`fintrust-workflow-${code}.png`;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  },'image/png');
}

function Fields({title, fields}: {title: string; fields?: Datum[]}) {
  const visible=fields?.filter(([,value])=>value!=null && value!=='');
  if(!visible?.length) return null;
  return <div className="ft-wf-inspector-fields"><h4>{title}</h4><dl>{visible.map(([name,value])=>
    <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl></div>;
}

export function WorkflowVisualizer({ applicationId, liveEvents, packageName, onClose, queued = 0, api = true }:{
  applicationId: string; liveEvents: AssessmentEvent[]; packageName?: string; onClose: () => void;
  queued?: number; api?: boolean;
}) {
  const [detail,setDetail]=useState<AssessmentDetail|null>(null);
  const [lookups,setLookups]=useState<LookupRequest[]>([]);
  const [loadState,setLoadState]=useState<'loading'|'ready'|'error'|'denied'>('loading');
  const [stage,setStage]=useState<Stage>('all');
  const [zoom,setZoom]=useState(()=>typeof window==='undefined'?100:Math.min(100,Math.max(40,Math.floor((window.innerWidth-44)*100/canvasWidth))));
  const [full,setFull]=useState(false);
  const [presentation,setPresentation]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const [autoFocus,setAutoFocus]=useState(true);
  const [position,setPosition]=useState<number|null>(null);
  const [replayNodes,setReplayNodes]=useState<WorkflowNode[]|null>(null);
  const [playing,setPlaying]=useState(false);
  const [speed,setSpeed]=useState(1);
  const [selected,setSelected]=useState<string|null>(null);
  const [selectedEdge,setSelectedEdge]=useState<string|null>(null);
  const viewport=useRef<HTMLDivElement>(null);
  const root=useRef<HTMLDivElement>(null);
  const drag=useRef<{x:number;y:number;left:number;top:number}|null>(null);
  const refresh=useRef<(() => void)|null>(null);
  const update=liveEvents.at(-1)?.id;

  useEffect(()=>{
    const previous=document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const element=root.current;
    element?.focus({preventScroll:true});
    return ()=>{ if(previous?.isConnected) previous.focus({preventScroll:true}); };
  },[]);
  useEffect(()=>{
    if(!api)return;
    const controller=new AbortController();
    let active=false;
    let dirty=false;
    async function load(){
      if(active){dirty=true;return;}
      active=true;
      try{
        do{
          dirty=false;
          const result=await getAssessmentApplication(applicationId,controller.signal,true);
          if(controller.signal.aborted)return;
          if(!result.ok || !result.data.summary){
            const denied=result.ok || result.error.code==='UNAUTHENTICATED' || result.error.code==='FORBIDDEN';
            if(denied){setDetail(null);setLookups([]);}
            setLoadState(denied?'denied':'error');
            return;
          }
          setDetail(result.data);
          setLoadState('ready');
          const lookup=await adminLookupClient.forApplication(applicationId,controller.signal);
          if(!controller.signal.aborted && lookup.ok)setLookups(lookup.data);
        }while(dirty && !controller.signal.aborted);
      }catch{if(!controller.signal.aborted)setLoadState('error');}
      finally{active=false;}
    }
    refresh.current=()=>{void load();};
    void load();
    // The existing stream wakes the canvas immediately. Polling also picks up
    // persisted lookup consent and payment/proof records outside that stream.
    const timer=window.setInterval(()=>{if(!document.hidden)void load();},2500);
    return ()=>{controller.abort();window.clearInterval(timer);refresh.current=null;};
  },[api,applicationId]);
  useEffect(()=>{refresh.current?.();},[update]);

  const nodes=useMemo(()=>buildWorkflow(detail,lookups,loadState==='denied'?[]:liveEvents),[detail,lookups,liveEvents,loadState]);
  const liveNodes=stage==='all'?nodes:nodes.filter(node=>node.stage===stage);
  const filtered=loadState==='denied' ? [] : position==null ? liveNodes : replayNodes ?? liveNodes;
  const last=Math.max(0,filtered.length-1);
  const index=position==null?last:Math.min(position,last);
  const displayed=filtered.slice(0,index+1);
  const edges=connections(displayed);
  const consentWait=position==null && displayed.find(node=>node.id==='lookup-result' && node.status==='AWAITING_CONSENT');
  const current=displayed.find(node=>node.id===selected) || consentWait || displayed.at(-1);
  const edge=edges.find(item=>item.id===selectedEdge);
  const status=detail?.summary?.status ?? liveEvents.at(-1)?.status ?? '';
  const start=nodes.find(node=>node.at)?.at;
  const latest=nodes.slice().reverse().find(node=>node.at)?.at;
  const elapsed=start&&latest?Math.max(0,Math.round((Date.parse(latest)-Date.parse(start))/1000)):null;

  useEffect(()=>{
    if(!playing || position==null || index>=last)return;
    const timer=window.setTimeout(()=>setPosition(index+1),1000/speed);
    return ()=>window.clearTimeout(timer);
  },[playing,position,index,last,speed]);
  useEffect(()=>{
    if(!autoFocus || !current || !viewport.current)return;
    const target=viewport.current.querySelector<HTMLElement>(`[data-wf-node="${CSS.escape(current.id)}"]`);
    const view=viewport.current;
    if(!target || !view)return;
    const from=target.getBoundingClientRect(), bounds=view.getBoundingClientRect();
    if(from.bottom>bounds.bottom || from.top<bounds.top) view.scrollTop+=from.top-bounds.top-28;
    if(from.right>bounds.right || from.left<bounds.left) view.scrollLeft+=from.left-bounds.left-20;
  },[current?.id,autoFocus]);

  function go(value:number|null) {
    if(value==null)setReplayNodes(null);
    else if(position==null)setReplayNodes(liveNodes);
    setPosition(value);setPlaying(false);setSelected(null);setSelectedEdge(null);
  }
  function setFilter(value:Stage) {setStage(value);go(null);}
  function panStart(event:PointerEvent<HTMLDivElement>){
    if(!viewport.current || (event.target as HTMLElement).closest('button') || event.button!==0 || event.pointerType==='touch' || (event.target as Element).closest('.ft-wf-link-hit'))return;
    drag.current={x:event.clientX,y:event.clientY,left:viewport.current.scrollLeft,top:viewport.current.scrollTop};
    viewport.current.setPointerCapture(event.pointerId);
    setAutoFocus(false);
  }

  return <div className={`ft-wf ${full || presentation?'ft-wf-full':''} ${presentation?'ft-wf-presentation':''}`}
    ref={root} tabIndex={-1} role="dialog" aria-label="FinTrust Workflow Visualizer" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();onClose();}}}>
    <header className="ft-wf-header">
      <div className="ft-wf-wordmark">F</div>
      <div className="ft-wf-heading"><h2>FinTrust Workflow Visualizer</h2><p>FT-{applicationId.slice(0,8).toUpperCase()} {loadState!=='denied' && (detail?.summary?.package?.name ?? packageName) && <span>· {detail?.summary?.package?.name ?? packageName}</span>}</p></div>
      <div className="ft-wf-header-actions">
        <button title="Chế độ trình chiếu" aria-label="Chế độ trình chiếu" aria-pressed={presentation} onClick={()=>setPresentation(!presentation)}><MonitorPlay size={18}/></button>
        <button title={full?'Thu nhỏ':'Toàn màn hình'} aria-label={full?'Thu nhỏ':'Toàn màn hình'} onClick={()=>setFull(!full)}>{full?<Minimize size={18}/>:<Maximize size={18}/>}</button>
        <button title="Xuất PNG" aria-label="Xuất PNG" disabled={!filtered.length} onClick={()=>exportWorkflow(filtered,applicationId,status,expanded)}><ArrowDownToLine size={18}/></button>
        <button title="Đóng" aria-label="Đóng Visualizer" onClick={onClose}><X size={19}/></button>
      </div>
    </header>
    {!presentation && loadState!=='denied' && <div className="ft-wf-context" aria-label="Thông tin hồ sơ">
      {detail?.summary?.borrower?.displayName && <span><small>Người vay</small>{detail.summary.borrower.displayName}</span>}
      {detail?.workflow?.linkedBank && <span><small>Ngân hàng liên kết</small>{detail.workflow.linkedBank}</span>}
      {detail?.summary?.lender?.name && <span><small>Ngân hàng cho vay</small>{detail.summary.lender.name}</span>}
      {detail?.summary?.amountVnd!=null && <span><small>Số tiền · kỳ hạn</small>{formatVnd(detail.summary.amountVnd)} · {detail.summary.termMonths} tháng</span>}
      {start && <span><small>Bắt đầu</small>{formatDateTime(start)}</span>}
      {elapsed!=null && <span><small>Thời gian ghi nhận</small>{elapsed>=60?`${Math.floor(elapsed/60)} phút `:''}{elapsed%60} giây</span>}
    </div>}
    <div className="ft-wf-tools">
      <label>Giai đoạn <select value={stage} onChange={event=>setFilter(event.target.value as Stage)}>{Object.entries(stages).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <span role="status">{loadState==='denied'?'Hồ sơ ngoài quyền xem':status ? statusLabel(status) : 'Đang tải hồ sơ'}</span>
      <label><input type="checkbox" checked={autoFocus} onChange={event=>setAutoFocus(event.target.checked)}/> Tự cuộn</label>
      <label><input type="checkbox" checked={expanded} onChange={event=>setExpanded(event.target.checked)}/> Mở rộng</label>
    </div>
    <div className="ft-wf-workspace">
      <div className="ft-wf-canvas-wrap">
        <div className="ft-wf-canvas" ref={viewport} onPointerDown={panStart} onPointerMove={event=>{
          if(!drag.current || !viewport.current)return;
          viewport.current.scrollLeft=drag.current.left+drag.current.x-event.clientX;
          viewport.current.scrollTop=drag.current.top+drag.current.y-event.clientY;
        }} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>
          {displayed.length ? <div className="ft-wf-scale" style={{width:canvasWidth*zoom/100,height:heightOf(displayed)*zoom/100}}>
            <div className="ft-wf-graph" style={{width:canvasWidth,height:heightOf(displayed),transform:`scale(${zoom/100})`}}>
              <svg width={canvasWidth} height={heightOf(displayed)} className="ft-wf-links" aria-hidden="true">
                <defs><marker id="ft-workflow-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 Z" fill="#849bb1"/></marker></defs>
                {edges.map(item=><g key={item.id} onClick={()=>{setSelectedEdge(item.id);setSelected(item.target);}}>
                  <path d={item.path} className="ft-wf-link-hit"/><path d={item.path} className={item.target===current?.id?'ft-wf-link-active':''} markerEnd="url(#ft-workflow-arrow)"/>
                </g>)}
              </svg>
              {displayed.map((node,i)=>{
                const Icon=icons[node.actor];
                return <button key={node.id} data-wf-node={node.id} aria-pressed={current?.id===node.id}
                  className={`ft-wf-node actor-${node.actor} ${isWaiting(node.status)?'is-waiting':''} ${isFailed(node.status)?'is-alert':''}`}
                  style={{left:xOf(node),top:yOf(i),width:nodeWidth}} onClick={()=>{setSelected(node.id);setSelectedEdge(null);}}>
                  <Icon size={19} aria-hidden="true"/><span><small>{actors[node.actor]}</small><strong>{node.title}</strong>
                    <em>{statusLabel(node.status)}{expanded && node.at ? ' · '+new Date(node.at).toLocaleTimeString('vi-VN'):''}</em></span>
                </button>;
              })}
            </div>
          </div> : <p className="ft-wf-empty">{loadState==='error'?'Chưa tải được lịch sử.':loadState==='denied'?'Bạn chưa có quyền mở chi tiết hồ sơ này.':loadState==='loading' && api?'Đang tải dữ liệu hồ sơ…':'Chưa có sự kiện được ghi nhận cho giai đoạn này.'} {loadState==='error' && <button onClick={()=>refresh.current?.()}>Thử lại</button>}</p>}
        </div>
        {!!displayed.length && <><div className="ft-wf-minimap" aria-label="Bản đồ thu nhỏ">
          <button aria-label="Về đầu sơ đồ" title="Về đầu sơ đồ" onClick={()=>{if(viewport.current) viewport.current.scrollTop=0;}}><svg viewBox="0 0 100 60" aria-hidden="true">{displayed.filter((_,i)=>displayed.length<=30||i%Math.ceil(displayed.length/30)===0).map((node,i,array)=>
            <rect key={node.id} x={xOf(node)/8} y={4+52*i/Math.max(1,array.length)} width="38" height={Math.max(1,Math.min(4,42/array.length))} rx="1" fill={colors[node.actor]}/>)}</svg></button>
        </div><div className="ft-wf-zoom" aria-label="Thu phóng sơ đồ">
          <button aria-label="Thu nhỏ sơ đồ" onClick={()=>setZoom(value=>Math.max(35,value-15))}><Minus size={16}/></button>
          <output>{zoom}%</output><button aria-label="Phóng to sơ đồ" onClick={()=>setZoom(value=>Math.min(150,value+15))}><Plus size={16}/></button>
          <button aria-label="Vừa khung" title="Vừa khung" onClick={()=>{const view=viewport.current;if(view)setZoom(Math.max(8,Math.min(100,Math.floor(100*Math.min(view.clientWidth/canvasWidth,view.clientHeight/heightOf(displayed))))));}}><Scan size={16}/></button>
        </div></>}
      </div>
      {!presentation && <aside className="ft-wf-inspector" aria-label="Chi tiết nút">
        <div className="ft-wf-inspector-top"><h3>Data Inspector</h3><ChevronDown size={16}/></div>
        {current ? <>
          <small className="ft-wf-actor" style={{color:colors[current.actor]}}>{actors[current.actor]}</small>
          <h4 className="ft-wf-inspector-title">{edge?'Đường chuyển dữ liệu':current.title}</h4>
          {edge && <Fields title="Kết nối" fields={[['Nguồn',displayed.find(node=>node.id===edge.parent)?.title],['Đích',current.title]]}/>}
          <p>{current.description}</p>
          <Fields title="Trạng thái" fields={[['Kết quả',statusLabel(current.status)],['Thời điểm',current.at?formatDateTime(current.at):null]]}/>
          <Fields title="Đầu vào" fields={current.input}/>
          <Fields title="Đầu ra" fields={current.output}/>
          <details className="ft-wf-inspector-fields"><summary>Siêu dữ liệu đã lọc</summary><pre>{JSON.stringify({stage:current.stage,status:current.status,occurredAt:current.at},null,2)}</pre></details>
          {current.checks?.length ? <div className="ft-wf-inspector-fields"><h4>Quy tắc đã đối chiếu</h4>{current.checks.map(check=>
            <details key={check.code}><summary>{check.label} <span>{statusLabel(check.status)}</span></summary>
              {check.description && <p>{check.description}</p>}
              <Fields title={check.code} fields={[['Thực tế',check.actual],['Ngưỡng',check.requirement],['Lý do',check.reasonCode]]}/>
            </details>)}</div>:null}
          {current.proof && <><Fields title="Bằng chứng" fields={[['Mạng',current.proof.network],['Contract',current.proof.contractId],
            ['Digest',current.proof.digest],['Mã giao dịch',current.proof.txHash],['Ledger',current.proof.ledger]]}/>
            {current.proof.confirmedAt && (()=>{const href=buildStellarExplorerUrl({network:current.proof.network ?? '',txHash:current.proof.txHash,status:'CONFIRMED'});return href?<a href={href} target="_blank" rel="noreferrer">Xem giao dịch Stellar Testnet</a>:null;})()}</>}
        </>:<p>Chọn một bước để xem nguồn, dữ liệu và kết quả đã ghi nhận.</p>}
      </aside>}
    </div>
    <footer className="ft-wf-playback" aria-label="Điều khiển phát lại">
      <button aria-label="Phát lại từ đầu" title="Phát lại từ đầu" disabled={!filtered.length} onClick={()=>{go(0);setPlaying(true);}}><RotateCcw size={16}/></button>
      <button aria-label="Bước trước" disabled={index===0} onClick={()=>go(index-1)}><ArrowLeft size={16}/></button>
      <button aria-label={playing && index<last?'Tạm dừng':'Phát'} disabled={!filtered.length} onClick={()=>{
        if(playing && index<last){setPlaying(false);return;}go(index>=last?0:index);setPlaying(true);
      }}>{playing && index<last?<Pause size={16}/>:<Play size={16}/>}</button>
      <button aria-label="Bước sau" disabled={index>=last} onClick={()=>go(index+1)}><ArrowRight size={16}/></button>
      <input aria-label="Vị trí phát lại" type="range" min={0} max={last} value={index} disabled={!filtered.length} onChange={event=>go(Number(event.target.value))}/>
      <small>{filtered.length?index+1:0}/{filtered.length}</small>
      <select aria-label="Tốc độ phát" value={speed} onChange={event=>setSpeed(Number(event.target.value))}>{[0.5,1,2,4].map(rate=><option key={rate} value={rate}>{rate}×</option>)}</select>
      <button aria-pressed={position===null} onClick={()=>go(null)} className="ft-wf-live"><Radio size={15}/> Live</button>
      {queued>0 && <small>{queued} hồ sơ chờ</small>}
    </footer>
  </div>;
}
