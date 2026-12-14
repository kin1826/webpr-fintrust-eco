import { describe, expect, it } from 'vitest';
import type { AssessmentDetail } from '../../../types/assessmentRemake';
import type { LookupRequest } from '../../../services/adminLookupClient';
import { buildWorkflow } from './workflowModel';

const started='2026-12-13T09:00:00.123Z';
const lookup: LookupRequest = {
  id:'req',applicationId:'app',borrowerId:'borrower',borrowerName:'Borrower',bankId:'bank',bankName:'Bank A',
  mode:'AUTOMATIC',status:'DENIED',scopes:['DEBT'],purpose:'Xác minh nghĩa vụ',createdAt:started,expiresAt:null,
  consentStatus:'DENIED',reason:'Người vay từ chối',addedFields:[],rounds:[],
  history:[{status:'CONSENT_DENIED',occurredAt:'2026-12-13T09:01:00Z'}]
};
const first = {
  round:1 as const,occurredAt:'2026-12-13T09:00:00Z',snapshotAt:started,fts:80,outcome:'CONTRACT_PASS',
  revision:'4',checks:[],components:{cashFlow:75,repaymentCapacity:92},proof:null,
};
const data = {
  id:'app',summary:{submittedAt:started},workflow:{linkedBank:'Bank B',baseline:null,rounds:[first],events:[],ai:null}
} as unknown as AssessmentDetail;

describe('workflow visualizer evidence',()=>{
  it('keeps intake ahead of its first contract round and shows denial without inventing a second round',()=>{
    const nodes=buildWorkflow(data,[lookup],[]);
    const ids=nodes.map(node=>node.id);
    expect(ids.indexOf('submitted')).toBeLessThan(ids.indexOf('round-1'));
    expect(ids.indexOf('snapshot-1')).toBeLessThan(ids.indexOf('round-1'));
    expect(nodes.find(node=>node.id==='lookup-result')?.status).toBe('DENIED');
    expect(ids).not.toContain('round-2');
  });
  it('links both observed sources and preserves both real results when FTS drops',()=>{
    const workflow=data.workflow!;
    const second={...first,round:2 as const,revision:'5',fts:43,outcome:'CONTRACT_FAIL',
      snapshotAt:'2026-12-13T09:01:01.200Z',occurredAt:'2026-12-13T09:01:01Z'};
    const received={...lookup,status:'COMPLETED',consentStatus:'GRANTED',reason:null,
      history:[{status:'COMPLETED',occurredAt:'2026-12-13T09:01:01Z'}]};
    const nodes=buildWorkflow({...data,workflow:{...workflow,rounds:[first,second]}},[received],[]);
    expect(nodes.find(node=>node.id==='snapshot-2')?.parentIds).toEqual(['snapshot-1','lookup-result','round-1']);
    expect(nodes.map(node=>node.id).indexOf('snapshot-2')).toBeLessThan(nodes.map(node=>node.id).indexOf('round-2'));
    expect(nodes.find(node=>node.id==='round-2')?.status).toBe('CONTRACT_FAIL');
  });
  it('renders the four-factor formula and metrics on the versioned snapshots',()=>{
    const modern = {
      ...first, modelVersion:'FTS-DEMO-0.2', fts:92,
      components:{cashFlow:80,repaymentCapacity:85,savings:85,reserve:100,incomeStability:100},
      metrics:{dtiPct:20,srPct:20,efMonths:6,cvPct:0},
    };
    const second = {
      ...modern, round:2 as const, revision:'5', fts:67,
      components:{...modern.components,reserve:0}, metrics:{...modern.metrics,efMonths:0},
    };
    const workflow = {...data.workflow!,rounds:[modern,second]};
    const nodes = buildWorkflow({...data,workflow},[],[]);
    const initial = nodes.find(node=>node.id==='snapshot-1');
    const updated = nodes.find(node=>node.id==='snapshot-2');
    expect(initial?.description).toContain('25% dự phòng');
    expect(initial?.output).toContainEqual(['Quỹ dự phòng · 25%',100]);
    expect(initial?.output).toContainEqual(['EF','6 tháng']);
    expect(updated?.output).toContainEqual(['Quỹ dự phòng · 25%',0]);
    expect(updated?.output).toContainEqual(['FTS sau tra cứu',67]);
  });

  it('shows the pinned DTI result beside each contract round',()=>{
    const dtiCheck = {
      code:'PROJECTED_DTI', label:'DTI dự kiến', description:'Nghĩa vụ dự kiến ÷ thu nhập xác minh × 100%',
      actual:'27,47%', requirement:'≤ 25,00%', status:'FAIL'
    };
    const rounds = [
      {...first,checks:[dtiCheck]},
      {...first,round:2 as const,checks:[{...dtiCheck,actual:'19,62%',status:'PASS'}]},
    ];
    const nodes=buildWorkflow({...data,workflow:{...data.workflow!,rounds}},[],[]);
    expect(nodes.find(node=>node.id==='round-1')?.output).toContainEqual(['DTI dự kiến','27,47%']);
    expect(nodes.find(node=>node.id==='round-2')?.output).toContainEqual(['Ngưỡng DTI','≤ 25,00%']);
    expect(nodes.find(node=>node.id==='round-2')?.output).toContainEqual(['Kiểm tra DTI','Đạt']);
  });

  it('shows the cancelled contract step in live and historical views without implying a decision',()=>{
    const event = {id:'stop',phase:'EVALUATING',status:'CANCELLED',occurredAt:started};
    const live = buildWorkflow(null,[],[event]);
    const history = buildWorkflow({...data,workflow:{...data.workflow!,rounds:[]},
      timeline:[{...event,phase:'CONTRACT'}]},[],[]);
    for (const nodes of [live,history]) {
      expect(nodes.find(node=>node.status==='CANCELLED')?.title).toBe('Smart Contract · Đã dừng thẩm định');
      expect(nodes.some(node=>node.id==='round-1')).toBe(false);
    }
  });

});
