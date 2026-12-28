// Task tracking only needs structural attributes. Opt-in reactions inspect a
// bounded amount of settled prose once, locally, without retaining the text.
function observeTasks({onState,onDone,wantReaction=()=>false,onFailure}) {
  const conversation='[data-conversation-session]'
  const primary=conversation+':not([data-conversation-variant="embedded"])'
  const flowSelector='[data-chat-flow]'
  const runSelector='[data-chat-running]'
  const turnSelector='[data-chat-turn]'
  const thinkingSelector='[data-variant="think"][data-state="running"]'
  const disconnect='button[data-phase="connecting"],button[data-phase="disconnected"]'
  const inactive='[hidden],[inert],[aria-hidden="true"]'
  const signals=[conversation,flowSelector,runSelector,turnSelector,'[data-turn-tail]',
    '[data-turn-process]','[data-streaming]','[data-variant="think"]',disconnect].join(',')
  let dead=false,queued=false,timeout=0,offline=navigator.onLine===false
  let scope=null,flow=null,session=null,tracked=null,ignored='',previous=null
  const visible=el=>!!el&&!el.closest(inactive)&&
    (!el.checkVisibility||el.checkVisibility({visibilityProperty:true}))
  const owned=el=>el?.closest(conversation)===scope
  const belongs=el=>owned(el)&&flow.contains(el)
  const ownRow=el=>belongs(el)&&el.closest(flowSelector)===flow&&
    !el.parentElement.closest('[data-chat-flow-kind],'+turnSelector)
  const skip=[
    inactive,'[data-variant="think"]','[data-chat-group-part="reasoning"]','[data-step-process-body]',
    '[data-turn-process-inline]','[data-turn-process-member]','[data-turn-process-hidden]',
    '[data-streaming]:not([data-streaming="false"])','[data-state="running"]','[data-running]',
    '[data-message-bubble]','[data-turn-trigger]','[data-command-input]','[data-question-reply]',
    '[data-tool]','[data-tool-call]','[data-tool-result]','[data-retry-row]','[data-disclosure-header]',
    '[data-code]','[data-code-block]','[data-language]','[data-text-interaction-exclude]',
    '.katex','.sr-only','[role="status"]','[contenteditable]','[role="button"]'
  ].join(',')
  function classify(turn){
    // The last assistant seat can contain both a reasoning disclosure and
    // Markdown. Earlier seats in this turn may precede tool calls.
    const seats=flow.querySelectorAll('[data-chat-turn="'+turn+'"][data-chat-flow-kind="assistant-step"]')
    const answer=Array.from(seats).findLast(ownRow)
    if(!answer||!visible(answer)||answer.matches(skip))return ''
    let prose='',budget=512
    function walk(node,inside=false,depth=0){
      if(--budget<0||depth>24)return
      if(node.nodeType===3){
        if(inside)prose+=node.substringData(0,512-prose.length)
        return
      }
      if(node.nodeType!==1||node.matches(skip)||node.matches('[data-chat-flow-kind],'+turnSelector+','+conversation+','+flowSelector))return
      // Allow prose containers and inline emphasis only. Skip whole subtrees
      // such as code, quotes, math, tables, buttons, and embedded components.
      if(!node.matches('div,section,article,span,p,strong,em,b,i,u,s,del,mark,small,a,h1,h2,h3,h4,h5,h6,ul,ol,li,br'))return
      const style=getComputedStyle(node)
      if(style.display==='none'||style.visibility!=='visible'||style.opacity==='0')return
      if(node.hasAttribute('data-text-interaction-source')){
        if(inside)return
        inside=true
      }
      if(inside&&prose&&node.matches('p,li,h1,h2,h3,h4,h5,h6,br'))prose+=' '
      for(let child=node.firstChild;child&&budget>0&&prose.length<512;child=child.nextSibling)walk(child,inside,depth+1)
    }
    for(let child=answer.firstChild;child&&budget>0&&prose.length<512;child=child.nextSibling)walk(child)
    if(/不太?确定|说不准|不太?清楚|无法判断|有点犹豫|需要.{0,6}(确认|澄清|补充)|请.{0,4}(补充|澄清|提供更多)|(?:信息|资料|上下文).{0,4}(不足|缺失|不全|不完整)|😅|💦|\b(?:unsure|uncertain|not sure|clarify|more information|missing context)\b/i.test(prose))return 'sweat'
    if(/抱歉|对不起|很遗憾|没能|未能|未通过|没成功|失败了|执行失败|无法完成|难过|伤心|😢|😭|\b(?:sorry|failed|unfortunately|couldn't)\b/i.test(prose))return 'cry'
    if(/惊喜|惊讶|出乎意料|没想到|竟然|居然|哇[哦啊！!]|吓一跳|[!?！？]{2,}|😮|😲|\b(?:wow|surprise|unexpectedly)\b/i.test(prose))return 'surprise'
    if(/好耶|太好啦|太好了|太棒|真棒|恭喜|成功|搞定|顺利完成|已.{0,4}(完成|修好|修复|解决)|测试通过|好消息|开心|谢谢|🎉|😊|✅|\b(?:great|successfully|done|completed|congratulations)\b/i.test(prose))return 'happy'
    if(/[?？]|疑惑|好奇|为什么|要不要|🤔/.test(prose))return 'tilt'
    if(/分析|原理|步骤|结论|思路|推理|推导|公式|验证|对比|原因|逻辑|证据|总结|算法|🤓|\b(?:analysis|because|conclusion|steps)\b/i.test(prose))return 'glasses'
    return ''
  }
  function failed(turn){
    // DSH also renders turn-error for sign-out cancellations and interrupted
    // sessions. Check the fixed TurnProcess label, never the error message.
    const row='[data-chat-turn="'+turn+'"]'
    const error=flow.querySelector(row+'[data-chat-flow-kind="turn-error"]')
    const process=flow.querySelector(row+'[data-chat-flow-kind="turn-process"]')
    if(!ownRow(error)||!ownRow(process))return false
    const label=process.querySelector('button[data-turn-process="'+turn+'"] > span:first-child')
    const text=label?.firstChild
    return text?.nodeType===3&&!text.nextSibling&&text.length<24&&
      ['处理失败','Failed','失敗','Fallido','Échec','Fehlgeschlagen','Не удалось','Ошибка','Falha'].includes(text.substringData(0,24))
  }
  function publish(busy=false,thinking=false,anchor=null) {
    if(previous&&previous.busy===busy&&previous.thinking===thinking&&previous.anchor===anchor)return
    previous={busy,thinking,anchor}
    onState(previous)
  }
  function forget() {
    clearTimeout(timeout);timeout=0;tracked=null
  }
  function bind() {
    const views=Array.from(document.querySelectorAll(primary)).filter(visible)
    const view=views.length===1?views[0]:null
    const id=view?.getAttribute('data-conversation-session')
    const column=view?.querySelector(flowSelector)
    const changed=view!==scope||column!==flow||id!==session
    if(changed) {
      forget()
      scope=view;flow=column;session=id;ignored=''
    }
    return changed
  }
  function terminal(turn) {
    const row='[data-chat-turn="'+turn+'"]'
    if(flow.querySelector(row+':is([data-chat-flow-kind="turn-error"],[data-chat-flow-kind="turn-max-tokens"])'))return -1
    const result=flow.querySelector('button[data-turn-process="'+turn+'"]')
    const footer=flow.querySelector('[data-turn-tail="'+turn+'"]')
    // TurnProcessNodeView renders a nested duration (value + unit) only when
    // both boundaries exist and the turn wasn't cancelled, interrupted or failed.
    if(result&&!result.querySelector(':scope > span > span'))return -1
    // Turn-tail alone is NOT a success signal. Even aborted turns get a tail.
    // Require a finalized answer and its current-turn action affordance as well.
    if(result&&footer&&belongs(result)&&belongs(footer)&&
      footer.getAttribute('data-actions-reveal')==='always')return 1
    return 0
  }
  function scan() {
    queued=false
    if(dead)return
    const changed=bind()
    if(!session||!flow||!owned(flow)) {forget();publish();return}
    const running=flow.querySelector(runSelector)
    const active=!!(running&&belongs(running)&&!running.hasAttribute('data-holding')&&visible(running))
    // Ignore hidden, retained conversations and nested inspectors. The most
    // recent turn can already be closed while an adjacent queued turn starts.
    const rows=flow.querySelectorAll(turnSelector)
    let turn=''
    for(let i=rows.length-1;i>=0;i--) {
      const key=rows[i].getAttribute('data-chat-turn')
      if(/^\d+$/.test(key)&&owned(rows[i])) {turn=key;break}
    }
    if(offline||document.querySelector(disconnect)||scope.matches('[data-content-phase="loading"],[data-content-phase="error"]')) {
      ignored=turn||ignored;forget();publish();return
    }
    const now=performance.now()
    let done=false,failure=false,fresh=false
    if(tracked) {
      const status=terminal(tracked.turn)
      fresh=tracked.fresh
      if(status<0||tracked.turn!==turn||now>=tracked.expires) {
        failure=status<0&&!active&&tracked.turn===turn&&now>=tracked.trustAt&&now<tracked.expires
        ignored=tracked.turn;forget()
      } else if(!active||status===1) {
        if(status===1&&!active) {
          // An already running turn restored on mount must have remained live
          // briefly, rather than being a snapshot immediately replaced by history.
          done=now>=tracked.trustAt
          ignored=tracked.turn;forget()
        } else if(!timeout) {
          // RunningStatus and the committed footer can arrive in either order.
          // Never interpret a disappeared spinner, a timer or an empty view as success.
          tracked.expires=now+1800
          timeout=setTimeout(schedule,1810)
        }
      }
    }
    const current='[data-chat-turn="'+turn+'"]'
    if(active&&turn&&turn!==ignored&&!tracked&&
      !flow.querySelector(current+'[data-chat-flow-kind="turn-tail"],[data-turn-process="'+turn+'"],[data-turn-tail="'+turn+'"]')) {
      tracked={turn,trustAt:now+(changed?350:0),expires:Infinity,fresh:!changed}
    }
    if(!active)publish()
    else {
      const assistant=current+'[data-chat-flow-kind="assistant-step"]'
      // The streaming wrapper also surrounds reasoning. Only a live Think
      // disclosure marks the last block as reasoning during assistant output.
      const reasoning=turn&&flow.querySelector(assistant+' '+thinkingSelector)
      const replying=turn&&flow.querySelector(assistant+' [data-streaming]:not([data-streaming="false"])')
      const thinking=!!reasoning||!replying
      const label=running.querySelector(':scope > span:last-of-type:not([aria-hidden="true"]):not([role="status"])')
      // RunningStatus outlives the final reasoning block. Even an empty
      // streaming wrapper can precede the first visible answer token.
      publish(true,thinking,label||running)
    }
    if(dead)return
    if(done)onDone(fresh&&wantReaction()===true?classify(turn):'')
    else if(failure&&fresh&&onFailure&&wantReaction()===true&&failed(turn))onFailure('cry')
  }
  function schedule() {
    if(!dead&&!queued) {queued=true;queueMicrotask(scan)}
  }
  function structural(node) {
    return node.nodeType===1&&(node.matches(signals)||!!node.querySelector(signals))
  }
  const observer=new MutationObserver(records=>{
    for(const m of records) {
      if(m.type==='attributes') {
        if(m.attributeName==='data-state'&&!m.target.matches('[data-variant="think"]'))continue
        if(m.attributeName==='data-phase'&&m.target.tagName!=='BUTTON')continue
        schedule();return
      }
      // Mounting our own decorative child never changes task state.
      if(m.addedNodes.length+m.removedNodes.length===1&&
        (m.addedNodes[0]||m.removedNodes[0]).hasAttribute?.('data-xy-inline'))continue
      if(m.target.matches?.('[data-chat-running],[data-turn-process],[data-turn-tail]')) {schedule();return}
      for(const list of [m.addedNodes,m.removedNodes])for(const node of list) {
        if(structural(node)) {schedule();return}
      }
    }
  })
  observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:[
    'hidden','inert','aria-hidden','data-conversation-session','data-content-phase','data-chat-turn',
    'data-chat-flow-kind','data-chat-running','data-holding','data-state','data-streaming',
    'data-turn-process','data-turn-tail','data-actions-reveal','data-phase'
  ]})
  function lost() {offline=true;ignored=tracked?.turn||ignored;forget();schedule()}
  function resume() {offline=navigator.onLine===false;schedule()}
  window.addEventListener('offline',lost)
  window.addEventListener('online',resume)
  window.addEventListener('pageshow',resume)
  window.addEventListener('pagehide',lost)
  document.addEventListener('visibilitychange',schedule)
  schedule()
  return ()=>{
    dead=true;observer.disconnect();forget()
    window.removeEventListener('offline',lost)
    window.removeEventListener('online',resume)
    window.removeEventListener('pageshow',resume)
    window.removeEventListener('pagehide',lost)
    document.removeEventListener('visibilitychange',schedule)
    scope=flow=session=previous=null
  }
}
