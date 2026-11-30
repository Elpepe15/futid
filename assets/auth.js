const msg=document.getElementById('auth-message');
function showMessage(text,error=false){if(msg){msg.textContent=text;msg.className='message '+(error?'error':'success');}}
async function submitAuth(form,mode){
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  const button=form.querySelector('button[type="submit"]');
  const original=button?.textContent;
  if(button){button.disabled=true;button.textContent='Memproses...';}
  const values=Object.fromEntries(new FormData(form).entries());
  try{
   if(!window.futureAPI)throw new Error('Konfigurasi Supabase belum diisi. Periksa assets/supabase-config.js.');
   const auth=window.futureAPI.auth;
   let result;
   if(mode==='login') result=await auth.signInWithPassword({email:values.email.trim(),password:values.password});
   else result=await auth.signUp({email:values.email.trim(),password:values.password,options:{data:{full_name:values.full_name.trim(),nis:values.nis.trim()||null}}});
   if(result.error)throw result.error;
   if(mode==='register'&&!result.data.session){
     showMessage('Akun belum langsung aktif. Nonaktifkan "Confirm email" pada Supabase Dashboard > Authentication > Providers > Email agar pendaftaran tidak memerlukan konfirmasi email.',true);
     return;
   }
   location.href='dashboard.html';
  }catch(err){showMessage(err.message||'Autentikasi gagal.',true);}
  finally{if(button){button.disabled=false;button.textContent=original;}}
 });
}
const login=document.getElementById('login-form');if(login)submitAuth(login,'login');
const register=document.getElementById('register-form');if(register)submitAuth(register,'register');
