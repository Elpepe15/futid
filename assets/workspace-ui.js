(() => {
 const sidebar=document.getElementById('workspace-sidebar'),toggle=document.getElementById('sidebar-toggle'),backdrop=document.getElementById('sidebar-backdrop');
 const close=()=>{sidebar?.classList.remove('is-open');backdrop?.classList.remove('is-visible');toggle?.setAttribute('aria-expanded','false');document.body.classList.remove('sidebar-open');};
 const open=()=>{sidebar?.classList.add('is-open');backdrop?.classList.add('is-visible');toggle?.setAttribute('aria-expanded','true');document.body.classList.add('sidebar-open');};
 toggle?.addEventListener('click',()=>sidebar?.classList.contains('is-open')?close():open());backdrop?.addEventListener('click',close);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
 sidebar?.querySelectorAll('a').forEach(a=>a.addEventListener('click',close));
 document.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(!a||a.target==='_blank'||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;const u=new URL(a.href,location.href);if(u.origin!==location.origin||!['dashboard.html','module.html'].includes(u.pathname.split('/').pop()))return;e.preventDefault();close();document.body.classList.add('page-leaving');setTimeout(()=>location.href=u.href,140);});
 requestAnimationFrame(()=>document.body.classList.add('page-entered'));
})();
