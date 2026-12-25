export const initial = { count:0 };
export const tools = [{
  name:'add', label:'加一', description:'给独立的本地计数器加一。',
  inputSchema:{type:'object',properties:{},additionalProperties:false},
  run(args, state) {
    if (Object.keys(args).length) throw Error('此工具无需参数');
    const next = {count:state.read().count+1};
    state.write(next);
    return next;
  }
}];
export function render(root, state) { root.textContent = '累计 ' + state.count + ' 次'; }
