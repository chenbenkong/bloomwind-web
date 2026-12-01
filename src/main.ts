import './style.css';
import { Engine } from './core/engine';
import { mountUI } from './ui/overlay';

const menuArt = new URL(import.meta.env.BASE_URL + 'assets/original/title_near.webp', document.baseURI).href;
document.documentElement.style.setProperty('--menu-art', "url('" + menuArt + "')");

const app = document.getElementById('app')!;
const engine = new Engine(app);
mountUI(app, engine);

requestAnimationFrame(()=>requestAnimationFrame(()=>{
  const boot=document.getElementById('boot');
  if(boot){boot.classList.add('hide');setTimeout(()=>boot.remove(),800);}
}));