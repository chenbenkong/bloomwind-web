import './style.css';
import { Engine } from './core/engine';
import { mountUI } from './ui/overlay';

const menuArt = new URL(import.meta.env.BASE_URL + 'assets/original/title_near.webp', document.baseURI).href;
document.documentElement.style.setProperty('--menu-art', "url('" + menuArt + "')");

const app = document.getElementById('app')!;

// Two separate hosts: the WebGL canvas must never be wiped by UI rendering.
const stage = document.createElement('div');
stage.id = 'stage';
const uiHost = document.createElement('div');
uiHost.id = 'ui';
app.append(stage, uiHost);

const engine = new Engine(stage);
mountUI(uiHost, engine);

requestAnimationFrame(()=>requestAnimationFrame(()=>{
  const boot=document.getElementById('boot');
  if(boot){boot.classList.add('hide');setTimeout(()=>boot.remove(),800);}
}));
