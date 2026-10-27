"use client";
import {useEffect,useState,type FormEvent} from 'react';
import './Account.css';
type User={id:string;name:string;email:string|null;email_verified:boolean;telegram:string|null;registered_at:string;user_type:string;subscription_tier:string;trial_expires_at:string;access_active:boolean;access_type:string;avatar_url:string|null};
const root='/api/backend/api/v2/account';
async function api(path:string,method='GET',body?:unknown){
 const response=await fetch(root+path,{method,credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const data=await response.json();if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:response.status===422?'Проверьте поля: имя от 2 символов, пароль от 12 символов.':'Не удалось выполнить запрос. Попробуйте позже.');return data;
}
export function AccountLink(){
 const [user,setUser]=useState<User|null>(null);
 useEffect(()=>{api('/me').then(setUser).catch(()=>{});const update=()=>api('/me').then(setUser).catch(()=>setUser(null));window.addEventListener('per100-account',update);return()=>window.removeEventListener('per100-account',update)},[]);
 return <a className="ghost account-link" href="/account">{user?.name||'Войти'}</a>;
}
export function Account(){
 const [user,setUser]=useState<User|null>(null),[mode,setMode]=useState('login'),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [providers,setProviders]=useState<{providers:Record<string,boolean>;telegram:boolean}>({providers:{},telegram:false});
 useEffect(()=>{api('/me').then(setUser).catch(()=>{}).finally(()=>setLoading(false));api('/providers').then(setProviders).catch(()=>{})},[]);
 function changed(u:User|null){setUser(u);window.dispatchEvent(new Event('per100-account'))}
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');const form=new FormData(e.currentTarget);try{const u=await api(mode==='register'?'/register':'/login','POST',{email:form.get('email'),password:form.get('password'),...(mode==='register'?{name:form.get('name')}:{})});changed(u)}catch(e){setError(String(e instanceof Error?e.message:e))}finally{setBusy(false)}}
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');try{changed(await api('/profile','PATCH',{name:new FormData(e.currentTarget).get('name')}));setNotice('Имя сохранено')}catch(e){setError(String(e instanceof Error?e.message:e))}finally{setBusy(false)}}
 async function upload(file?:File){if(!file)return;setError('');setBusy(true);try{if(file.size>2*1024*1024)throw Error('Максимальный размер — 2 МБ');const r=await fetch(root+'/avatar',{method:'PUT',body:file,credentials:'same-origin',headers:{'Content-Type':file.type}});const d=await r.json();if(!r.ok)throw Error(d.detail||'Не удалось загрузить фотографию');changed(d);setNotice('Фото сохранено')}catch(e){setError(String(e instanceof Error?e.message:e))}finally{setBusy(false)}}
 async function logout(){try{await api('/logout','POST');changed(null);setNotice('Вы вышли из аккаунта')}catch(e){setError(String(e instanceof Error?e.message:e))}}
 return <div className="account-page"><span className="eyebrow">PER100 · ЛИЧНЫЙ КАБИНЕТ</span><h1>{user?'Ваш аккаунт':'Добро пожаловать'}</h1>
 {loading?<p role="status">Загрузка…</p>:user?<><section className="account-card"><div className="account-profile-head">{user.avatar_url?<img className="account-avatar" src={user.avatar_url} alt="Фото профиля" width="88" height="88"/>:<div className="account-avatar placeholder">{user.name.slice(0,1).toUpperCase()}</div>}<div><h2>{user.name}</h2><p>{user.email|| (user.telegram?'@'+user.telegram:'Вход через внешний сервис')}</p><small>Регистрация: {new Date(user.registered_at).toLocaleDateString('ru-RU')} · Бесплатный аккаунт</small></div></div>
 <form onSubmit={save}><label>Имя / ник<input name="name" defaultValue={user.name} minLength={2} maxLength={40} required autoComplete="nickname"/></label><button className="btn primary" disabled={busy}>Сохранить имя</button></form><label className="avatar-upload">Фото профиля<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>upload(e.target.files?.[0])}/><small>JPEG, PNG или WebP, до 2 МБ.</small></label><button className="btn" onClick={logout} disabled={busy}>Выйти</button></section>
 <section className="account-card"><h2>{user.access_type==='trial'?'Пробный доступ активен':user.access_type==='subscription'?'Подписка активна':'Пробный доступ завершён'}</h2><p>{user.access_type==='trial'?`Доступ на 7 дней после регистрации — до ${new Date(user.trial_expires_at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})} МСК.`:user.access_type==='free'?'Аккаунт сохранён. Доступны открытые разделы сайта.':'Ваш уровень: '+user.subscription_tier}</p></section></>:<section className="account-card"><div className="choice-group" aria-label="Вход или регистрация">{[['login','Войти'],['register','Создать аккаунт']].map(([key,label])=><button key={key} className={mode===key?'active':''} aria-pressed={mode===key} onClick={()=>{setMode(key);setError('')}}>{label}</button>)}</div><form onSubmit={submit}>
 {mode==='register'&&<label>Имя / ник<input name="name" autoComplete="nickname" minLength={2} maxLength={40} required/></label>}<label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required/></label><label>Пароль<input name="password" type="password" autoComplete={mode==='register'?'new-password':'current-password'} minLength={mode==='register'?12:1} maxLength={128} required/></label>{mode==='register'&&<p className="compact-note">Пароль от 12 символов. После регистрации — 7 дней пробного доступа.</p>}<button className="btn primary" disabled={busy}>{busy?'Подождите…':mode==='register'?'Зарегистрироваться':'Войти'}</button></form>
 <div className="account-providers">{[['google','Google'],['yandex','Яндекс'],['telegram','Telegram']].map(([key,label])=><a key={key} aria-disabled={!providers.providers[key]} href={providers.providers[key]?root+'/oauth/'+key+'/start':undefined} className={'btn '+(!providers.providers[key]?'disabled':'')}>{label}{!providers.providers[key]?' · скоро':''}</a>)}</div>
 </section>}
 {error&&<p role="alert" className="account-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <div className="account-tiers">{[['Free','Бесплатный аккаунт и открытые материалы.'],['Basic','Уровень подписки предусмотрен. Продажи пока не открыты.'],['Pro','Расширенный уровень предусмотрен. Продажи пока не открыты.']].map(([title,text])=><section className="account-card" key={title}><h3>{title}</h3><p>{text}</p></section>)}</div>
 </div>;
}
