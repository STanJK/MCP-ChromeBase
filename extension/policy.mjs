import {requireThat} from './vault.mjs';

export const validModule = id => typeof id === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(id);
const label = s => typeof s === 'string' && s.trim().length > 0 && s.length <= 60 && !/[\x00-\x1f]/.test(s);
export const toolName = (id,tool) => id + '__' + tool.name;
export function profileRevision(profiles,modules,{project,name,allow}) {
  requireThat(label(project) && label(name),'请填写项目和授权配置名称');
  requireThat(Array.isArray(allow) && allow.length > 0,'请至少授权一个工具');
  const grants = [...new Set(allow)].sort();
  const pins = {};
  for (const cap of grants) {
    const id = typeof cap === 'string' && cap.split('__')[0];
    const mod = modules.get(id);
    requireThat(mod?.tools.some(t=>toolName(id,t)===cap),'工具已失效，请重新加载');
    pins[id] = mod.digest;
  }
  const last = profiles.find(p=>p.project===project.trim() && p.name===name.trim());
  return {id:crypto.randomUUID(),project:project.trim(),name:name.trim(),
    revision:(last?.revision ?? 0)+1,grants,pins};
}

export function issue(profile,credential,{minutes,deny=[],auto=false},now=Date.now()) {
  requireThat(profile && credential && credential.expires>now,'请先选择配置并设置有效密钥');
  requireThat(Number.isSafeInteger(minutes) && minutes>=1 && minutes<=525600,'会话时长超出范围');
  requireThat(Array.isArray(deny) && deny.every(cap=>profile.grants.includes(cap)),'无效的会话限制');
  requireThat(profile.grants.some(cap=>!deny.includes(cap)),'本次会话没有可用工具');
  requireThat(!auto || credential.persist,'自动恢复需要先保存加密凭据');
  return {id:crypto.randomUUID(),created:now,lastUsed:null,revoked:null,
    expires:Math.min(credential.expires, now+minutes*60000),auto:auto===true,
    binding:structuredClone(credential),profile:structuredClone(profile),deny:[...new Set(deny)]};
}
export function status(session,now=Date.now()) {
  if (!session) return 'NONE';
  if (session.revoked != null) return 'REVOKED';
  if (now>=session.expires || now>=session.binding.expires) return 'EXPIRED';
  return 'ACTIVE';
}
export function permitted(session,modules,cap,now=Date.now()) {
  if (status(session,now)!=='ACTIVE' || !session.profile.grants.includes(cap) || session.deny.includes(cap)) return false;
  const id=cap.split('__')[0], mod=modules.get(id);
  const pin=session.profile.pins[id];
  return !!mod && !!pin && (mod.digest===pin || mod.development===true) &&
    mod.tools.some(t=>toolName(id,t)===cap);
}

export function auditEntry(session,cap,decision,result,started) {
  // Never copy attacker-provided names, arguments, return data or error messages.
  return {at:Date.now(),session:session?.id ?? 'local',project:session?.profile.project ?? 'local',
    capability:session && !session.profile.grants.includes(cap) ? 'unknown' : cap,
    decision,result,ms:Math.max(0,Math.round(performance.now()-started))};
}
