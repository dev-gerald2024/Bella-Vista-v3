/* Guest reviews on the home page. Shows only reviews the spa has not hidden, with first name and last initial. Hidden entirely when there are none. */
(async()=>{
 const box=document.getElementById("reviews"),grid=document.getElementById("rvg");if(!box||!grid)return;
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),st=n=>"\u2605".repeat(n)+"\u2606".repeat(5-n);
 try{
  const r=await Auth.api("/api/reviews");if(!r.ok||!r.data||!r.data.reviews||!r.data.reviews.length)return;
  const d=r.data,mo=x=>new Date(x+"T00:00").toLocaleDateString("en-US",{month:"long",year:"numeric"});
  const rvs=document.getElementById("rvs"),avg=d.average.toFixed(1);
  rvs.innerHTML='<span class="rvnum" data-v="'+avg+'" data-dec="1">'+avg+'</span> out of 5 from <span class="rvnum" data-v="'+d.count+'" data-dec="0">'+d.count+"</span>"+(d.count===1?" review":" reviews")+".";
  grid.innerHTML=d.reviews.map(x=>`<figure class="rvc"><div class="rvs" role="img" aria-label="${x.rating} out of 5 stars">${st(x.rating)}</div>${x.comment?`<blockquote>${esc(x.comment)}</blockquote>`:""}<figcaption><b>${esc(x.name)}</b> \u00B7 ${esc(x.service)}<small>${mo(x.date)}</small></figcaption></figure>`).join("");
  box.hidden=false;
  /* Entrance: when the strip scrolls into view the cards rise in (centre card first), then the star rows wipe in. Plays once. */
  if("IntersectionObserver" in window){
   grid.classList.add("rv-pre");
   const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){grid.classList.add("rv-in");io.disconnect();}},{rootMargin:"0px 0px -10% 0px"});
   io.observe(grid);
  }
  /* Long reviews show a short preview; tapping opens the full text in a dialog. */
  const dlg=document.createElement("dialog");dlg.className="rvd";
  dlg.innerHTML='<button type="button" class="rvd-x" aria-label="Close">\u00D7</button><div class="rvd-b"></div>';
  document.body.appendChild(dlg);
  const body=dlg.querySelector(".rvd-b"),cards=[...grid.querySelectorAll(".rvc")];
  const open=c=>{body.innerHTML=c.innerHTML;const q=body.querySelector("blockquote");if(q)q.classList.add("full");const m=body.querySelector(".rvmore");if(m)m.remove();dlg.showModal();};
  const mark=()=>cards.forEach(c=>{const q=c.querySelector("blockquote");if(!q)return;
   const cut=q.scrollHeight>q.clientHeight+1;
   if(cut&&!c.classList.contains("rv-long")){c.classList.add("rv-long");c.tabIndex=0;c.setAttribute("role","button");c.setAttribute("aria-label","Read full review");
    const m=document.createElement("span");m.className="rvmore";m.textContent="Read full review";q.after(m);}
   else if(!cut&&c.classList.contains("rv-long")){c.classList.remove("rv-long");c.removeAttribute("tabindex");c.removeAttribute("role");c.removeAttribute("aria-label");const m=c.querySelector(".rvmore");if(m)m.remove();}});
  mark();addEventListener("resize",mark);document.fonts&&document.fonts.ready.then(mark);
  grid.addEventListener("click",e=>{const c=e.target.closest(".rv-long");if(c)open(c);});
  grid.addEventListener("keydown",e=>{if(e.key!=="Enter"&&e.key!==" ")return;const c=e.target.closest(".rv-long");if(c){e.preventDefault();open(c);}});
  dlg.addEventListener("click",e=>{if(e.target===dlg||e.target.classList.contains("rvd-x"))dlg.close();});
  /* Carousel: one row, three cards visible, the centre one highlighted. Cards sit in one grid cell and are placed by their offset --o from the centre, so it loops with no clones. A thin progress line under the centre card drives the auto-advance (its animationend moves to the next review), so what you see is exactly what the timer does. */
  const all=[...grid.querySelectorAll(".rvc")],n=all.length;
  let cur=0,held=false,seen=false,live=false;
  const calm=matchMedia("(prefers-reduced-motion: reduce)");
  grid.insertAdjacentHTML("afterend",'<div class="rvbar" aria-hidden="true"><i></i></div>');
  const bar=box.querySelector(".rvbar"),fill=bar.firstElementChild;
  const AUTO=3600,AFTER_MANUAL=7000; /* ms per slide; longer wait after the visitor moves it by hand */
  const place=first=>all.forEach((c,j)=>{
   let o=((j-cur)%n+n)%n;if(o>n/2)o-=n;
   const jump=c._o!==undefined&&Math.abs(o-c._o)>1;
   if(jump){c.style.transition="none";requestAnimationFrame(()=>requestAnimationFrame(()=>{c.style.transition="";}));}
   c._o=o;c.style.setProperty("--o",o);
   c.dataset.o=o===0?"0":Math.abs(o)===1?"near":"far";
   c.toggleAttribute("inert",Math.abs(o)>1);
   if(first)c.style.setProperty("--d",Math.abs(o)*90+"ms");
  });
  /* auto-advance only while the visitor is actually looking: section mostly on screen, tab visible, window focused, no card hovered/focused, no dialog open */
  const hold=()=>box.classList.toggle("rv-hold",held||!seen||document.hidden||!document.hasFocus()||dlg.open);
  const restart=ms=>{bar.classList.remove("run");void fill.offsetWidth;fill.style.animationDuration=(ms||AUTO)+"ms";if(live&&!calm.matches)bar.classList.add("run");};
  const move=(d,manual)=>{cur=((cur+d)%n+n)%n;place();restart(manual?AFTER_MANUAL:AUTO);};
  place(true);
  if(n<2){bar.hidden=true;}
  else{
   /* a click on a side card brings it to the centre; the centre card still opens the full text */
   grid.addEventListener("click",e=>{const c=e.target.closest(".rvc");if(c&&c.dataset.o==="near"){e.stopPropagation();cur=all.indexOf(c);place();restart(AFTER_MANUAL);}},true);
   box.addEventListener("keydown",e=>{if(dlg.open||!e.target.closest(".rvg"))return;if(e.key==="ArrowLeft"){e.preventDefault();move(-1,true);}else if(e.key==="ArrowRight"){e.preventDefault();move(1,true);}});
   /* swipe on touch / pen (a mouse keeps normal text selection) */
   let sx=null;
   grid.addEventListener("pointerdown",e=>{sx=e.pointerType==="mouse"?null:e.clientX;});
   grid.addEventListener("pointerup",e=>{if(sx===null)return;const dx=e.clientX-sx;sx=null;if(Math.abs(dx)>40)move(dx<0?1:-1,true);});
   grid.addEventListener("pointercancel",()=>{sx=null;});
   new IntersectionObserver(es=>{seen=es[es.length-1].isIntersecting;hold();},{threshold:.6}).observe(grid);
   grid.addEventListener("pointerenter",e=>{if(e.pointerType==="mouse"){held=true;hold();}});
   grid.addEventListener("pointerleave",()=>{held=false;hold();});
   grid.addEventListener("focusin",e=>{held=e.target.matches(":focus-visible");hold();});
   grid.addEventListener("focusout",()=>{held=false;hold();});
   document.addEventListener("visibilitychange",hold);addEventListener("focus",hold);addEventListener("blur",hold);
   new MutationObserver(hold).observe(dlg,{attributes:true,attributeFilter:["open"]});
   if(calm.matches)bar.hidden=true;
   else{
    fill.addEventListener("animationend",()=>move(1));
    setTimeout(()=>{live=true;grid.classList.add("rv-live");restart();hold();},1900);
   }
  }
  /* rating summary counts up once when it scrolls into view */
  const nums=[...rvs.querySelectorAll(".rvnum")];
  if(!calm.matches&&"IntersectionObserver" in window){
   nums.forEach(x=>{x.textContent=(0).toFixed(+x.dataset.dec);});
   const io2=new IntersectionObserver(es=>{if(!es.some(e=>e.isIntersecting))return;io2.disconnect();const t0=performance.now();
    const f=t=>{const k=Math.min(1,(t-t0)/1200),e=1-Math.pow(1-k,3);nums.forEach(x=>{x.textContent=(x.dataset.v*e).toFixed(+x.dataset.dec);});if(k<1)requestAnimationFrame(f);};requestAnimationFrame(f);},{threshold:.6});
   io2.observe(rvs);
  }
 }catch{}
})();
