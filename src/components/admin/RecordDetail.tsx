import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { PageHead } from './ui';
import { blank, ItemDialog } from './ItemEditor';
import type { RecordKind } from './Records';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { HangerLoader, StatusPill } from '@/components/site/bits';
import { LEAD_SOURCES, LEAD_STATUSES, normalizePhone, pkr, photoUrl, PK_PHONE } from '@/lib/format';
const back = {inventory:'/admin/inventory',leads:'/admin/leads'} as const;
export function RecordDetail({kind,id}:{kind:RecordKind;id:string}) {
 const qc=useQueryClient(); const [edit,setEdit]=useState(false);
 const record=useQuery({queryKey:['admin','detail',kind,id],enabled:id!=='new',queryFn:async()=>{
  let response: any;
  if(kind==='inventory') { const {data,error}=await supabase.from('items').select('*,item_costs(cost_price),collections(name)').eq('id',id).single(); if(error)throw error;return data; }
  if(kind==='leads')response=await supabase.from('leads').select('*,customers(*),items(title)').eq('id',id).single();
  if(response.error)throw response.error;return response.data;
 }});
 const collections=useQuery({queryKey:['collections'],enabled:kind==='inventory',queryFn:async()=>{const{data,error}=await supabase.from('collections').select('*').order('name');if(error)throw error;return data??[];}});
 const refresh=()=>{qc.invalidateQueries({queryKey:['admin']});setEdit(false);};
 const save=async(table:'leads'|'items',patch:any)=>{const{error}=await supabase.from(table).update(patch).eq('id',id);if(error)toast.error(error.message);else{toast.success('Saved');refresh();}};
 if(id==='new'&&kind==='leads')return <NewLead/>;
 if(record.isLoading)return <HangerLoader/>;
 if(record.isError||!record.data)return <p role="alert">This record could not be loaded. <Button asChild variant="outline"><Link to={back[kind]}>Back to list</Link></Button></p>;
 const r=record.data;
 return <div className="max-w-3xl"><Button asChild variant="ghost" className="mb-4"><Link to={back[kind]}>← Back to {kind}</Link></Button><PageHead title={kind==='inventory'?r.title:r.customers?.name??'Website visitor'}>{kind==='inventory'&&<Button onClick={()=>setEdit(true)}>Edit item</Button>}</PageHead>
 {kind==='inventory'&&<><div className="grid gap-6 sm:grid-cols-[180px_1fr]"><img src={photoUrl(r.photos?.[0])} alt={r.title} className="w-full rounded-md object-cover"/><div className="space-y-4"><p className="text-2xl font-bold">{pkr(r.sell_price)}</p><StatusPill status={r.status}/><p>Size {r.size} · {r.category}</p><p className="text-muted-foreground">{r.description}</p><p>{r.condition_notes}</p><p className="text-sm">Bazaar: {r.source_bazaar} · {r.date_sourced}</p><Label>Collection<select className="mt-1 block h-10 w-full rounded-md border bg-background px-3" value={r.collection_id??''} onChange={e=>save('items',{collection_id:e.target.value||null})}><option value="">No collection</option>{collections.data?.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Label><Button variant="outline" disabled={r.status==='Sold'} onClick={()=>save('items',{status:'Sold'})}>Mark as Sold</Button></div></div>{edit&&<ItemDialog draft={{...blank(),...r,cost_price:r.item_costs?.cost_price??0,subcategory:r.subcategory??'',condition_notes:r.condition_notes??'',description:r.description??'',source_bazaar:r.source_bazaar??'',date_sourced:r.date_sourced??'',measurements:Object.entries(r.measurements??{}).map(([k,v])=>`${k}: ${v}`).join('\n')}} onClose={()=>setEdit(false)} onSaved={refresh}/>}</>}
 {kind==='leads'&&<form className="grid gap-5" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);save('leads',{status:f.get('status'),note:f.get('note')});}}><p>{r.customers?.phone} · {r.source} · {r.items?.title??'No item selected'}</p><Label>Status<select name="status" defaultValue={r.status} className="mt-1 block h-10 w-full rounded-md border bg-background px-3">{LEAD_STATUSES.map(s=><option key={s}>{s}</option>)}</select></Label><Label>Notes<Textarea name="note" maxLength={1000} defaultValue={r.note??''}/></Label><div className="flex gap-2"><Button>Save lead</Button><Button type="button" variant="outline" onClick={()=>save('leads',{last_reply_at:new Date().toISOString(),status:r.status==='New'?'Contacted':r.status})}>Mark replied</Button></div></form>}
 </div>;
}
function NewLead(){const [busy,setBusy]=useState(false);return <div className="max-w-lg"><PageHead title="Add lead"/><form className="grid gap-4" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const f=new FormData(form);const phone=String(f.get('phone'));if(!PK_PHONE.test(phone)){toast.error('Use 0300-1234567');return;}setBusy(true);try{let{data:c}=await supabase.from('customers').select('id').eq('phone',normalizePhone(phone)).maybeSingle();if(!c){const{data,error}=await supabase.from('customers').insert({name:String(f.get('name')),phone:normalizePhone(phone)}).select('id').single();if(error)throw error;c=data;}if(!c)throw new Error('Customer not saved');const{error}=await supabase.from('leads').insert({customer_id:c.id,source:String(f.get('source')),note:String(f.get('note'))});if(error)throw error;toast.success('Lead saved');form.reset();}catch(err){toast.error((err as Error).message);}finally{setBusy(false);}}}><Label>Name<Input required name="name" minLength={2} maxLength={80}/></Label><Label>WhatsApp number<Input required name="phone" placeholder="0300-1234567"/></Label><Label>Where they asked<select name="source" className="mt-1 block h-10 w-full rounded-md border bg-background px-3">{LEAD_SOURCES.map(s=><option key={s}>{s}</option>)}</select></Label><Label>Notes<Textarea name="note" maxLength={1000}/></Label><Button disabled={busy}>Save lead</Button><Button asChild variant="ghost"><Link to="/admin/leads">Back to leads</Link></Button></form></div>;}
