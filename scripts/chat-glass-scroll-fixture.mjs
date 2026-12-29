import assert from "node:assert/strict";

// Mount real message rows in a recycling viewport; no server or account data.
export const glassScrollEntry = `
function GlassScrollFixture() {
  const [start, setStart] = React.useState(0);
  const items = React.useMemo(() => Array.from({length: 160}, (_, i) => ({
    id: 'scroll-' + i, senderId: i % 2 ? 'bot' : 'me',
    text: 'Glass scroll fixture ' + i,
    createdAt: '2026-11-26T10:00:00Z',
  })), []);
  return h('div', {'data-glass-scroll': '',style:{height:520,overflow:'auto'},
    onScroll: e => setStart(Math.max(0, Math.min(140, Math.floor(e.currentTarget.scrollTop/64)-3)))},
    h('div',{style:{height:items.length*64,position:'relative'}},
      items.slice(start,start+20).map((message,i)=>h('div',{
        key:message.id,'data-qa-row':message.id,style:{position:'absolute',top:(start+i)*64,left:0,right:0}
      },h(ConversationMessageRow,{row:{message,index:start+i,top:0,rowSpacingClassName:'',showDateSeparator:false,chainWithPrevious:false,chainWithNext:false},shared:{...base,messages:items}})))));
}
`;

export async function measureGlassScroll(browser, url) {
  for (const glass of [false, true]) {
    const page = await browser.newPage({viewport:{width:390,height:844}, reducedMotion:glass?"no-preference":"reduce"});
    try {
      await page.addInitScript(() => {
        window.tailCost = {geometryReads:0, contentReads:0, maskWrites:0, surfaceWrites:0};
        for (const key of ["offsetWidth","offsetHeight"]) {
          const descriptor=Object.getOwnPropertyDescriptor(HTMLElement.prototype,key);
          Object.defineProperty(HTMLElement.prototype,key,{...descriptor,get(){
            if (this.querySelector(":scope > [data-message-material-tail]")) window.tailCost.geometryReads++;
            if (this.matches("[data-smooth-content-update], [data-smooth-content-update] > .flow-root")) window.tailCost.contentReads++;
            return descriptor.get.call(this);
          }});
        }
        const set=CSSStyleDeclaration.prototype.setProperty;
        CSSStyleDeclaration.prototype.setProperty=function(name,...args){
          if(name==="--message-unified-mask"||name==="--message-unified-edge")window.tailCost.maskWrites++;
          if(name==="--message-surface-width"||name==="--message-surface-height")window.tailCost.surfaceWrites++;
          return set.call(this,name,...args);
        };
      });
      await page.goto(url + "/fixture?theme=light&scrollCost=1&glass="+Number(glass));
      await page.waitForSelector("[data-qa-row=scroll-0] [data-message-material-tail]",{state:"attached"});
      for (const pos of [21,42,63,84,105,126]) {
        await page.locator("[data-glass-scroll]").evaluate((el,n)=>{el.scrollTop=n*64}, pos);
        await page.waitForSelector("[data-qa-row=scroll-"+(pos+15)+"] [data-message-material-tail]",{state:"attached"});
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      }
      const result=await page.evaluate(material=>{
        const tail=document.querySelector(material?"[data-material-tail-side] > [data-message-tail]":"[data-message-material-tail]");
        return {...window.tailCost,top:document.querySelector("[data-glass-scroll]").scrollTop,
          tailWidth:tail.getBoundingClientRect().width,tailMask:getComputedStyle(tail).maskImage};
      },glass);
      console.log("Virtual scroll, six recycling steps, material "+(glass?"on":"off")+": "+JSON.stringify(result));
      assert.ok(result.top>=8000 && result.tailWidth>5);
      assert.equal(result.geometryReads,0,"glass tails must use completed layout rather than synchronous geometry reads");
      assert.equal(result.maskWrites,0,"neither mode should generate full-bubble data-URI masks");
      if (glass) {
        assert.ok(await page.locator("[data-smooth-content-update]").count(), "exercise animated message rows");
        assert.equal(result.contentReads,0,"mounting animated rows must not force synchronous size reads");
        assert.equal(result.surfaceWrites,0,"glass tails must not track or write bubble dimensions");
        assert.equal(result.tailMask,"none");
        assert.ok(result.tailWidth<=9);
      } else {
        assert.ok(result.surfaceWrites > 0 && result.surfaceWrites <= 160, "only outgoing gradients need tail sizing");
      }
    } finally { await page.close(); }
  }
}
