const w=(ms)=>new Promise(r=>setTimeout(r,ms)); const k=(t,n=document)=>{const b=[...n.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(t)); if(!b) throw new Error('kein '+t); b.click()};
const tippe=(e,t)=>{Object.getOwnPropertyDescriptor(e.constructor.prototype,'value').set.call(e,t); e.dispatchEvent(new Event('input',{bubbles:true}))};
const karte=(t)=>[...document.querySelectorAll('.karte')].find(c=>c.querySelector('h2')?.textContent===t);
const bis=async(f,ms=15000)=>{const e=Date.now()+ms; for(;;){let x; try{x=f()}catch{} if(x) return x; if(Date.now()>e) throw new Error('nicht eingetreten: '+f); await w(60)}};
