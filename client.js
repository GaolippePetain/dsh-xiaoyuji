// Web client contribution for the optional chat overlay in DSH Go.
// Desktop and the full web UI retain the host-injected widget.
window.__ModuleLoader__.load({
  id: 'dsh-xiaoyuji',
  factory(require) {
    const {createElement, useEffect, useRef} = require('react')
    function PetSeat() {
      const ref = useRef(null)
      useEffect(() => {
        const node = ref.current
        const notify = () => window.dispatchEvent(new Event('xiaoyuji-seat'))
        // Go first looks for a nonempty outlet, then marks the selected slot.
        // Only expose an inert sizing box until the latter has happened.
        const sync = () => {
          node.hidden = document.documentElement.dataset.dshGoIslandForm !== 'overlay'
          notify()
        }
        const size = new MutationObserver(sync)
        size.observe(document.documentElement, {attributes:true, attributeFilter:['data-dsh-go-island-form']})
        node.dataset.xyjSeat = 'chat'
        sync()
        return () => {
          size.disconnect()
          delete node.dataset.xyjSeat
          notify()
        }
      }, [])
      return createElement('div', {ref, hidden:true, style:{
        position:'fixed', left:0, right:0, top:'var(--dsh-go-island-top, 0px)',
        bottom:'var(--dsh-go-island-bottom, 0px)', pointerEvents:'none'
      }})
    }
    return {
      name:'dsh-xiaoyuji',
      inject:['slots'],
      apply(ctx) {
        const name = 'shell.overlay'
        ctx.slots.inject(name, () => ctx.slots.register({
          name, id:'dsh-xiaoyuji:pet', label:() => '小鱼机 · 余额桌宠', order:900
        }, PetSeat))
      }
    }
  }
})
