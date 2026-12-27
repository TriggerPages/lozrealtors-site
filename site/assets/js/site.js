/* LOZ Realtors — site behavior. Motion is handled by the TriggerMotion floor (tm.js).
   This file: header state, mobile nav, lead-form capture/submit, directory instant search. */
(function(){
  'use strict';

  /* ---- Header: solid on scroll ---- */
  var head=document.querySelector('.site-head');
  if(head){
    var onScroll=function(){ head.classList.toggle('is-stuck', window.scrollY>40); };
    onScroll(); window.addEventListener('scroll',onScroll,{passive:true});
  }

  /* ---- Mobile nav ---- */
  var tog=document.querySelector('.nav-toggle'), nav=document.querySelector('.nav');
  if(tog&&nav){ tog.addEventListener('click',function(){ nav.classList.toggle('is-open');
    tog.setAttribute('aria-expanded', nav.classList.contains('is-open')); }); }

  /* ---- Sticky directory toolbar shadow ---- */
  var tools=document.querySelector('.dir-tools');
  if(tools){ var t=function(){ tools.classList.toggle('is-stuck', tools.getBoundingClientRect().top<=0); };
    window.addEventListener('scroll',t,{passive:true}); t(); }

  /* ---- Lead form: UTM/attribution capture + submit ---- */
  var form=document.getElementById('lead-form-el');
  if(form){
    // stash attribution as hidden inputs
    var qs=new URLSearchParams(location.search);
    ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','gclid','fbclid'].forEach(function(k){
      var v=qs.get(k); if(v){ var i=document.createElement('input'); i.type='hidden'; i.name=k; i.value=v; form.appendChild(i); }
    });
    var ref=document.createElement('input'); ref.type='hidden'; ref.name='referrer'; ref.value=document.referrer||''; form.appendChild(ref);
    var pg=document.createElement('input'); pg.type='hidden'; pg.name='landing_page'; pg.value=location.pathname; form.appendChild(pg);

    form.addEventListener('submit', async function(e){
      e.preventDefault();
      var btn=form.querySelector('[type=submit]'); if(btn){ btn.disabled=true; btn.textContent='Sending…'; }
      var data=Object.fromEntries(new FormData(form));
      data.submitted_at=new Date().toISOString();
      try{
        var res=await fetch('/api/lead',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
        if(res.status===403){ /* spam check did not pass: let the visitor try again */
          if(btn){ btn.disabled=false; btn.textContent='Match me with a local realtor'; }
          try{ window.turnstile && window.turnstile.reset(); }catch(e3){}
          alert('Please finish the quick check above the button, then press it again.');
          return;
        }
      }catch(err){ /* even on error, keep the promise to the visitor; lead is retried below via beacon */
        try{ navigator.sendBeacon && navigator.sendBeacon('/api/lead', new Blob([JSON.stringify(data)],{type:'application/json'})); }catch(e2){}
      }
      var wrap=form.closest('.card-form')||form;
      wrap.innerHTML='<div class="form-done"><div class="tick"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg></div>'+
        '<h3>Thank you — we’ve got it.</h3>'+
        '<p>A local Lake of the Ozarks realtor will reach out within two business days. Keep an eye on your phone and email.</p>'+
        '<p class="prof-note" style="margin-top:1.2rem">Questions in the meantime? Email <a href="mailto:hello@lozrealtors.com" style="color:var(--gold-deep);font-weight:600">hello@lozrealtors.com</a>.</p></div>';
    });
  }

  /* ---- Directory: instant search over agents.json ---- */
  var grid=document.getElementById('agrid');
  if(grid){
    var PAGE=48, all=[], view=[], shown=0;
    var $q=document.getElementById('q'), $board=document.getElementById('f-board'),
        $broker=document.getElementById('f-broker'), $sort=document.getElementById('f-sort'),
        $count=document.getElementById('dir-count');

    function initials(n){ var p=n.replace(/"/g,'').replace(/\(.*?\)/g,'').trim().split(/\s+/).filter(Boolean);
      return ((p[0]||' ')[0]+((p[p.length-1]||' ')[0]||'')).toUpperCase(); }
    function esc(s){ return (s||'').replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
    function telHref(p){ return 'tel:+1'+(p||'').replace(/[^0-9]/g,''); }

    function card(a){
      var tags=a.board?'<span class="tag tag--board">'+esc(a.board)+'</span>':'';
      if(a.license) tags+='<span class="tag">Lic. '+esc(a.license)+'</span>';
      var web = a.website? '<a class="btn acard__view" href="'+esc(a.website)+'" target="_blank" rel="noopener">Website</a>' : '';
      return '<article class="acard">'+
        '<div class="acard__top"><div class="avatar" aria-hidden="true">'+initials(a.name)+'</div>'+
          '<div><div class="acard__name">'+esc(a.name)+'</div><div class="acard__broker">'+esc(a.brokerage||'Independent')+'</div></div></div>'+
        '<div class="acard__meta">'+tags+'</div>'+
        '<div class="acard__actions">'+
          '<a class="btn acard__call" href="'+telHref(a.phone)+'">Call '+esc(a.phone)+'</a>'+
          '<a class="btn acard__view" href="/realtors/'+esc(a.slug)+'/">Profile</a>'+
        '</div></article>';
    }

    function render(reset){
      if(reset){ grid.innerHTML=''; shown=0; }
      var next=view.slice(shown, shown+PAGE);
      var html=next.map(card).join('');
      grid.insertAdjacentHTML('beforeend', html);
      shown+=next.length;
      // load-more
      var old=document.getElementById('load-more'); if(old) old.remove();
      if(shown<view.length){
        grid.insertAdjacentHTML('beforeend','<div style="grid-column:1/-1;text-align:center;padding-top:1rem"><button id="load-more" class="btn btn--ghostdark">Show more agents ('+(view.length-shown)+' left)</button></div>');
        document.getElementById('load-more').addEventListener('click',function(){ render(false); });
      }
      if(view.length===0){ grid.innerHTML='<div class="dir-empty">No agents match that search. Try a name, a brokerage, or <a href="#top" style="color:var(--gold-deep)">clear the filters</a>.</div>'; }
      if($count) $count.innerHTML='<b>'+view.length+'</b> '+(view.length===1?'agent':'agents')+(view.length!==all.length?' of '+all.length:'');
    }

    function apply(){
      var q=($q&&$q.value||'').toLowerCase().trim(),
          b=($board&&$board.value)||'', bk=($broker&&$broker.value)||'', so=($sort&&$sort.value)||'name';
      view=all.filter(function(a){
        if(b&&(', '+(a.board||'')+',').indexOf(', '+b+',')<0) return false;
        if(bk&&a.brokerage!==bk) return false;
        if(q){ var hay=(a.name+' '+(a.brokerage||'')).toLowerCase(); if(hay.indexOf(q)<0) return false; }
        return true;
      });
      if(so==='name') view.sort(function(x,y){ return (x.name||'').localeCompare(y.name||''); });
      else if(so==='brokerage') view.sort(function(x,y){ return (x.brokerage||'').localeCompare(y.brokerage||'')||(x.name||'').localeCompare(y.name||''); });
      render(true);
    }

    fetch('/data/agents.json').then(function(r){return r.json();}).then(function(d){
      all=d.slice();
      all.sort(function(x,y){ return (x.name||'').localeCompare(y.name||''); });
      // populate brokerage filter (brokerages with >=3 agents, alpha)
      if($broker){
        var counts={}; all.forEach(function(a){ if(a.brokerage) counts[a.brokerage]=(counts[a.brokerage]||0)+1; });
        Object.keys(counts).filter(function(k){return counts[k]>=3;}).sort().forEach(function(k){
          var o=document.createElement('option'); o.value=k; o.textContent=k+' ('+counts[k]+')'; $broker.appendChild(o);
        });
      }
      view=all.slice(); render(true);
      [$q,$board,$broker,$sort].forEach(function(el){ if(el){ el.addEventListener('input',apply); el.addEventListener('change',apply); } });
    }).catch(function(){ grid.innerHTML='<div class="dir-empty">The directory could not load. Please refresh, or use the callback form and we’ll match you.</div>'; });
  }
})();